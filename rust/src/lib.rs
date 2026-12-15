pub mod agent;
pub mod bridge;
pub mod static_files;

use axum::{http::Uri, Router};
use std::{path::PathBuf, sync::Arc};

use agent::{agent_router, AgentState};
use bridge::{bridge_router, BridgeState};

pub fn build_app(
    web_root: PathBuf,
    bridge_state: Arc<BridgeState>,
    agent_state: Arc<AgentState>,
) -> Router {
    let static_root = web_root;
    Router::new()
        .merge(bridge_router(bridge_state))
        .merge(agent_router(agent_state))
        .fallback(move |uri: Uri| {
            let root = static_root.clone();
            async move { static_files::serve_static(root, uri).await }
        })
}
