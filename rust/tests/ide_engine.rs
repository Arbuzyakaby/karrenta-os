use axum::{
    body::Body,
    http::{header, Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use karrenta_server::{
    bridge::BridgeState,
    ide::{check_brackets, format_source, ide_router, resolve_safe_path, IdeState},
    system::{system_router, telemetry_middleware, SystemState},
};
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Arc};
use tempfile::TempDir;
use tower::ServiceExt;

fn make_test_app(port: u16) -> (TempDir, Router, Arc<SystemState>) {
    let dir = TempDir::new().unwrap();
    let shared = dir.path().join("shared");
    let ide_root = dir.path().join("Karrenta Studio");
    let bridge = BridgeState::with_hooks(
        shared,
        port,
        env!("CARGO_PKG_VERSION").to_string(),
        "b".repeat(64),
        "win32".to_string(),
        Arc::new(Vec::new),
        Arc::new(|_, _| Ok(())),
        Arc::new(|_| PathBuf::from(".")),
    );
    let system_state = SystemState::new(Arc::clone(&bridge));
    let ide_state = IdeState::with_root(Arc::clone(&bridge), ide_root);
    let app = Router::new()
        .merge(ide_router(ide_state))
        .merge(system_router(Arc::clone(&system_state)))
        .layer(axum::middleware::from_fn_with_state(
            Arc::clone(&system_state),
            telemetry_middleware,
        ));
    (dir, app, system_state)
}

async fn body_json(resp: axum::response::Response) -> Value {
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).unwrap()
}

fn local_get(uri: &str, port: u16) -> Request<Body> {
    Request::builder()
        .uri(uri)
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .body(Body::empty())
        .unwrap()
}

fn local_delete(uri: &str, port: u16) -> Request<Body> {
    Request::builder()
        .method("DELETE")
        .uri(uri)
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .body(Body::empty())
        .unwrap()
}

fn local_post(uri: &str, port: u16, payload: Value) -> Request<Body> {
    Request::builder()
        .method("POST")
        .uri(uri)
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(payload.to_string()))
        .unwrap()
}

