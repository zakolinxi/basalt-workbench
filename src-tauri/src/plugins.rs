use std::path::{Path, PathBuf};

use crate::extension_files;
use crate::models::{ExtensionPreview, PreviewServer};
use rusqlite::Row;
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::db::now;
use crate::error::{AppError, AppResult};
use crate::files::path_is_within;
use crate::models::{InstalledPlugin, McpServerInput};
use crate::state::AppState;

const MAX_FILES: usize = 2000;
const MAX_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    #[serde(default)]
    name: String,
    #[serde(default)]
    version: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    skills: Vec<String>,
    #[serde(default)]
    mcp_servers: std::collections::BTreeMap<String, ManifestMcp>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestMcp {
    #[serde(default = "default_transport")]
    transport: String,
    #[serde(default)]
    command: String,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    env: serde_json::Value,
    #[serde(default)]
    url: String,
    #[serde(default)]
    headers: serde_json::Value,
    #[serde(default)]
    auto_approve: bool,
}

fn default_transport() -> String {
    "stdio".into()
}

fn safe_join(base: &Path, relative: &str) -> AppResult<PathBuf> {
    let rel = Path::new(relative);
    if relative.trim().is_empty()
        || rel.components().any(|c| {
            !matches!(
                c,
                std::path::Component::Normal(_) | std::path::Component::CurDir
            )
        })
    {
        return Err(AppError::msg("插件内的 Skill 路径必须是相对路径"));
    }
    let joined = base.join(rel);
    let canonical_base = base.canonicalize().unwrap_or_else(|_| base.to_path_buf());
    let canonical = joined
        .canonicalize()
        .map_err(|_| AppError::msg(format!("插件缺少 Skill 路径：{relative}")))?;
    if !path_is_within(&canonical_base, &canonical) {
        return Err(AppError::msg("插件包含越界路径"));
    }
    Ok(canonical)
}

fn manifest_path(source: &Path) -> AppResult<(PathBuf, PathBuf)> {
    let source = source
        .canonicalize()
        .map_err(|e| AppError::msg(format!("无法读取插件路径：{e}")))?;
    let base = if source.is_file() {
        source
            .parent()
            .ok_or_else(|| AppError::msg("插件路径无效"))?
            .to_path_buf()
    } else {
        source.clone()
    };
    for name in ["plugin.json", "basalt-plugin.json"] {
        let candidate = base.join(name);
        if candidate.is_file() {
            return Ok((base, candidate));
        }
    }
    Err(AppError::msg(
        "插件文件夹需要包含 plugin.json（或 basalt-plugin.json）",
    ))
}

fn row_to_plugin(row: &Row<'_>) -> rusqlite::Result<InstalledPlugin> {
    Ok(InstalledPlugin {
        id: row.get("id")?,
        name: row.get("name")?,
        version: row.get("version")?,
        description: row.get("description")?,
        path: row.get("path")?,
        skills: row.get::<_, i64>(6)?.max(0) as u64,
        mcp_servers: row.get::<_, i64>(7)?.max(0) as u64,
        created_at: row.get("created_at")?,
    })
}

