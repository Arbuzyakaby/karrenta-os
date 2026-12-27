pub mod backup;
pub mod knfs;
pub mod reconcile;
pub mod versioning;

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
    Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::UNIX_EPOCH,
};

use crate::bridge::BridgeState;

pub struct WorkspaceState {
    pub root: PathBuf,
    pub bridge: Arc<BridgeState>,
}

impl WorkspaceState {
    pub fn new(root: PathBuf, bridge: Arc<BridgeState>) -> Arc<Self> {
        Arc::new(Self { root, bridge })
    }

    fn snapshots_dir(&self) -> PathBuf {
        self.root.join(".karrenta-snapshots")
    }
}

fn json_response(status: StatusCode, value: Value) -> Response {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-content-type-options", "nosniff")
        .body(Body::from(value.to_string()))
        .unwrap()
}

fn check_local_origin(bridge: &BridgeState, headers: &HeaderMap) -> Result<(), Response> {
    if !bridge.is_local_origin(headers) {
        return Err(json_response(
            StatusCode::FORBIDDEN,
            json!({ "error": "Доступ только из локальной KarrentaOS" }),
        ));
    }
    Ok(())
}

fn sanitize_snapshot_name(name: &str) -> Option<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed.len() > 80 {
        return None;
    }
    if !trimmed
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    {
        return None;
    }
    if trimmed.contains("..") {
        return None;
    }
    Some(trimmed.to_string())
}

async fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension(format!("tmp.{}", std::process::id()));
    tokio::fs::write(&tmp, bytes).await?;
    tokio::fs::rename(&tmp, path).await?;
    Ok(())
}

pub fn workspace_router(state: Arc<WorkspaceState>) -> Router {
    Router::new()
        .route("/system/snapshots", get(handle_list_snapshots).post(handle_save_snapshot))
        .route("/system/workspace/reconcile", post(handle_reconcile))
        .route("/system/workspace/merge", post(handle_merge))
        .with_state(state)
}

async fn handle_list_snapshots(
    State(state): State<Arc<WorkspaceState>>,
    headers: HeaderMap,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let dir = state.snapshots_dir();
    let mut items = Vec::new();
    if let Ok(mut rd) = tokio::fs::read_dir(&dir).await {
        while let Ok(Some(entry)) = rd.next_entry().await {
            let fname = entry.file_name().to_string_lossy().to_string();
            if !fname.ends_with(".json") {
                continue;
            }
            let Ok(meta) = entry.metadata().await else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            items.push(json!({
                "name": fname.trim_end_matches(".json"),
                "file": fname,
                "size": meta.len(),
                "modified": modified
            }));
        }
    }
    items.sort_by(|a, b| {
        b.get("modified")
            .and_then(|v| v.as_u64())
            .cmp(&a.get("modified").and_then(|v| v.as_u64()))
    });
    json_response(StatusCode::OK, json!({ "ok": true, "snapshots": items }))
}

#[derive(Deserialize)]
struct SaveSnapshotBody {
    name: String,
    data: Value,
}

async fn handle_save_snapshot(
    State(state): State<Arc<WorkspaceState>>,
    headers: HeaderMap,
    axum::Json(body): axum::Json<SaveSnapshotBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let Some(safe_name) = sanitize_snapshot_name(&body.name) else {
        return json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": "Недопустимое имя снимка" }),
        );
    };
    let migrated = match backup::prepare_restore(&body.data) {
        Ok(m) => m,
        Err(err) => {
            return json_response(
                StatusCode::BAD_REQUEST,
                json!({ "ok": false, "error": err }),
            )
        }
    };
    let dir = state.snapshots_dir();
    if let Err(e) = tokio::fs::create_dir_all(&dir).await {
        return json_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            json!({ "ok": false, "error": e.to_string() }),
        );
    }
    let file_path = dir.join(format!("{safe_name}.json"));
    let encoded = match serde_json::to_vec_pretty(&migrated) {
        Ok(b) => b,
        Err(e) => {
            return json_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                json!({ "ok": false, "error": e.to_string() }),
            )
        }
    };
    if let Err(e) = write_atomic(&file_path, &encoded).await {
        return json_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            json!({ "ok": false, "error": e.to_string() }),
        );
    }
    json_response(
        StatusCode::CREATED,
        json!({
            "ok": true,
            "name": safe_name,
            "size": encoded.len(),
            "schemaVersion": migrated.get("schemaVersion")
        }),
    )
}

#[derive(Deserialize)]
struct ReconcileBody {
    base: Option<Value>,
    local: Option<Value>,
    remote: Option<Value>,
}

async fn handle_reconcile(
    State(state): State<Arc<WorkspaceState>>,
    headers: HeaderMap,
    axum::Json(body): axum::Json<ReconcileBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    match reconcile::reconcile(body.base.as_ref(), body.local.as_ref(), body.remote.as_ref()) {
        Ok(merged) => json_response(StatusCode::OK, json!({ "ok": true, "merged": merged })),
        Err(err) => json_response(
            StatusCode::CONFLICT,
            json!({ "ok": false, "error": err }),
        ),
    }
}

#[derive(Deserialize)]
struct MergeBody {
    target: Value,
    incoming: Value,
}

async fn handle_merge(
    State(state): State<Arc<WorkspaceState>>,
    headers: HeaderMap,
    axum::Json(body): axum::Json<MergeBody>,
) -> Response {
    if let Err(resp) = check_local_origin(&state.bridge, &headers) {
        return resp;
    }
    let mut target = body.target;
    match backup::merge_backup(&mut target, &body.incoming) {
        Ok(imported) => json_response(
            StatusCode::OK,
            json!({ "ok": true, "importedFiles": imported, "state": target }),
        ),
        Err(err) => json_response(
            StatusCode::BAD_REQUEST,
            json!({ "ok": false, "error": err }),
        ),
    }
}
