pub mod agent;
pub mod bridge;
pub mod browser;
pub mod calc;
pub mod cli;
pub mod crypto;
pub mod desktop;
pub mod files;
pub mod ide;
pub mod notes;
pub mod security;
pub mod settings;
pub mod soul;
pub mod static_files;
pub mod system;
pub mod workspace;

use axum::{http::Uri, middleware, Router};
use std::{path::PathBuf, sync::Arc};

use agent::{agent_router, AgentState};
use bridge::{bridge_router, BridgeState};
use browser::{browser_router, BrowserState};
use calc::calc_router;
use desktop::{desktop_router, DesktopState};
use files::{files_router, FilesState};
use ide::{ide_router, IdeState};
use security::{security_middleware, security_router, SecurityState};
use settings::{settings_router, SettingsState};
use system::{system_router, telemetry_middleware, SystemState};
use workspace::{workspace_router, WorkspaceState};

pub fn build_app(
    web_root: PathBuf,
    bridge_state: Arc<BridgeState>,
    agent_state: Arc<AgentState>,
) -> Router {
    let workspace_root = web_root
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| web_root.clone());
    build_app_with_root(web_root, workspace_root, bridge_state, agent_state)
}

pub fn build_app_with_root(
    web_root: PathBuf,
    workspace_root: PathBuf,
    bridge_state: Arc<BridgeState>,
    agent_state: Arc<AgentState>,
) -> Router {
    let desktop_state = DesktopState::new_headless(bridge_state.version.clone());
    build_app_with_desktop(web_root, workspace_root, bridge_state, agent_state, desktop_state)
}

pub fn build_app_with_desktop(
    web_root: PathBuf,
    workspace_root: PathBuf,
    bridge_state: Arc<BridgeState>,
    agent_state: Arc<AgentState>,
    desktop_state: Arc<DesktopState>,
) -> Router {
    let security_state = SecurityState::new(bridge_state.port, desktop_state.is_native);
    build_app_with_security(
        web_root,
        workspace_root,
        bridge_state,
        agent_state,
        desktop_state,
        security_state,
    )
}

pub fn build_app_with_security(
    web_root: PathBuf,
    workspace_root: PathBuf,
    bridge_state: Arc<BridgeState>,
    agent_state: Arc<AgentState>,
    desktop_state: Arc<DesktopState>,
    security_state: Arc<SecurityState>,
) -> Router {
    let static_root = web_root;
    let prefer_embedded = desktop_state.is_native;
    let system_state = SystemState::new_with_root(Arc::clone(&bridge_state), workspace_root.clone());
    let workspace_state = WorkspaceState::new(workspace_root.clone(), Arc::clone(&bridge_state));
    let browser_state = BrowserState::new(Arc::clone(&bridge_state));
    let ide_state = IdeState::new(Arc::clone(&bridge_state), workspace_root.clone());
    let files_state = FilesState::new(workspace_root.clone(), Arc::clone(&bridge_state));
    let settings_state = SettingsState::new(Arc::clone(&bridge_state), workspace_root);
    Router::new()
        .merge(bridge_router(bridge_state))
        .merge(agent_router(agent_state))
        .merge(browser_router(browser_state))
        .merge(ide_router(ide_state))
        .merge(files_router(files_state))
        .merge(settings_router(settings_state))
        .merge(security_router(Arc::clone(&security_state)))
        .merge(system_router(Arc::clone(&system_state)))
        .merge(workspace_router(workspace_state))
        .merge(desktop_router(desktop_state))
        .merge(calc_router())
        .merge(notes::router())
        .merge(soul::router())
        .fallback(move |uri: Uri| {
            let root = static_root.clone();
            async move { static_files::serve_static_with_mode(root, uri, prefer_embedded).await }
        })
        .layer(middleware::from_fn_with_state(
            system_state,
            telemetry_middleware,
        ))
        .layer(middleware::from_fn_with_state(
            security_state,
            security_middleware,
        ))
}
