use axum::{
    body::Body,
    http::{header, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use http_body_util::BodyExt;
use karrenta_server::{
    bridge::BridgeState,
    browser::{
        browser_router, extract_reader, is_blocked_ip, parse_ddg_html, rewrite_css, rewrite_html,
        validate_url_syntax, BrowserState,
    },
    system::{system_router, telemetry_middleware, SystemState},
};
use serde_json::Value;
use std::{net::IpAddr, path::PathBuf, sync::Arc};
use tokio::net::TcpListener;
use tower::ServiceExt;
use url::Url;

fn make_bridge(port: u16) -> Arc<BridgeState> {
    let shared = std::env::temp_dir().join(format!("karrenta-browser-test-{port}"));
    BridgeState::with_hooks(
        shared,
        port,
        env!("CARGO_PKG_VERSION").to_string(),
        "a".repeat(64),
        "win32".to_string(),
        Arc::new(Vec::new),
        Arc::new(|_, _| Ok(())),
        Arc::new(|_| PathBuf::from(".")),
    )
}

async fn body_bytes(resp: axum::response::Response) -> bytes::Bytes {
    resp.into_body().collect().await.unwrap().to_bytes()
}

async fn body_text(resp: axum::response::Response) -> String {
    String::from_utf8(body_bytes(resp).await.to_vec()).unwrap()
}

async fn body_json(resp: axum::response::Response) -> Value {
    serde_json::from_slice(&body_bytes(resp).await).unwrap()
}

fn local_get(uri: &str, port: u16) -> Request<Body> {
    Request::builder()
        .uri(uri)
        .header(header::HOST, format!("127.0.0.1:{port}"))
        .body(Body::empty())
        .unwrap()
}

#[tokio::test]
async fn browser_status_returns_engine_and_32_char_hex_token() {
    let port = 43210;
    let bridge = make_bridge(port);
    let system_state = SystemState::new(Arc::clone(&bridge));
    let browser_state = BrowserState::new(Arc::clone(&bridge));
    let app = Router::new()
        .merge(browser_router(Arc::clone(&browser_state)))
        .merge(system_router(Arc::clone(&system_state)))
        .layer(axum::middleware::from_fn_with_state(
            Arc::clone(&system_state),
            telemetry_middleware,
        ));

    // Local origin succeeds
    let resp = app
        .clone()
        .oneshot(local_get("/browser/status", port))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let json = body_json(resp).await;
    assert_eq!(json["ok"], true);
    assert_eq!(json["engine"], "rust");
    assert_eq!(json["version"], env!("CARGO_PKG_VERSION"));
    let token = json["token"].as_str().unwrap();
    assert_eq!(token.len(), 32);
    assert!(token.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()));
    assert_eq!(token, browser_state.token());

    // Telemetry records browser subsystem count
    assert_eq!(system_state.http.subsystems().browser, 1);

    // Cross-site request rejected
    let bad = app
        .oneshot(
            Request::builder()
                .uri("/browser/status")
                .header(header::HOST, format!("127.0.0.1:{port}"))
                .header("sec-fetch-site", "cross-site")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad.status(), StatusCode::FORBIDDEN);
}

#[test]
fn ssrf_validation_blocks_private_loopback_and_bad_schemes() {
    let blocked_urls = [
        "http://127.0.0.1/",
        "http://169.254.169.254/",
        "http://localhost/",
        "http://sub.localhost/",
        "http://device.local/",
        "http://metadata.internal/",
        "http://10.0.0.1/",
        "http://172.16.0.5/",
        "http://192.168.1.1/",
        "http://100.64.0.1/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://[fc00::1]/",
        "http://[fe80::1]/",
        "file:///etc/passwd",
        "ftp://example.com",
        "https://user:pass@example.com/",
        "javascript:alert(1)",
    ];

    for url in blocked_urls {
        assert!(
            validate_url_syntax(url, false).is_err(),
            "expected SSRF block for {url}"
        );
    }

    assert!(validate_url_syntax("https://example.com/path?q=1", false).is_ok());
    assert!(validate_url_syntax("http://93.184.216.34/", false).is_ok());
    assert!(validate_url_syntax("http://127.0.0.1:8080/page", true).is_ok());
    assert!(validate_url_syntax("http://169.254.169.254/", true).is_err());

    assert!(is_blocked_ip("127.0.0.1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("10.1.2.3".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("172.20.0.1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("192.168.0.10".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("169.254.169.254".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("100.100.100.200".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("0.0.0.0".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("224.0.0.1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("255.255.255.255".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("::1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("::".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("fc00::1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("fe80::1".parse::<IpAddr>().unwrap()));
    assert!(is_blocked_ip("::ffff:192.168.1.1".parse::<IpAddr>().unwrap()));
    assert!(!is_blocked_ip("93.184.216.34".parse::<IpAddr>().unwrap()));
    assert!(!is_blocked_ip("2606:2800:220:1:248:1893:25c8:1946".parse::<IpAddr>().unwrap()));
}

#[test]
fn rewrite_html_rewrites_urls_strips_security_meta_and_injects_bridge() {
    let base = Url::parse("https://example.com/dir/page.html").unwrap();
    let token = "deadbeef01234567deadbeef01234567";
    let html = r##"<!doctype html>
<html>
<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'">
  <meta HTTP-EQUIV='X-Frame-Options' content='DENY'>
  <meta http-equiv=content-security-policy-report-only content="default-src 'self'">
  <base href="https://evil.example/">
  <link rel="stylesheet" href="/css/main.css">
  <style>body { background: url(../img/bg.png); }</style>
</head>
<body>
  <a href="next.html?a=1&amp;b=2">Next</a>
  <a href="https://other.example/doc">External</a>
  <a href="#section">Hash</a>
  <a href="mailto:test@example.com">Mail</a>
  <a href="tel:+12345">Tel</a>
  <a href="javascript:void(0)">JS</a>
  <a href="/browser/proxy?t=xyz&amp;url=https%3A%2F%2Fkeep.example">Already</a>
  <img src="pic.png" srcset="small.jpg 1x, https://cdn.example/big.jpg 2x" poster="/vid.jpg">
  <img src="data:image/png;base64,AAAA">
  <form action="/search" method="GET"><input name="q"></form>
  <script>var s = "<a href='/not-a-tag'>keep</a>";</script>
</body>
</html>"##;

    let out = rewrite_html(html, &base, token);
    let lower = out.to_ascii_lowercase();

    assert!(!lower.contains("http-equiv=\"content-security-policy\""));
    assert!(!lower.contains("x-frame-options"));
    assert!(!lower.contains("content-security-policy-report-only"));
    assert!(!lower.contains("<base "));

    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fcss%2Fmain%2Ecss"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fdir%2Fnext%2Ehtml%3Fa%3D1%26b%3D2"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fother%2Eexample%2Fdoc"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fdir%2Fpic%2Epng"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fdir%2Fsmall%2Ejpg"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fcdn%2Eexample%2Fbig%2Ejpg"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fsearch"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&amp;url=https%3A%2F%2Fexample%2Ecom%2Fvid%2Ejpg"
    )));
    assert!(out.contains(&format!(
        "/browser/proxy?t={token}&url=https%3A%2F%2Fexample%2Ecom%2Fimg%2Fbg%2Epng"
    )));

    // Preserved schemes and already-proxied links
    assert!(out.contains("href=\"#section\""));
    assert!(out.contains("href=\"mailto:test@example.com\""));
    assert!(out.contains("href=\"tel:+12345\""));
    assert!(out.contains("href=\"javascript:void(0)\""));
    assert!(out.contains("src=\"data:image/png;base64,AAAA\""));
    assert!(out.contains("href=\"/browser/proxy?t=xyz&amp;url=https%3A%2F%2Fkeep.example\""));

    // Script body untouched
    assert!(out.contains("var s = \"<a href='/not-a-tag'>keep</a>\";"));

    // Bridge script injected
    assert!(out.contains("<script data-karrenta-bridge>"));
    assert!(out.contains("karrenta-browser-nav"));
    assert!(out.contains("karrenta-browser-meta"));
}

#[test]
fn rewrite_css_handles_url_and_import_and_preserves_data() {
    let base = Url::parse("https://example.com/assets/site.css").unwrap();
    let token = "cafebabe01234567cafebabe01234567";
    let css = r#"
@import "reset.css";
@import 'https://cdn.example/fonts.css';
/* url(should-not-change.png) */
.hero { background: url(../img/hero.webp); }
.icon { background-image: url("data:image/svg+xml;utf8,<svg/>"); }
.mask { mask: url(#clip); }
.blob { background: url(blob:https://example.com/123); }
"#;

    let out = rewrite_css(css, &base, token);
    assert!(out.contains(&format!(
        "@import \"/browser/proxy?t={token}&url=https%3A%2F%2Fexample%2Ecom%2Fassets%2Freset%2Ecss\";"
    )));
    assert!(out.contains(&format!(
        "@import '/browser/proxy?t={token}&url=https%3A%2F%2Fcdn%2Eexample%2Ffonts%2Ecss';"
    )));
    assert!(out.contains(&format!(
        "url(\"/browser/proxy?t={token}&url=https%3A%2F%2Fexample%2Ecom%2Fimg%2Fhero%2Ewebp\")"
    )));
    assert!(out.contains("/* url(should-not-change.png) */"));
    assert!(out.contains("url(\"data:image/svg+xml;utf8,<svg/>\")"));
    assert!(out.contains("url(#clip)"));
    assert!(out.contains("url(blob:https://example.com/123)"));
}

#[test]
fn parse_ddg_html_unwraps_uddg_and_decodes_entities() {
    let html = r##"
<div class="result">
  <h2 class="result__title">
    <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.rust-lang.org%2F&amp;rut=abc">Rust &amp; Friends &mdash; Official</a>
  </h2>
  <a class="result__snippet" href="#">Fast &amp; <b>reliable</b> systems language &laquo;Rust&raquo;.</a>
</div>
<div class="result">
  <h2 class="result__title">
    <a class="result__a" href="https://example.org/guide?x=1&amp;y=2">Example Guide</a>
  </h2>
  <div class="result__snippet">Simple &#39;hello&#39; snippet.</div>
</div>
"##;

    let results = parse_ddg_html(html);
    assert_eq!(results.len(), 2);

    assert_eq!(results[0].url, "https://www.rust-lang.org/");
    assert_eq!(results[0].domain, "rust-lang.org");
    assert_eq!(results[0].title, "Rust & Friends — Official");
    assert_eq!(results[0].snippet, "Fast & reliable systems language «Rust».");

    assert_eq!(results[1].url, "https://example.org/guide?x=1&y=2");
    assert_eq!(results[1].domain, "example.org");
    assert_eq!(results[1].title, "Example Guide");
    assert_eq!(results[1].snippet, "Simple 'hello' snippet.");
}

#[test]
fn extract_reader_strips_noise_and_extracts_blocks() {
    let url = Url::parse("https://www.news.example/article/42").unwrap();
    let html = r#"<!doctype html>
<html>
<head>
  <title>Статья &mdash; Тест</title>
  <meta name="description" content="Краткое описание &laquo;новости&raquo;">
  <style>.a { color: red; }</style>
  <script>console.log("ignore me");</script>
</head>
<body>
  <header><p>Site Header</p></header>
  <nav><a href="/">Home</a><p>Menu item</p></nav>
  <main>
    <h1>Заголовок статьи</h1>
    <p>Первый абзац с <strong>жирным</strong> текстом &amp; деталями.</p>
    <h2>Подзаголовок</h2>
    <ul><li>Пункт 1</li><li>Пункт 2</li></ul>
    <blockquote>Цитата дня</blockquote>
    <svg><text>SVG noise</text></svg>
    <noscript><p>Enable JS</p></noscript>
  </main>
  <footer><p>Copyright 2026</p></footer>
</body>
</html>"#;

    let article = extract_reader(html, &url);
    assert_eq!(article.site, "news.example");
    assert_eq!(article.title, "Статья — Тест");
    assert_eq!(article.description, "Краткое описание «новости»");

    let texts: Vec<(&str, &str)> = article
        .blocks
        .iter()
        .map(|b| (b.tag.as_str(), b.text.as_str()))
        .collect();
    assert_eq!(
        texts,
        vec![
            ("h1", "Заголовок статьи"),
            ("p", "Первый абзац с жирным текстом & деталями."),
            ("h2", "Подзаголовок"),
            ("li", "Пункт 1"),
            ("li", "Пункт 2"),
            ("blockquote", "Цитата дня"),
        ]
    );
}

#[tokio::test]
async fn proxy_and_reader_end_to_end_against_local_mock_server() {
    let mock_app = Router::new()
        .route(
            "/page",
            get(|| async {
                Response::builder()
                    .status(StatusCode::OK)
                    .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
                    .header("x-frame-options", "DENY")
                    .header("content-security-policy", "frame-ancestors 'none'")
                    .header("cross-origin-opener-policy", "same-origin")
                    .header("cross-origin-embedder-policy", "require-corp")
                    .header("cross-origin-resource-policy", "same-origin")
                    .body(Body::from(
                        r#"<!doctype html><html><head><title>Mock Page</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'">
<link rel="stylesheet" href="/style.css">
</head><body><header><p>NavNoise</p></header><h1>Hello Mock</h1><p>Readable body text.</p><a href="/next">Next</a></body></html>"#,
                    ))
                    .unwrap()
            }),
        )
        .route(
            "/style.css",
            get(|| async {
                Response::builder()
                    .status(StatusCode::OK)
                    .header(header::CONTENT_TYPE, "text/css")
                    .body(Body::from("body { background: url(/asset.bin); }"))
                    .unwrap()
            }),
        )
        .route(
            "/asset.bin",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "application/octet-stream")],
                    vec![1u8, 2, 3, 4, 5],
                )
                    .into_response()
            }),
        )
        .route(
            "/redir",
            get(|| async {
                Response::builder()
                    .status(StatusCode::FOUND)
                    .header(header::LOCATION, "/page")
                    .body(Body::empty())
                    .unwrap()
            }),
        );

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mock_addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, mock_app).await.unwrap();
    });

    let app_port = 43211;
    let bridge = make_bridge(app_port);
    let browser_state = BrowserState::new_for_tests(Arc::clone(&bridge));
    let token = browser_state.token().to_string();
    let app = browser_router(browser_state);

    // 1. Unauthorized request without token or local Host is rejected
    let unauth = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/browser/proxy?url=http://{mock_addr}/page"))
                .header(header::HOST, "evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(unauth.status(), StatusCode::FORBIDDEN);

    // 2. HTML proxy with token strips security headers, adds CORS/nosniff, rewrites HTML
    let page_url = format!("http://{mock_addr}/page");
    let encoded_page = percent_encoding::utf8_percent_encode(
        &page_url,
        percent_encoding::NON_ALPHANUMERIC,
    )
    .to_string();
    let resp = app
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/browser/proxy?t={token}&url={encoded_page}"))
                .header(header::HOST, "external-frame.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    assert!(resp.headers().get("x-frame-options").is_none());
    assert!(resp.headers().get("content-security-policy").is_none());
    assert!(resp.headers().get("cross-origin-opener-policy").is_none());
    assert!(resp.headers().get("cross-origin-embedder-policy").is_none());
    assert!(resp.headers().get("cross-origin-resource-policy").is_none());
    assert_eq!(
        resp.headers()
            .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
            .and_then(|v| v.to_str().ok()),
        Some("*")
    );
    assert_eq!(
        resp.headers()
            .get(header::X_CONTENT_TYPE_OPTIONS)
            .and_then(|v| v.to_str().ok()),
        Some("nosniff")
    );
    let html = body_text(resp).await;
    assert!(html.contains("<script data-karrenta-bridge>"));
    assert!(html.contains("karrenta-browser-nav"));
    assert!(html.contains("/browser/proxy?t="));
    assert!(!html.to_ascii_lowercase().contains("http-equiv=\"content-security-policy\""));

    // 3. Redirect following works
    let redir_url = format!("http://{mock_addr}/redir");
    let encoded_redir = percent_encoding::utf8_percent_encode(
        &redir_url,
        percent_encoding::NON_ALPHANUMERIC,
    )
    .to_string();
    let redir_resp = app
        .clone()
        .oneshot(local_get(
            &format!("/browser/proxy?url={encoded_redir}"),
            app_port,
        ))
        .await
        .unwrap();
    assert_eq!(redir_resp.status(), StatusCode::OK);
    assert!(body_text(redir_resp).await.contains("Hello Mock"));

    // 4. CSS proxy rewrites url(...)
    let css_url = format!("http://{mock_addr}/style.css");
    let encoded_css = percent_encoding::utf8_percent_encode(
        &css_url,
        percent_encoding::NON_ALPHANUMERIC,
    )
    .to_string();
    let css_resp = app
        .clone()
        .oneshot(local_get(
            &format!("/browser/proxy?url={encoded_css}&t={token}"),
            app_port,
        ))
        .await
        .unwrap();
    assert_eq!(css_resp.status(), StatusCode::OK);
    let css = body_text(css_resp).await;
    assert!(css.contains(&format!("/browser/proxy?t={token}&url=")));
    assert!(css.contains("asset%2Ebin"));

    // 5. Binary asset proxy returns raw bytes unchanged
    let asset_url = format!("http://{mock_addr}/asset.bin");
    let encoded_asset = percent_encoding::utf8_percent_encode(
        &asset_url,
        percent_encoding::NON_ALPHANUMERIC,
    )
    .to_string();
    let asset_resp = app
        .clone()
        .oneshot(local_get(
            &format!("/browser/proxy?url={encoded_asset}&t={token}"),
            app_port,
        ))
        .await
        .unwrap();
    assert_eq!(asset_resp.status(), StatusCode::OK);
    assert_eq!(body_bytes(asset_resp).await.as_ref(), &[1u8, 2, 3, 4, 5]);

    // 6. Reader endpoint extracts structured article
    let reader_resp = app
        .oneshot(local_get(
            &format!("/browser/reader?url={encoded_page}"),
            app_port,
        ))
        .await
        .unwrap();
    assert_eq!(reader_resp.status(), StatusCode::OK);
    let reader_json = body_json(reader_resp).await;
    assert_eq!(reader_json["ok"], true);
    assert_eq!(reader_json["title"], "Mock Page");
    let blocks = reader_json["blocks"].as_array().unwrap();
    assert_eq!(blocks.len(), 2);
    assert_eq!(blocks[0]["tag"], "h1");
    assert_eq!(blocks[0]["text"], "Hello Mock");
    assert_eq!(blocks[1]["tag"], "p");
    assert_eq!(blocks[1]["text"], "Readable body text.");

    // 7. Production BrowserState (allow_loopback = false) blocks mock loopback URL
    let prod_app = browser_router(BrowserState::new(Arc::clone(&bridge)));
    let blocked_resp = prod_app
        .oneshot(local_get(
            &format!("/browser/proxy?url={encoded_page}"),
            app_port,
        ))
        .await
        .unwrap();
    assert_eq!(blocked_resp.status(), StatusCode::BAD_REQUEST);
    let blocked_html = body_text(blocked_resp).await;
    assert!(blocked_html.contains("Адрес заблокирован"));
}
