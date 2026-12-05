mod command;

use std::path::{Component, Path};
use std::sync::OnceLock;

use regex::Regex;
use serde_json::Value;

use crate::files::{ensure_safe_write_path, resolve_in_root};
use crate::models::Settings;

#[derive(Debug, Clone)]
pub enum PolicyDecision {
    Allow,
    NeedsApproval(String),
    Deny(String),
}

struct DangerousPattern {
    reason: &'static str,
    regex: Regex,
}

fn conservative_patterns() -> &'static Vec<DangerousPattern> {
    static PATTERNS: OnceLock<Vec<DangerousPattern>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        let mut list = Vec::new();
        let mut add = |reason: &'static str, pattern: &str| {
            list.push(DangerousPattern { reason, regex: Regex::new(pattern).expect("invalid built-in policy rule") });
        };
        add(
            "禁止磁盘格式化或分区操作",
            r"(?i)\b(format|clear-disk|initialize-disk|remove-partition|new-partition|diskpart|bcdedit|bootrec)\b",
        );
        add(
            "禁止关机、重启或修改启动配置",
            r"(?i)\b(shutdown|restart-computer|stop-computer)\b",
        );
        add(
            "禁止修改注册表",
            r"(?i)\b(reg\s+(add|delete|import)|set-itemproperty\s+.*hklm|new-itemproperty\s+.*hkcu)\b|\bHKLM:\\|\bHKCU:\\",
        );
        add(
            "禁止修改系统账户、服务、计划任务或防火墙",
            r"(?i)\b(net\s+user|net\s+localgroup|sc\s+(create|delete|config)|schtasks\s+/create|new-service|netsh\s+advfirewall|set-mppreference|set-executionpolicy)\b",
        );
        add(
            "禁止使用编码命令或动态执行隐藏载荷",
            r"(?i)(-enc(odedcommand)?\b|frombase64string|invoke-expression|\biex\b)",
        );
        add(
            "禁止下载并直接执行远程脚本",
            r"(?i)((curl|wget|iwr|invoke-webrequest|irm)\b[^\n|]*\|\s*(iex|invoke-expression|bash|sh|powershell|cmd))",
        );
        add(
            "禁止请求管理员提权",
            r"(?i)(start-process[^\n]*-verb\s+runas|\brunas\b)",
        );
        add(
            "禁止启动脱离任务生命周期的后台进程",
            r"(?i)\b(start-process|start-job|new-psterminal)\b",
        );
        add(
            "禁止递归删除项目根目录或通配符目标",
            r#"(?i)(remove-item\b[^\n]*(\.|\*)\s+-recurse|rm\s+-[a-z]*r[a-z]*f?\s+(\.|\*|/)|rd\s+/s\s+/q\s+(\.|\*)|del\s+/[fsq][^\n]*\*)"#,
        );
        add(
            "禁止在命令中使用 .. 访问项目目录以外内容",
            r#"(?i)(?:^|[\s"'(])\.\.[\\/]"#,
        );
        add(
            "禁止强制重置或清理 Git 工作区",
            r"(?i)\bgit\s+(clean\s+-[a-z]*[fd]|reset\s+--hard)\b",
        );
        add(
            "禁止操作系统保护目录或提权修改权限",
            r"(?i)\b(takeown|icacls\b[^\n]*(grant|reset)|cipher\s+/w|vssadmin|wbadmin)\b",
        );
        add(
            "禁止访问 UNC 网络共享路径",
            r#"(?i)(?:^|[\s"'(])\\\\[a-z0-9._$-]+\\"#,
        );
        list
    })
}

