use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
};
use karrenta_server::{
    agent::AgentState,
    bridge::BridgeState,
    build_app_with_root,
    settings::{
        compute_modified, default_settings_map, detect_active_preset, presets, schema,
        search_catalog, validate_setting,
    },
};
use serde_json::{json, Value};
use tempfile::TempDir;
use tower::ServiceExt;

fn test_app() -> (TempDir, axum::Router) {
    let tmp = TempDir::new().unwrap();
    let web_dir = tmp.path().join("web");
    let shared_dir = tmp.path().join("Karrenta Shared");
    std::fs::create_dir_all(&web_dir).unwrap();
    std::fs::create_dir_all(&shared_dir).unwrap();
    let bridge = BridgeState::new(shared_dir, 4173, "7.1.0".to_string());
    let agent = AgentState::new(4173, None);
    let app = build_app_with_root(web_dir, tmp.path().to_path_buf(), bridge, agent);
    (tmp, app)
}

async fn json_body(resp: axum::response::Response) -> Value {
    let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[test]
fn settings_schema_and_presets_are_valid() {
    let items = schema();
    assert!(items.len() >= 100);
    for spec in items {
        let valid = validate_setting(spec.key, &spec.def);
        assert!(valid.is_ok(), "default invalid for {}: {:?}", spec.key, valid);
    }
    // Clamping and rejection
    assert_eq!(validate_setting("textScale", &json!(500)).unwrap(), json!(125));
    assert_eq!(validate_setting("textScale", &json!(10)).unwrap(), json!(85));
    assert!(validate_setting("font", &json!("roboto")).is_err());
    assert_eq!(validate_setting("accent", &json!("#EF4444")).unwrap(), json!("#ef4444"));
    assert!(validate_setting("devGridOverlay", &json!(true)).is_ok());
    assert!(validate_setting("devLogLevel", &json!("debug")).is_ok());

    // Presets
    assert_eq!(presets().len(), 4);
    for preset in presets() {
        let mut merged = default_settings_map();
        for (k, v) in &preset.settings {
            merged.insert(k.clone(), validate_setting(k, v).unwrap());
        }
        assert_eq!(detect_active_preset(&merged), Some(preset.id));
    }

    // Search
    let (secs, hits) = search_catalog("разработчику");
    assert!(!secs.is_empty());
    assert!(!hits.is_empty());

    // Diff
    let mut dirty = default_settings_map();
    dirty.insert("theme".into(), json!("dark"));
    dirty.insert("devGridOverlay".into(), json!(true));
    let (mods, by_sec) = compute_modified(&dirty);
    assert_eq!(mods.len(), 2);
    assert_eq!(by_sec.get("personalization"), Some(&1));
    assert_eq!(by_sec.get("developer"), Some(&1));
}

#[tokio::test]
async fn settings_http_lifecycle_patch_preset_reset_export_import() {
    let (_tmp, app) = test_app();

    // Foreign origin is blocked
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/settings")
                .header("host", "127.0.0.1:4173")
                .header("origin", "https://evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // GET /system/settings
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/settings")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["engine"], "rust");
    assert_eq!(body["settings"]["theme"], "light");

    // PATCH /system/settings
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("PATCH")
                .uri("/system/settings")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({ "theme": "dark", "textScale": 115, "devGridOverlay": true }).to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["appliedCount"], 3);
    assert_eq!(body["settings"]["theme"], "dark");
    assert_eq!(body["settings"]["textScale"], 115);
    assert_eq!(body["settings"]["devGridOverlay"], true);
    assert_eq!(body["diagnostics"]["modifiedCount"], 3);

    // POST /system/settings/preset
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/system/settings/preset")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .header("content-type", "application/json")
                .body(Body::from(json!({ "id": "zune" }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["activePreset"], "zune");
    assert_eq!(body["settings"]["accent"], "#e11d74");

    // GET /system/settings/export
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/settings/export")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let exported = json_body(res).await;
    assert_eq!(exported["kind"], "karrenta-settings");
    assert_eq!(exported["engine"], "rust");

    // POST /system/settings/reset (all)
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/system/settings/reset")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .header("content-type", "application/json")
                .body(Body::from(json!({ "all": true }).to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["diagnostics"]["modifiedCount"], 0);
    assert_eq!(body["settings"]["theme"], "light");

    // POST /system/settings/import
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/system/settings/import")
                .header("host", "127.0.0.1:4173")
                .header("origin", "http://127.0.0.1:4173")
                .header("content-type", "application/json")
                .body(Body::from(exported.to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["activePreset"], "zune");
}