#[tokio::test]
async fn ide_status_seeds_starters_and_records_metrics() {
    let port = 43301;
    let (dir, app, system_state) = make_test_app(port);

    let resp = app
        .clone()
        .oneshot(local_get("/ide/status", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let json = body_json(resp).await;
    assert_eq!(json["ok"], true);
    assert_eq!(json["engine"], "rust");
    assert_eq!(json["version"], env!("CARGO_PKG_VERSION"));
    assert!(json["toolchains"].is_object());

    let root = dir.path().join("Karrenta Studio");
    assert!(root.join("hello-js/index.js").is_file());
    assert!(root.join("hello-py/main.py").is_file());
    assert!(root.join("hello-rust/main.rs").is_file());
    assert!(root.join("web-app/index.html").is_file());

    // Calling status again must remain idempotent
    let resp2 = app.oneshot(local_get("/ide/status", port)).await.unwrap();
    assert_eq!(resp2.status(), StatusCode::OK);

    assert_eq!(system_state.http.subsystems().ide, 2);
}

#[tokio::test]
async fn ide_blocks_foreign_origin() {
    let port = 43302;
    let (_dir, app, _sys) = make_test_app(port);

    let req = Request::builder()
        .uri("/ide/status")
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .header(header::ORIGIN, "https://evil.example")
        .body(Body::empty())
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    assert_eq!(resp.status(), StatusCode::FORBIDDEN);
    let json = body_json(resp).await;
    assert_eq!(json["ok"], false);

    let req2 = Request::builder()
        .method("POST")
        .uri("/ide/format")
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .header(header::ORIGIN, "https://evil.example")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(json!({ "lang": "json", "content": "{}" }).to_string()))
        .unwrap();
    let resp2 = app.oneshot(req2).await.unwrap();
    assert_eq!(resp2.status(), StatusCode::FORBIDDEN);
}

#[test]
fn ide_resolve_safe_path_blocks_traversal_and_reserved_names() {
    let dir = TempDir::new().unwrap();
    let root = dir.path();

    assert!(resolve_safe_path(root, "hello/world.js").is_ok());
    assert!(resolve_safe_path(root, "sub\\file.rs").is_ok());

    for bad in [
        "",
        "/",
        "\\secret",
        "../outside.txt",
        "a/../../outside.txt",
        "C:\\Windows\\System32\\cmd.exe",
        "C:foo.txt",
        "CON",
        "con.txt",
        "PRN",
        "AUX.js",
        "NUL",
        "COM1",
        "LPT9.rs",
        "bad\0name.txt",
        "stream.txt:ads",
        "trailing.",
        "trailing ",
    ] {
        assert!(
            resolve_safe_path(root, bad).is_err(),
            "expected path {bad:?} to be rejected"
        );
    }
}

#[tokio::test]
async fn ide_full_crud_and_tree() {
    let port = 43303;
    let (_dir, app, _sys) = make_test_app(port);

    // mkdir
    let resp = app
        .clone()
        .oneshot(local_post("/ide/mkdir", port, json!({ "path": "sandbox/nested" })))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // write file
    let content = "line 1\nline 2\nline 3\n";
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/file",
            port,
            json!({ "path": "sandbox/nested/demo.txt", "content": content }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let written = body_json(resp).await;
    assert_eq!(written["ok"], true);
    assert_eq!(written["lines"], 3);
    assert_eq!(written["size"], content.len());

    // read file
    let resp = app
        .clone()
        .oneshot(local_get("/ide/file?path=sandbox/nested/demo.txt", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let read_json = body_json(resp).await;
    assert_eq!(read_json["content"], content);

    // rename file
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/rename",
            port,
            json!({ "from": "sandbox/nested/demo.txt", "to": "sandbox/moved.js" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // tree reflects new file and skips old
    let resp = app
        .clone()
        .oneshot(local_get("/ide/tree", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let tree = body_json(resp).await;
    assert_eq!(tree["ok"], true);
    let tree_str = tree.to_string();
    assert!(tree_str.contains("moved.js"));
    assert!(!tree_str.contains("demo.txt"));

    // traversal over HTTP rejected
    let resp = app
        .clone()
        .oneshot(local_get("/ide/file?path=../secret.txt", port))
        .await
        .unwrap();
    assert!(resp.status().is_client_error());

    // delete file & directory
    let resp = app
        .clone()
        .oneshot(local_delete("/ide/file?path=sandbox/moved.js", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    let resp = app
        .clone()
        .oneshot(local_delete("/ide/file?path=sandbox", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);

    // deleted file is 404
    let resp = app
        .oneshot(local_get("/ide/file?path=sandbox/moved.js", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn ide_search_case_sensitive_and_insensitive() {
    let port = 43304;
    let (_dir, app, _sys) = make_test_app(port);

    app.clone()
        .oneshot(local_post(
            "/ide/file",
            port,
            json!({ "path": "notes/a.txt", "content": "Alpha\nbeta\nKarrentaToken\n" }),
        ))
        .await
        .unwrap();

    let resp = app
        .clone()
        .oneshot(local_get("/ide/search?q=karrentatoken&case=0", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let ci = body_json(resp).await;
    assert_eq!(ci["matches"].as_array().unwrap().len(), 1);
    assert_eq!(ci["matches"][0]["line"], 3);

    let resp = app
        .clone()
        .oneshot(local_get("/ide/search?q=karrentatoken&case=1", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let cs = body_json(resp).await;
    assert_eq!(cs["matches"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn ide_format_json_js_and_rust() {
    let port = 43305;
    let (_dir, app, _sys) = make_test_app(port);

    // JSON formatting
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/format",
            port,
            json!({ "lang": "json", "content": "{\"b\":2,\"a\":[1,2]}" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let j = body_json(resp).await;
    assert_eq!(
        j["formatted"].as_str().unwrap(),
        "{\n  \"a\": [\n    1,\n    2\n  ],\n  \"b\": 2\n}\n"
    );

    // Invalid JSON rejected
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/format",
            port,
            json!({ "lang": "json", "content": "{broken}" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::BAD_REQUEST);

    // JS brace indentation + trailing whitespace + blank line collapse
    let js = "function foo() {   \r\nconsole.log(\"{\");\r\n\r\n\r\n\r\nreturn 1;\r\n}";
    let formatted_js = format_source(js, "js").unwrap();
    assert_eq!(
        formatted_js,
        "function foo() {\n  console.log(\"{\");\n\n  return 1;\n}\n"
    );

    // Rust 4-space brace indentation respecting lifetimes
    let rs = "fn test<'a>(x: &'a str) {\nprintln!(\"{}\", x);\n}";
    let formatted_rs = format_source(rs, "rust").unwrap();
    assert_eq!(
        formatted_rs,
        "fn test<'a>(x: &'a str) {\n    println!(\"{}\", x);\n}\n"
    );
}

#[tokio::test]
async fn ide_diagnostics_json_brackets_and_js() {
    let port = 43306;
    let (_dir, app, _sys) = make_test_app(port);

    // Bracket checker ignores strings & comments, handles Rust lifetimes
    assert!(check_brackets("fn f<'a>() { let s = \"([{\"; // )\n }").is_empty());
    let bad_brackets = check_brackets("function x() {\n  return (1 + 2];\n");
    assert!(!bad_brackets.is_empty());

    // Valid JSON -> 0 diagnostics
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/diagnostics",
            port,
            json!({ "path": "data.json", "content": "{\"ok\": true}" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let ok_json = body_json(resp).await;
    assert_eq!(ok_json["diagnostics"].as_array().unwrap().len(), 0);

    // Broken JSON -> diagnostic with line & col
    let resp = app
        .clone()
        .oneshot(local_post(
            "/ide/diagnostics",
            port,
            json!({ "path": "broken.json", "content": "{\n  \"a\": \n}" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bad_json = body_json(resp).await;
    let diags = bad_json["diagnostics"].as_array().unwrap();
    assert!(!diags.is_empty());
    assert!(diags.iter().any(|d| d["source"] == "json" && d["line"].as_u64().unwrap() >= 1));

    // Broken JS syntax check (uses node --check when node is installed)
    let resp = app
        .oneshot(local_post(
            "/ide/diagnostics",
            port,
            json!({ "path": "bad.js", "content": "function oops( { return 1; }" }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let bad_js = body_json(resp).await;
    assert!(!bad_js["diagnostics"].as_array().unwrap().is_empty());
}

#[tokio::test]
async fn ide_run_js_and_html_preview() {
    let port = 43307;
    let (_dir, app, _sys) = make_test_app(port);

    // Check if node is available
    let status_resp = app
        .clone()
        .oneshot(local_get("/ide/status", port))
        .await
        .unwrap();
    let status = body_json(status_resp).await;
    if status["toolchains"]["node"].is_string() {
        let resp = app
            .clone()
            .oneshot(local_post(
                "/ide/run",
                port,
                json!({
                    "path": "tmp/hello.js",
                    "content": "console.log('sum=' + (20 + 22));"
                }),
            ))
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let run = body_json(resp).await;
        assert_eq!(run["ok"], true);
        assert_eq!(run["runner"], "node");
        assert_eq!(run["exitCode"], 0);
        assert_eq!(run["timedOut"], false);
        assert!(run["stdout"].as_str().unwrap().contains("sum=42"));
    }

    // HTML preview mode
    let html = "<h1>Hello Preview</h1>";
    let resp = app
        .oneshot(local_post(
            "/ide/run",
            port,
            json!({ "path": "preview/index.html", "content": html }),
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let prev = body_json(resp).await;
    assert_eq!(prev["ok"], true);
    assert_eq!(prev["runner"], "preview");
    assert_eq!(prev["exitCode"], 0);
    assert_eq!(prev["previewHtml"], html);
}