fn absolute_paths(command: &str) -> Vec<String> {
    static DRIVE: OnceLock<Regex> = OnceLock::new();
    let regex = DRIVE.get_or_init(|| {
        Regex::new(r#"(?i)(?:^|[\s"'(])([a-z]:[\\/][^\s"'|;&)]*)"#)
            .expect("invalid built-in drive path regex")
    });
    regex
        .captures_iter(command)
        .filter_map(|cap| cap.get(1).map(|m| m.as_str().to_string()))
        .collect()
}

fn boundary_reason(
    command: &str,
    parsed: Option<&[Vec<command::Call<'_>>]>,
    root: &Path,
    cwd: &Path,
) -> Option<String> {
    // Boundaries are independent of classification. A display/format argument can
    // never grant access to an absolute path, a registry hive or a network share.
    static PROTECTED: OnceLock<Regex> = OnceLock::new();
    let protected = PROTECTED.get_or_init(|| Regex::new(r#"(?i)(?:^|[\s="'(]|[\\/])\.\.[\\/]|(?:^|[\s="'(])\\\\[a-z0-9._$-]+\\|\b(?:HKLM|HKCU):\\"#).expect("boundary regex"));
    if protected.is_match(command) {
        return Some("命令包含受保护的注册表、上级目录或网络共享路径".into());
    }
    let lower = command.to_lowercase();
    for token in [
        "$env:userprofile",
        "%userprofile%",
        "$home",
        "~/",
        "$env:appdata",
        "%appdata%",
        "$env:localappdata",
        "%localappdata%",
        "$env:temp",
        "%temp%",
        "$env:systemroot",
        "%systemroot%",
        "$env:windir",
        "%windir%",
        "$env:programfiles",
        "%programfiles%",
    ] {
        if lower.contains(token) {
            return Some("命令访问了项目目录以外的系统或用户目录".into());
        }
    }
    let paths = match parsed {
        Some(pipelines) => {
            let mut paths = Vec::new();
            // A literal relative Git working-directory selector must not traverse a symlink
            // outside the project just because the command also uses a benign format option.
            for call in pipelines.iter().flatten() {
                if matches!(
                    call.words[0].to_ascii_lowercase().as_str(),
                    "git" | "git.exe"
                ) {
                    let mut args = &call.words[1..];
                    while let Some((flag, tail)) = args.split_first() {
                        if matches!(
                            flag.as_str(),
                            "--no-pager" | "--literal-pathspecs" | "--no-optional-locks"
                        ) {
                            args = tail;
                            continue;
                        }
                        if flag == "-C" {
                            if let Some(dir) = tail.first() {
                                if !Path::new(dir).is_absolute()
                                    && resolve_in_root(cwd, dir).is_err()
                                {
                                    return Some("Git 工作目录不在已授权项目内".into());
                                }
                            }
                        }
                        break;
                    }
                }
            }
            for arg in pipelines.iter().flatten().flat_map(|c| &c.words) {
                let value = arg
                    .split_once('=')
                    .filter(|(flag, _)| flag.starts_with('-'))
                    .map(|(_, v)| v)
                    .unwrap_or(arg);
                let path = Path::new(value);
                if path.components().any(|c| c == Component::ParentDir)
                    || (value.starts_with('\\') && !path.is_absolute())
                    || (value.as_bytes().get(1) == Some(&b':')
                        && value.as_bytes()[0].is_ascii_alphabetic()
                        && !path.is_absolute())
                {
                    return Some("命令包含上级目录或非明确的驱动器路径".into());
                }
                if path.is_absolute() {
                    paths.push(value.to_owned());
                } else {
                    paths.extend(absolute_paths(value));
                }
            }
            paths
        }
        None => absolute_paths(command),
    };
    for raw in paths {
        let path = Path::new(&raw);
        let unsafe_path = path.components().any(|c| c == Component::ParentDir)
            || !crate::files::path_is_within(root, path)
            || !path
                .ancestors()
                .find(|p| p.exists())
                .and_then(|p| p.canonicalize().ok())
                .is_some_and(|ancestor| crate::files::path_is_within(root, &ancestor));
        if unsafe_path {
            return Some(format!(
                "命令包含项目目录以外的绝对路径：{}",
                path.display()
            ));
        }
    }
    None
}

enum CommandRisk {
    Standard,
    Review(String),
    Deny(String),
}

fn conservative_deny(source: &str) -> Option<String> {
    conservative_patterns()
        .iter()
        .find(|rule| rule.regex.is_match(source))
        .map(|rule| rule.reason.to_owned())
}
fn assess(source: &str, root: &Path, cwd: &Path) -> CommandRisk {
    let parsed = command::parse(source);
    if parsed
        .as_ref()
        .is_some_and(|pipes| pipes.iter().flatten().any(command::storage_verb))
    {
        return CommandRisk::Deny("禁止磁盘格式化或分区操作".into());
    }
    if let Some(reason) = boundary_reason(source, parsed.as_deref(), root, cwd) {
        return CommandRisk::Deny(reason);
    }
    let Some(pipelines) = parsed else {
        return match conservative_deny(source) {
            Some(reason) => {
                CommandRisk::Deny(format!("无法安全解析此脚本，保守规则命中：{reason}"))
            }
            None => CommandRisk::Review("命令包含无法静态确认的脚本语法，请核对完整内容".into()),
        };
    };
    let mut review = None;
    for pipe in pipelines {
        for call in &pipe {
            if command::destructive_git(call) {
                return CommandRisk::Deny("禁止强制重置或清理 Git 工作区".into());
            }
            match command::recursive_delete(call) {
                Some(true) => return CommandRisk::Deny("禁止递归删除根目录或通配符目标".into()),
                Some(false) => {
                    if call
                        .words
                        .iter()
                        .skip(1)
                        .filter(|w| !w.starts_with('-'))
                        .any(|w| {
                            cwd.join(w)
                                .canonicalize()
                                .is_ok_and(|target| target == root)
                        })
                    {
                        return CommandRisk::Deny("禁止递归删除项目根目录".into());
                    }
                    review = Some("将递归删除项目内容，请核对目标".into());
                }
                None => {}
            }
        }
        // Only omit a proven data-only suffix. Bytes feeding an unknown or executable
        // consumer must remain visible to the conservative pipeline rules.
        let Some(last_opaque) = pipe.iter().rposition(|c| !command::data_operation(c)) else {
            continue;
        };
        let checked = &pipe[..=last_opaque];
        if checked.len() == 1 && command::repository_change(&checked[0]) {
            review = Some("将更改 Git 仓库，相关钩子或过滤器可能运行".into());
            continue;
        }
        if checked.len() == 1 && command::development_script(&checked[0]) {
            review = Some("将运行项目定义的脚本，实际操作取决于脚本内容".to_owned());
            continue;
        }
        let raw = checked
            .iter()
            .map(|c| c.source)
            .collect::<Vec<_>>()
            .join(" | ");
        if let Some(reason) = conservative_deny(&raw) {
            if checked.len() == 1
                && command::reporting_switch_projection(&checked[0])
                    .is_some_and(|projected| conservative_deny(&projected).is_none())
            {
                review = Some("已识别输出格式选项，其余操作需要人工核对".into());
                continue;
            }
            return CommandRisk::Deny(reason);
        }
        if let Some(reason) = pipe
            .iter()
            .filter(|c| !command::data_operation(c))
            .find_map(command::external_effect)
        {
            review = Some(reason.to_owned());
        } else if ["git push", "npm publish", "cargo publish"]
            .iter()
            .any(|k| raw.to_ascii_lowercase().contains(k))
        {
            review = Some("命令可能向远程仓库写入，请核对目标".into());
        } else if pipe.iter().any(command::opaque) {
            review.get_or_insert_with(|| "命令调用脚本或解释器，请核对完整内容".into());
        }
    }
    review.map_or(CommandRisk::Standard, CommandRisk::Review)
}

pub fn dangerous_command_reason(source: &str, root: &Path, cwd: &Path) -> Option<String> {
    match assess(source, root, cwd) {
        CommandRisk::Deny(reason) => Some(reason),
        _ => None,
    }
}

pub fn evaluate(tool: &str, args: &Value, root: &Path, settings: &Settings) -> PolicyDecision {
    match tool {
        "update_plan" | "list_files" | "search_files" | "read_file" | "git_status" | "git_diff"
        | "web_search" | "fetch_url" | "spawn_subagent" | "spawn_agents" | "read_skill" => {
            PolicyDecision::Allow
        }
        "write_file" | "apply_patch" => {
            let Some(path) = args.get("path").and_then(|v| v.as_str()) else {
                return PolicyDecision::Deny("缺少 path 参数".into());
            };
            match resolve_in_root(root, path).and_then(|abs| {
                ensure_safe_write_path(root, &abs)?;
                Ok(abs)
            }) {
                Ok(abs) => {
                    if settings.auto_approve_writes {
                        PolicyDecision::Allow
                    } else {
                        PolicyDecision::NeedsApproval(format!(
                            "将写入项目文件：{}",
                            abs.to_string_lossy()
                        ))
                    }
                }
                Err(err) => PolicyDecision::Deny(err.user_message()),
            }
        }
        "run_command" | "run_tests" => {
            let command = args
                .get("command")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if command.trim().is_empty() {
                return PolicyDecision::Deny("命令为空".into());
            }
            if command.chars().count() > 8000 {
                return PolicyDecision::Deny("命令过长".into());
            }
            let cwd = match args.get("cwd").and_then(|v| v.as_str()) {
                Some(dir) => match resolve_in_root(root, dir) {
                    Ok(p) if p.is_dir() => p,
                    Ok(_) => return PolicyDecision::Deny("cwd 必须是目录".into()),
                    Err(e) => return PolicyDecision::Deny(e.user_message()),
                },
                None => root.to_path_buf(),
            };
            let risk = assess(command, root, &cwd);
            if let CommandRisk::Deny(reason) = risk {
                return PolicyDecision::Deny(reason);
            }
            if let CommandRisk::Review(reason) = risk {
                return PolicyDecision::NeedsApproval(reason);
            }
            if settings.auto_approve_commands {
                PolicyDecision::Allow
            } else {
                PolicyDecision::NeedsApproval("此命令将在授权项目内以当前用户身份执行。".into())
            }
        }
        _ => PolicyDecision::Deny(format!("未知工具：{tool}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn root() -> (tempfile::TempDir, std::path::PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(dir.path()).unwrap();
        (dir, root)
    }

    #[test]
    fn read_tools_are_allowed() {
        let (_dir, root) = root();
        let decision = evaluate(
            "read_file",
            &json!({"path": "src/main.rs"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::Allow));
    }

    #[test]
    fn skill_and_parallel_agent_tools_are_allowed() {
        let (_dir, root) = root();
        for tool in ["read_skill", "spawn_subagent", "spawn_agents"] {
            let decision = evaluate(tool, &json!({}), &root, &Settings::default());
            assert!(matches!(decision, PolicyDecision::Allow), "{tool}");
        }
    }

    #[test]
    fn writes_need_approval_by_default() {
        let (_dir, root) = root();
        let decision = evaluate(
            "write_file",
            &json!({"path": "a.txt", "content": "hi"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::NeedsApproval(_)));
    }

    #[test]
    fn write_outside_root_is_denied() {
        let (_dir, root) = root();
        let decision = evaluate(
            "write_file",
            &json!({"path": "../a.txt", "content": "hi"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::Deny(_)));
    }

    #[test]
    fn dangerous_commands_are_denied() {
        let (_dir, root) = root();
        let decision = evaluate(
            "run_command",
            &json!({"command": "format C:"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::Deny(_)));
    }

    #[test]
    fn git_push_needs_approval() {
        let (_dir, root) = root();
        let decision = evaluate(
            "run_command",
            &json!({"command": "git push origin main"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::NeedsApproval(_)));
    }

    #[test]
    fn absolute_paths_outside_project_are_denied() {
        let (_dir, root) = root();
        let decision = evaluate(
            "run_command",
            &json!({"command": "Get-Content C:\\Windows\\win.ini"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::Deny(_)));
    }

    #[test]
    fn parent_traversal_in_commands_is_denied() {
        let (_dir, root) = root();
        let decision = evaluate(
            "run_command",
            &json!({"command": "Get-Content ..\\secret.txt"}),
            &root,
            &Settings::default(),
        );
        assert!(matches!(decision, PolicyDecision::Deny(_)));
    }
    // Classification only. No fixture below is ever passed to a shell.
    #[test]
    fn ordinary_data_is_not_a_system_command_but_still_follows_approval_mode() {
        let (_dir, root) = root();
        for cmd in [
            "git --no-pager log -1 --format='%h %s'",
            "git diff -- docs/format.md",
            "git clean -fdn -- ./format.txt",
            "git -C . log --format=%h",
            "cat ./docs/format.md | sls -Pattern shutdown",
            "git for-each-ref --format='%(refname:short)'",
            "rg -n 'shutdown|diskpart' src",
            "Get-Content -LiteralPath 'docs/format examples.md' | Select-Object -First 3",
            "Write-Output 'git push; restart-computer' | Select-String -Pattern 'restart-computer'",
            "Get-ChildItem | Format-Table -AutoSize",
            "Get-Process | Format-Table Name",
            "git status; rg -F 'net user' docs",
        ] {
            for auto in [false, true] {
                let mut settings = Settings::default();
                settings.auto_approve_commands = auto;
                let decision = evaluate("run_command", &json!({"command":cmd}), &root, &settings);
                assert!(
                    matches!(
                        (decision, auto),
                        (PolicyDecision::Allow, true) | (PolicyDecision::NeedsApproval(_), false)
                    ),
                    "{cmd}"
                );
            }
        }
    }
    #[test]
    fn actual_operations_and_protected_paths_stay_non_overridable() {
        let (_dir, root) = root();
        let mut settings = Settings::default();
        settings.auto_approve_commands = true;
        for cmd in [
            "format C:",
            "Format-Volume -DriveLetter X",
            "git status; diskpart",
            "Write-Output 'report' | Stop-Computer",
            "Clear-Disk",
            "Remove-Item -Force -Recurse .",
            "Remove-Item -Recurse src/*",
            "Get-Content 'HKLM:\\SOFTWARE'",
            "git diff -- sub/../private",
            "Get-ChildItem ..",
            r"Get-Content \Windows\win.ini",
            "rg --files --glob=../outside",
            "git reset --hard",
            "git commit -m 'format docs'; Format-Volume -DriveLetter X",
            "git -C . reset --hard",
            "git --no-pager clean --force",
            "powershell -Command 'Stop-Computer'",
            "Write-Output 'diskpart' | powershell",
            "Write-Output 'diskpart' | powershell | Out-String",
            "Start-Job { Get-Item . }",
        ] {
            assert!(
                matches!(
                    evaluate("run_command", &json!({"command":cmd}), &root, &settings),
                    PolicyDecision::Deny(_)
                ),
                "{cmd}"
            );
        }
    }
    #[test]
    fn ambiguous_scripts_and_remote_side_effects_need_human_review_in_full_mode() {
        let (_dir, root) = root();
        let mut settings = Settings::default();
        settings.auto_approve_commands = true;
        for cmd in [
            "dotnet format --verify-no-changes",
            "Remove-Item -Recurse ./generated",
            "tool --output-format=json",
            "git log --unknown-option --format=short",
            "git commit -m 'fix: format and shutdown documentation'",
            "git add -- docs/format.md",
            "git format-patch -1 --stdout",
            "git tag -a release-notes -m 'format docs'",
            "npm run format",
            "npm run test",
            "git.exe   push origin main",
            "cargo publish",
            "Get-Content $name",
            "powershell -Command 'Get-Date'",
        ] {
            assert!(
                matches!(
                    evaluate("run_command", &json!({"command":cmd}), &root, &settings),
                    PolicyDecision::NeedsApproval(_)
                ),
                "{cmd}"
            );
        }
    }
    #[test]
    fn unsupported_shapes_retain_conservative_checks() {
        let (_dir, root) = root();
        for cmd in [
            "tool --message 'format'",
            "tool --format='shutdown'",
            "tool --script 'format --format=json'",
            "git log --unknown-helper 'diskpart'",
            "Write-Output \"$(Stop-Computer)\"",
            "git log --format='unterminated",
        ] {
            assert!(
                dangerous_command_reason(cmd, &root, &root).is_some(),
                "{cmd}"
            );
        }
    }
    #[cfg(windows)]
    #[test]
    fn quoted_absolute_paths_checked_as_whole_arguments() {
        let tmp = tempfile::tempdir().unwrap();
        let project = tmp.path().join("my project");
        std::fs::create_dir(&project).unwrap();
        let canonical = project.canonicalize().unwrap();
        let root_delete = format!(
            "Remove-Item -Recurse -LiteralPath '{}'",
            crate::files::display_path(&canonical).display()
        );
        assert!(dangerous_command_reason(&root_delete, &canonical, &canonical).is_some());
        let good = format!(
            "Get-Content -LiteralPath '{}'",
            crate::files::display_path(&canonical)
                .join("new file.txt")
                .display()
        );
        assert!(dangerous_command_reason(&good, &canonical, &canonical).is_none());
        let bad = format!(
            "Get-Content '{}'",
            tmp.path().join("my project sibling/new file.txt").display()
        );
        assert!(dangerous_command_reason(&bad, &canonical, &canonical).is_some());
    }
}
