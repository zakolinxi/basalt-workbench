use std::path::Path;

use tauri::{Manager, State};

use crate::error::{AppError, AppResult};
use crate::models::{InstalledPlugin, McpServer, McpServerInput, McpTool, Skill, ToolInfo};
use crate::state::AppState;

// File traversal and hashing should not run on the desktop message loop or an HTTP worker.
async fn file_work<T: Send + 'static>(
    task: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|err| AppError::msg(format!("扩展文件操作未完成：{err}")))?
}

#[tauri::command]
pub async fn extension_preview(
    kind: String,
    path: String,
) -> AppResult<crate::models::ExtensionPreview> {
    file_work(move || match kind.as_str() {
        "skill" => crate::skills::inspect(Path::new(&path)),
        "plugin" => crate::plugins::inspect(Path::new(&path)),
        _ => Err(AppError::msg("未知的扩展类型")),
    })
    .await
}
#[tauri::command]
pub async fn skill_inspect(
    state: State<'_, AppState>,
    skill_id: String,
) -> AppResult<crate::models::ExtensionPreview> {
    let app = state.app.clone();
    file_work(move || crate::skills::inspect_installed(&app.state::<AppState>(), &skill_id)).await
}

#[tauri::command]
pub fn skill_list(state: State<'_, AppState>) -> AppResult<Vec<Skill>> {
    crate::skills::list(&state)
}

#[tauri::command]
pub async fn skill_install(
    state: State<'_, AppState>,
    path: String,
    expected_digest: Option<String>,
) -> AppResult<Skill> {
    let app = state.app.clone();
    file_work(move || {
        crate::skills::install_from_path(
            &app.state::<AppState>(),
            Path::new(&path),
            None,
            expected_digest.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub fn skill_set_enabled(
    state: State<'_, AppState>,
    skill_id: String,
    enabled: bool,
) -> AppResult<Skill> {
    crate::skills::set_enabled(&state, &skill_id, enabled)
}

#[tauri::command]
pub async fn skill_delete(state: State<'_, AppState>, skill_id: String) -> AppResult<()> {
    let app = state.app.clone();
    file_work(move || crate::skills::delete(&app.state::<AppState>(), &skill_id)).await
}

#[tauri::command]
pub fn mcp_server_list(state: State<'_, AppState>) -> AppResult<Vec<McpServer>> {
    crate::mcp::list_servers(&state)
}

#[tauri::command]
pub async fn mcp_server_save(
    state: State<'_, AppState>,
    input: McpServerInput,
) -> AppResult<McpServer> {
    let server = crate::mcp::save_server(&state, &input, None)?;
    crate::mcp::disconnect(&state, &server.id).await;
    Ok(server)
}

#[tauri::command]
pub async fn mcp_server_delete(state: State<'_, AppState>, server_id: String) -> AppResult<()> {
    crate::mcp::disconnect(&state, &server_id).await;
    crate::mcp::delete_server(&state, &server_id)
}

#[tauri::command]
pub async fn mcp_server_set_enabled(
    state: State<'_, AppState>,
    server_id: String,
    enabled: bool,
) -> AppResult<McpServer> {
    let server = crate::mcp::set_enabled(&state, &server_id, enabled)?;
    if !enabled {
        crate::mcp::disconnect(&state, &server_id).await;
    }
    Ok(server)
}

#[tauri::command]
pub async fn mcp_server_refresh(
    state: State<'_, AppState>,
    server_id: String,
) -> AppResult<Vec<McpTool>> {
    crate::mcp::refresh_tools(&state, &server_id).await
}

#[tauri::command]
pub fn mcp_tool_list(state: State<'_, AppState>, server_id: String) -> AppResult<Vec<McpTool>> {
    crate::mcp::list_tools(&state, &server_id)
}

#[tauri::command]
pub async fn mcp_server_test(
    state: State<'_, AppState>,
    server_id: String,
) -> AppResult<Vec<McpTool>> {
    crate::mcp::refresh_tools(&state, &server_id).await
}

#[tauri::command]
pub async fn mcp_tool_call(
    state: State<'_, AppState>,
    server_id: String,
    tool_name: String,
    arguments: serde_json::Value,
) -> AppResult<serde_json::Value> {
    let server = crate::mcp::get_server(&state, &server_id)?;
    if !server.enabled {
        return Err(AppError::msg("请先启用 MCP 服务器"));
    }
    let full_name = crate::mcp::tool_full_name(&server.id, &tool_name);
    let cancel = tokio_util::sync::CancellationToken::new();
    let (data, summary) = crate::mcp::call_tool(&state, &full_name, &arguments, &cancel).await?;
    Ok(serde_json::json!({"data": data, "summary": summary}))
}

#[tauri::command]
pub fn tool_registry(state: State<'_, AppState>) -> AppResult<Vec<ToolInfo>> {
    let mut tools = crate::agent::tools::tool_infos();
    tools.extend(crate::skills::tool_infos(&state));
    tools.extend(crate::mcp::tool_infos(&state)?);
    Ok(tools)
}

#[tauri::command]
pub fn plugin_list(state: State<'_, AppState>) -> AppResult<Vec<InstalledPlugin>> {
    crate::plugins::list(&state)
}

#[tauri::command]
pub async fn plugin_install(
    state: State<'_, AppState>,
    path: String,
    expected_digest: Option<String>,
) -> AppResult<InstalledPlugin> {
    // Register files and disabled components only. Import must never start a plugin process.
    let app = state.app.clone();
    file_work(move || {
        crate::plugins::install(
            &app.state::<AppState>(),
            Path::new(&path),
            expected_digest.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn plugin_uninstall(state: State<'_, AppState>, plugin_id: String) -> AppResult<()> {
    let servers = crate::mcp::list_servers(&state)?;
    for server in servers
        .iter()
        .filter(|s| s.plugin_id.as_deref() == Some(&plugin_id))
    {
        crate::mcp::disconnect(&state, &server.id).await;
    }
    let app = state.app.clone();
    file_work(move || crate::plugins::uninstall(&app.state::<AppState>(), &plugin_id)).await
}