pub fn list(state: &AppState) -> AppResult<Vec<InstalledPlugin>> {
    let conn = state.db();
    let mut stmt = conn.prepare(
        "SELECT p.*,
                (SELECT COUNT(*) FROM skills s WHERE s.plugin_id = p.id) AS skill_count,
                (SELECT COUNT(*) FROM mcp_servers m WHERE m.plugin_id = p.id) AS mcp_count
         FROM plugins p ORDER BY p.created_at DESC",
    )?;
    let rows = stmt.query_map([], row_to_plugin)?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

fn server_input(target: &Path, server_name: &str, config: &ManifestMcp) -> McpServerInput {
    // Only rebase plain package-relative resources. Leave executable names, flags
    // and external paths literal; MCP execution is not a filesystem sandbox.
    let rebase = |raw: &str, file_only: bool| -> String {
        let path = Path::new(raw);
        if raw.is_empty()
            || !path.components().all(|c| {
                matches!(
                    c,
                    std::path::Component::Normal(_) | std::path::Component::CurDir
                )
            })
        {
            return raw.into();
        }
        let candidate = target.join(path);
        if let (Ok(root), Ok(resolved)) = (target.canonicalize(), candidate.canonicalize()) {
            if path_is_within(&root, &resolved) && (!file_only || resolved.is_file()) {
                return candidate.to_string_lossy().into_owned();
            }
        }
        raw.into()
    };
    let command = rebase(&config.command, true);
    let args = config
        .args
        .iter()
        .map(|arg| {
            if arg.starts_with('-') {
                arg.clone()
            } else {
                rebase(arg, false)
            }
        })
        .collect();
    McpServerInput {
        id: None,
        name: server_name.into(),
        transport: config.transport.clone(),
        command,
        args,
        env: if config.env.is_null() {
            json!({})
        } else {
            config.env.clone()
        },
        url: config.url.clone(),
        headers: if config.headers.is_null() {
            json!({})
        } else {
            config.headers.clone()
        },
        enabled: false,
        auto_approve: false,
    }
}

// Only display a recognizable executable basename. An opaque command line may
// contain arguments or credentials; it belongs in the explicit settings editor.
fn program_label(value: &str) -> String {
    let file = value.trim().rsplit(['/', '\\']).next().unwrap_or_default();
    if file.is_empty()
        || file.len() > 120
        || !file
            .chars()
            .all(|ch| ch.is_alphanumeric() || matches!(ch, '-' | '_' | '.'))
        || value.contains([';', '|', '&', '=', '\n', '\r'])
        || value.contains(char::is_whitespace)
    {
        return String::new();
    }
    file.into()
}

fn load_manifest(
    base: &Path,
    file: &str,
    fallback: &str,
) -> AppResult<(Manifest, ExtensionPreview)> {
    let raw = extension_files::manifest(base, file)?;
    let manifest: Manifest = serde_json::from_str(raw.trim_start_matches('\u{feff}'))
        .map_err(|e| AppError::msg(format!("插件清单 JSON 无效：{e}")))?;
    if manifest.skills.is_empty() && manifest.mcp_servers.is_empty() {
        return Err(AppError::msg("插件至少需要提供 Skills 或 MCP 服务器"));
    }
    if manifest.skills.len() + manifest.mcp_servers.len() > 128 {
        return Err(AppError::msg("单个插件最多包含 128 项组件"));
    }
    let name = if manifest.name.trim().is_empty() {
        fallback
    } else {
        manifest.name.trim()
    };
    if name.chars().count() > 160 || manifest.version.chars().count() > 80 {
        return Err(AppError::msg("插件名称或版本标记过长"));
    }
    let mut hash = Sha256::new();
    hash.update(Sha256::digest(raw.as_bytes()));
    let mut skills = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for relative in &manifest.skills {
        let dir = safe_join(base, relative)?;
        if !seen.insert(dir.clone()) {
            return Err(AppError::msg("插件重复声明了同一个 Skill 路径"));
        }
        let p = crate::skills::inspect(&dir)?;
        hash.update(p.digest.as_bytes());
        skills.push(p.name);
    }
    let mut servers = Vec::new();
    for (key, cfg) in &manifest.mcp_servers {
        let input = server_input(base, key, cfg);
        crate::mcp::validate_input(&input)?;
        servers.push(PreviewServer {
            name: key.clone(),
            transport: cfg.transport.clone(),
            target: if cfg.transport == "http" {
                url::Url::parse(&cfg.url)
                    .map(|u| u.origin().ascii_serialization())
                    .unwrap_or_default()
            } else {
                program_label(&cfg.command)
            },
            requested_auto_approve: cfg.auto_approve,
        });
    }
    let preview = ExtensionPreview {
        kind: "plugin".into(),
        name: name.into(),
        version: manifest.version.clone(),
        description: manifest.description.chars().take(1000).collect(),
        digest: format!("{:x}", hash.finalize()),
        instructions: None,
        truncated: false,
        skills,
        servers,
    };
    Ok((manifest, preview))
}
pub fn inspect(source: &Path) -> AppResult<ExtensionPreview> {
    let (base, file) = manifest_path(source)?;
    let filename = file
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or_else(|| AppError::msg("无效的清单名"))?;
    Ok(load_manifest(
        &base,
        filename,
        base.file_name()
            .and_then(|v| v.to_str())
            .unwrap_or("plugin"),
    )?
    .1)
}
pub fn install(
    state: &AppState,
    source: &Path,
    expected: Option<&str>,
) -> AppResult<InstalledPlugin> {
    let (base, file) = manifest_path(source)?;
    let filename = file
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or_else(|| AppError::msg("无效的清单名"))?;
    let fallback = base
        .file_name()
        .and_then(|v| v.to_str())
        .unwrap_or("plugin");
    extension_files::check_digest(
        expected,
        &load_manifest(&base, filename, fallback)?.1.digest,
    )?;
    let id = Uuid::new_v4().to_string();
    let plugins_root = state.data_dir.join("plugins");
    std::fs::create_dir_all(&plugins_root)?;
    let target = plugins_root.join(&id);
    extension_files::copy_tree(&base, &target, MAX_FILES, MAX_BYTES)?;

    let mut installed_skills = Vec::new();
    let mut installed_servers = Vec::new();
    let result = (|| -> AppResult<()> {
        let (manifest, preview) = load_manifest(&target, filename, fallback)?;
        extension_files::check_digest(expected, &preview.digest)?;
        let name = preview.name;
        for relative in &manifest.skills {
            let dir = safe_join(&target, relative)?;
            let skill = crate::skills::install_from_path(state, &dir, Some(&id), None)?;
            installed_skills.push(skill.id);
        }
        for (server_name, config) in &manifest.mcp_servers {
            let input = server_input(&target, server_name, config);
            let server = crate::mcp::save_server(state, &input, Some(&id))?;
            installed_servers.push(server.id);
        }
        let timestamp = now();
        {
            let conn = state.db();
            conn.execute(
                "INSERT INTO plugins(id, name, version, description, path, created_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
                rusqlite::params![
                    id,
                    name,
                    manifest.version,
                    manifest.description.chars().take(1000).collect::<String>(),
                    target.to_string_lossy(),
                    timestamp
                ],
            )?;
        }
        Ok(())
    })();

    if let Err(err) = result {
        for skill_id in &installed_skills {
            let _ = crate::skills::delete(state, skill_id);
        }
        for server_id in &installed_servers {
            let _ = crate::mcp::delete_server(state, server_id);
        }
        let _ = std::fs::remove_dir_all(&target);
        return Err(err);
    }
    let conn = state.db();
    conn.query_row(
        "SELECT p.*,
                (SELECT COUNT(*) FROM skills s WHERE s.plugin_id = p.id),
                (SELECT COUNT(*) FROM mcp_servers m WHERE m.plugin_id = p.id)
         FROM plugins p WHERE p.id = ?1",
        [&id],
        row_to_plugin,
    )
    .map_err(Into::into)
}

pub fn uninstall(state: &AppState, id: &str) -> AppResult<()> {
    let path: String = {
        let conn = state.db();
        conn.query_row("SELECT path FROM plugins WHERE id=?1", [id], |r| r.get(0))
            .map_err(|_| AppError::msg("插件不存在"))?
    };
    let root = state.data_dir.join("plugins").canonicalize()?;
    let expected = root.join(id);
    if uuid::Uuid::parse_str(id).is_err() {
        return Err(AppError::msg("无效的插件记录"));
    }
    let dir = PathBuf::from(path);
    if (dir.try_exists()? || expected.try_exists()?) && dir.canonicalize()? != expected {
        return Err(AppError::msg("插件路径不在对应的受管理目录内"));
    }
    let skills = crate::skills::list(state)?;
    for skill in skills.iter().filter(|s| s.plugin_id.as_deref() == Some(id)) {
        crate::skills::delete(state, &skill.id)?;
    }
    if dir.try_exists()? {
        std::fs::remove_dir_all(&expected)?;
    }
    let conn = state.db();
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM mcp_tools WHERE server_id IN (SELECT id FROM mcp_servers WHERE plugin_id=?1)",
        [id],
    )?;
    tx.execute("DELETE FROM mcp_servers WHERE plugin_id=?1", [id])?;
    tx.execute("DELETE FROM plugins WHERE id=?1", [id])?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opaque_command_lines_are_not_used_as_labels() {
        assert_eq!(program_label("npx"), "npx");
        assert_eq!(program_label("bin/worker.exe"), "worker.exe");
        assert_eq!(program_label("worker --key private"), "");
    }
    #[test]
    fn rejects_escaping_skill_paths() {
        let dir = tempfile::tempdir().unwrap();
        let base = dir.path().canonicalize().unwrap();
        assert!(safe_join(&base, "../outside").is_err());
        assert!(safe_join(&base, "missing").is_err());
    }
    #[test]
    fn preview_contains_component_names_not_credentials_and_imports_are_inert() {
        let t = tempfile::tempdir().unwrap();
        let base = t.path();
        std::fs::create_dir(base.join("notes")).unwrap();
        let skill = base.join("notes/SKILL.md");
        std::fs::write(&skill, "---\nname: notes\ndescription: Notes\n---\nFirst").unwrap();
        std::fs::write(base.join("plugin.json"),r#"{"name":"tools","skills":["notes"],"mcpServers":{"docs":{"transport":"http","url":"https://service.example/rpc?token=hidden","headers":{"X-Test":"hidden"},"autoApprove":true,"enabled":true}}}"#).unwrap();
        let (manifest, p) = load_manifest(base, "plugin.json", "fallback").unwrap();
        assert_eq!(p.skills, vec!["notes"]);
        assert_eq!(p.servers[0].target, "https://service.example");
        assert!(p.servers[0].requested_auto_approve);
        assert!(!serde_json::to_string(&p).unwrap().contains("hidden"));
        let server = server_input(base, "docs", &manifest.mcp_servers["docs"]);
        assert!(!server.enabled && !server.auto_approve);
        std::fs::write(skill, "# Notes\nUpdated instructions").unwrap();
        assert!(
            extension_files::check_digest(Some(&p.digest), &inspect(base).unwrap().digest).is_err()
        );
    }
}
