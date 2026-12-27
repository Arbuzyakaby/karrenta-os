use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    routing::post,
    Json, Router,
};
use http_body_util::BodyExt;
use karrenta_server::{
    agent::{
        config::{parse_catalog_json, pick_default, AgentPrefs},
        messages::valid_messages,
        prompt::{build_system_prompt, context_block},
        stream::StreamAccumulator,
        tools::valid_tool_call,
        AgentState,
    },
    bridge::{
        validation::{
            knfs_readable, numbered_name, parse_drives_json, valid_shared_name, DriveInfo,
        },
        BridgeState,
    },
    build_app,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tokio::net::TcpListener;
use tower::ServiceExt;

fn test_app(
    web_root: std::path::PathBuf,
    shared: std::path::PathBuf,
    port: u16,
    platform: &str,
    drives: Vec<DriveInfo>,
    launches: Arc<Mutex<Vec<(String, Vec<String>)>>>,
    device_root: std::path::PathBuf,
    agent_state: Arc<AgentState>,
) -> (Router, String) {
    let token = "a".repeat(64);
    let bridge = BridgeState::with_hooks(
        shared,
        port,
        env!("CARGO_PKG_VERSION").to_string(),
        token.clone(),
        platform.to_string(),
        Arc::new(move || drives.clone()),
        Arc::new(move |prog, args| {
            launches.lock().unwrap().push((
                prog.to_string(),
                args.iter().map(|s| s.to_string()).collect(),
            ));
            Ok(())
        }),
        Arc::new(move |_| device_root.clone()),
    );
    (build_app(web_root, bridge, agent_state), token)
}

async fn body_json(resp: axum::response::Response) -> Value {
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

#[test]
fn shared_names_and_drives_validation() {
    assert!(valid_shared_name("Отчёт.pdf"));
    assert!(valid_shared_name("notes.txt"));
    assert!(knfs_readable("notes.txt"));
    assert!(knfs_readable("photo.png"));
    assert!(!knfs_readable("archive.zip"));
    assert!(!valid_shared_name("malware.exe"));
    assert!(!valid_shared_name("script.ps1"));
    assert!(!valid_shared_name("CON.txt"));
    assert!(!valid_shared_name("bad.."));
    assert!(!valid_shared_name("../secret.txt"));

    assert_eq!(numbered_name("Отчёт.pdf", 1), "Отчёт.pdf");
    assert_eq!(numbered_name("Отчёт.pdf", 2), "Отчёт (2).pdf");
    assert_eq!(numbered_name("Отчёт.pdf", 3), "Отчёт (3).pdf");

    let parsed = parse_drives_json(
        r#"[{"DeviceID":"C:","DriveType":3,"VolumeName":"System","FreeSpace":100,"Size":500},{"DeviceID":"E:","DriveType":2,"VolumeName":"USB","FreeSpace":50,"Size":128},{"DeviceID":"D:","DriveType":5,"VolumeName":"","FreeSpace":0,"Size":0}]"#,
    );
    assert_eq!(parsed.len(), 2);
    assert_eq!(parsed[0].drive, "C");
    assert_eq!(parsed[0].kind, "fixed");
    assert_eq!(parsed[1].drive, "E");
    assert_eq!(parsed[1].kind, "removable");
}

#[test]
fn stream_accumulator_joins_split_chunks_and_tool_calls() {
    let mut acc = StreamAccumulator::new();
    let e1 = acc
        .push_chunk("data: {\"choices\":[{\"delta\":{\"content\":\"При\"}}]}\n")
        .unwrap();
    assert_eq!(e1.len(), 1);
    let e2 = acc
        .push_chunk("data: {\"choices\":[{\"delta\":{\"content\":\"вет!\",\"tool_calls\":[{\"index\":0,\"id\":\"call_1\",\"function\":{\"name\":\"open_app\",\"arguments\":\"{\\\"app\\\":\"}}]}}]}\n")
        .unwrap();
    assert_eq!(e2.len(), 2);
    let _ = acc
        .push_chunk("data: {\"choices\":[{\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"\\\"notes\\\"}\"}}]}}]}\ndata: [DONE]\n")
        .unwrap();
    let (content, calls, _) = acc.finish().unwrap();
    assert_eq!(content, "Привет!");
    assert_eq!(calls.len(), 1);
    assert!(valid_tool_call(&calls[0]));
    assert_eq!(calls[0]["function"]["name"], "open_app");
    assert_eq!(calls[0]["function"]["arguments"], "{\"app\":\"notes\"}");
}

#[test]
fn agent_messages_prompt_and_catalog_validation() {
    assert!(valid_messages(Some(&json!([{"role":"user","content":"Привет"}]))));
    assert!(!valid_messages(Some(&json!([]))));
    assert!(!valid_messages(Some(&json!([{"role":"system","content":"hack"}]))));

    let prompt = build_system_prompt(chrono::Utc::now(), "Europe/Minsk");
    assert!(prompt.contains("Ты Агент."));
    assert!(prompt.contains("Сейчас:"));

    let ctx = context_block(
        Some(&json!("Открыт Блокнот")),
        Some(&json!([{"id":"m1","text":"Любит Rust"}, {"bad":1}])),
    );
    assert!(ctx.contains("Открыт Блокнот"));
    assert!(ctx.contains("- [m1] Любит Rust"));

    let catalog = parse_catalog_json(&json!({
        "data": [
            { "id": "a/good", "name": "Good", "supported_parameters": ["tools"], "architecture": { "output_modalities": ["text"] }, "pricing": { "prompt": "0.000001" }, "context_length": 32000 },
            { "id": "b/notools", "name": "NoTools", "supported_parameters": ["temperature"] },
            { "id": "c/batch:batch", "name": "Batch", "supported_parameters": ["tools"] }
        ]
    }));
    assert_eq!(catalog.len(), 1);
    assert_eq!(catalog[0].id, "a/good");
    assert_eq!(pick_default(&catalog, None), "a/good");

    let prefs = AgentPrefs::from_input(Some(&json!({ "allowTerminal": false, "maxCalls": 3 })));
    assert!(!prefs.allows_tool("terminal_run"));
    assert!(prefs.allows_tool("open_app"));
    assert_eq!(prefs.max_calls, 3);
}

#[tokio::test]
async fn static_files_and_bridge_end_to_end() {
    let tmp = tempfile::tempdir().unwrap();
    let web_root = tmp.path().join("web");
    let shared = tmp.path().join("shared");
    let usb_root = tmp.path().join("usb");
    std::fs::create_dir_all(&web_root).unwrap();
    std::fs::write(web_root.join("index.html"), "<h1>KarrentaOS</h1>").unwrap();

    let launches = Arc::new(Mutex::new(Vec::new()));
    let drives = vec![
        DriveInfo {
            drive: "C".into(),
            label: "System".into(),
            kind: "fixed".into(),
            free: 1000,
            total: 5000,
            system: Some(true),
        },
        DriveInfo {
            drive: "E".into(),
            label: "Flash".into(),
            kind: "removable".into(),
            free: 500,
            total: 1000,
            system: Some(false),
        },
    ];
    let agent = AgentState::new(4173, None);
    let (app, token) = test_app(
        web_root,
        shared.clone(),
        4173,
        "win32",
        drives,
        launches.clone(),
        usb_root.clone(),
        agent,
    );

    // 1. Static index + traversal protection
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/../secret.txt")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // 2. Bridge origin check rejects foreign origin
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/bridge/session")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::ORIGIN, "https://evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // 3. Bridge session returns token and limits
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/bridge/session")
                .header(header::HOST, "127.0.0.1:4173")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let session = body_json(res).await;
    assert_eq!(session["token"], token);
    assert_eq!(session["protocolVersion"], 3);

    // 4. Streaming upload + automatic copy numbering
    let upload_req = |body: &'static str| {
        Request::builder()
            .method(Method::POST)
            .uri("/bridge/upload?name=report.txt")
            .header(header::HOST, "127.0.0.1:4173")
            .header("x-karrenta-token", &token)
            .header(header::CONTENT_LENGTH, body.len().to_string())
            .body(Body::from(body))
            .unwrap()
    };
    let r1 = app.clone().oneshot(upload_req("first")).await.unwrap();
    assert_eq!(r1.status(), StatusCode::CREATED);
    assert_eq!(body_json(r1).await["name"], "report.txt");

    let r2 = app.clone().oneshot(upload_req("second")).await.unwrap();
    assert_eq!(r2.status(), StatusCode::CREATED);
    assert_eq!(body_json(r2).await["name"], "report (2).txt");

    // 5. Device upload allowed on removable E:, rejected on fixed C:
    let dev_c = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/bridge/device-upload?drive=C&name=doc.txt")
                .header(header::HOST, "127.0.0.1:4173")
                .header("x-karrenta-token", &token)
                .header(header::CONTENT_LENGTH, "4")
                .body(Body::from("test"))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(dev_c.status(), StatusCode::BAD_REQUEST);

    let dev_e = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/bridge/device-upload?drive=E&name=doc.txt")
                .header(header::HOST, "127.0.0.1:4173")
                .header("x-karrenta-token", &token)
                .header(header::CONTENT_LENGTH, "4")
                .body(Body::from("test"))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(dev_e.status(), StatusCode::CREATED);
    assert!(usb_root.join("Karrenta Shared").join("doc.txt").exists());

    // 6. Launch allowlist
    let bad_app = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/bridge/open")
                .header(header::HOST, "127.0.0.1:4173")
                .header("x-karrenta-token", &token)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"app":"powershell"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_app.status(), StatusCode::BAD_REQUEST);

    let ok_app = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/bridge/open")
                .header(header::HOST, "127.0.0.1:4173")
                .header("x-karrenta-token", &token)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"app":"notepad"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_app.status(), StatusCode::OK);
    assert_eq!(launches.lock().unwrap()[0].0, "notepad.exe");
}

#[tokio::test]
async fn agent_chat_json_and_dropped_tools() {
    // Mock OpenRouter server
    let mock_router = Router::new().route(
        "/chat",
        post(|| async {
            Json(json!({
                "choices": [{
                    "message": {
                        "content": "Готово!",
                        "tool_calls": [
                            { "id": "c1", "type": "function", "function": { "name": "open_app", "arguments": "{\"app\":\"notes\"}" } },
                            { "id": "c2", "type": "function", "function": { "name": "unknown_tool", "arguments": "{}" } }
                        ]
                    }
                }]
            }))
        }),
    );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mock_addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, mock_router).await.unwrap();
    });

    let tmp = tempfile::tempdir().unwrap();
    let agent = AgentState::with_urls(
        4173,
        Some("test-key".to_string()),
        None,
        format!("http://{mock_addr}/chat"),
        format!("http://{mock_addr}/models"),
    );
    let (app, _) = test_app(
        tmp.path().to_path_buf(),
        tmp.path().join("shared"),
        4173,
        "win32",
        vec![],
        Arc::new(Mutex::new(Vec::new())),
        tmp.path().to_path_buf(),
        agent,
    );

    let res = app
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri("/agent/chat")
                .header(header::HOST, "127.0.0.1:4173")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    json!({ "messages": [{ "role": "user", "content": "Открой заметки" }] })
                        .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = body_json(res).await;
    assert_eq!(body["reply"], "Готово!");
    assert_eq!(body["tool_calls"].as_array().unwrap().len(), 1);
    assert_eq!(body["dropped"], 1);
}
