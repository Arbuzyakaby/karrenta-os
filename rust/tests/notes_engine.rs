use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
};
use karrenta_server::{agent::AgentState, bridge::BridgeState, build_app_with_root};
use serde_json::{json, Value};
use tempfile::TempDir;
use tower::ServiceExt;

fn test_app() -> (TempDir, axum::Router) {
    let tmp = TempDir::new().unwrap();
    let web_dir = tmp.path().join("web");
    let shared_dir = tmp.path().join("Karrenta Shared");
    std::fs::create_dir_all(&web_dir).unwrap();
    std::fs::create_dir_all(&shared_dir).unwrap();
    let bridge = BridgeState::new(shared_dir, 4173, "7.7.0".to_string());
    let agent = AgentState::new(4173, None);
    let app = build_app_with_root(web_dir, tmp.path().to_path_buf(), bridge, agent);
    (tmp, app)
}

async fn json_body(resp: axum::response::Response) -> Value {
    let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

fn authed_get(uri: &str) -> Request<Body> {
    Request::builder()
        .method("GET")
        .uri(uri)
        .header("host", "127.0.0.1:4173")
        .header("origin", "http://127.0.0.1:4173")
        .body(Body::empty())
        .unwrap()
}

fn authed_post(uri: &str, payload: Value) -> Request<Body> {
    Request::builder()
        .method("POST")
        .uri(uri)
        .header("host", "127.0.0.1:4173")
        .header("origin", "http://127.0.0.1:4173")
        .header("content-type", "application/json")
        .body(Body::from(payload.to_string()))
        .unwrap()
}

#[tokio::test]
async fn notes_status_templates_and_origin_security() {
    let (_tmp, app) = test_app();

    // Foreign origin must be blocked by security_middleware
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/system/notes/status")
                .header("host", "127.0.0.1:4173")
                .header("origin", "https://evil.example")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::FORBIDDEN);

    // GET /system/notes/status
    let res = app
        .clone()
        .oneshot(authed_get("/system/notes/status"))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["ok"], true);
    assert_eq!(body["engine"], "rust-notes-3.0");
    assert_eq!(body["version"], "3.0.0");
    let templates = body["templates"].as_array().unwrap();
    assert_eq!(templates.len(), 5);
    let ids: Vec<&str> = templates
        .iter()
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, vec!["blank", "dayplan", "meeting", "project", "checklist"]);

    // GET and POST /system/notes/templates
    for method in ["GET", "POST"] {
        let req = Request::builder()
            .method(method)
            .uri("/system/notes/templates")
            .header("host", "127.0.0.1:4173")
            .header("origin", "http://127.0.0.1:4173")
            .body(Body::empty())
            .unwrap();
        let res = app.clone().oneshot(req).await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let tpl_body = json_body(res).await;
        assert_eq!(tpl_body["ok"], true);
        assert_eq!(tpl_body["templates"].as_array().unwrap().len(), 5);
    }
}

#[tokio::test]
async fn notes_analyze_metrics_tags_outline_and_checks() {
    let (_tmp, app) = test_app();

    let note_body = [
        "# Заголовок проекта",
        "",
        "## План",
        "- [ ] Первый пункт #Работа",
        "- [x] Второй пункт `#not_a_tag` #работа #Rust-3",
        "☐ Третий пункт",
        "☑ Четвёртый пункт",
        "```md",
        "# Не заголовок",
        "- [ ] Не задача #ignore",
        "```",
        "### Итоги",
        "Текст с #тег_1.",
    ]
    .join("\n");

    let res = app
        .oneshot(authed_post(
            "/system/notes/analyze",
            json!({ "title": "Проект", "body": note_body }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["ok"], true);
    assert!(body["words"].as_u64().unwrap() > 15);
    assert_eq!(body["chars"], note_body.chars().count());
    assert_eq!(body["lines"], 13);
    assert_eq!(body["readingMinutes"], 1);
    assert_eq!(body["checkTotal"], 4);
    assert_eq!(body["checkDone"], 2);
    assert_eq!(body["tags"], json!(["работа", "rust-3", "тег_1"]));
    assert_eq!(
        body["outline"],
        json!([
            { "level": 1, "text": "Заголовок проекта", "line": 0 },
            { "level": 2, "text": "План", "line": 2 },
            { "level": 3, "text": "Итоги", "line": 11 }
        ])
    );
}

#[tokio::test]
async fn notes_render_markdown_interactive_and_xss_protection() {
    let (_tmp, app) = test_app();

    let md = [
        "# Заголовок **жирный** и *курсив*",
        "## Секция ~~старое~~ и `inline <script>`",
        "### Подраздел",
        "",
        "- [ ] Сделать задачу #важно",
        "- [x] Готовая задача",
        "",
        "- Элемент списка",
        "1. Первый шаг",
        "",
        "> Цитата дня",
        "---",
        "[Безопасная](https://karrenta.example/docs?a=1&b=2)",
        "[Опасная](javascript:alert(1))",
        "[Data](data:text/html,<script>alert(1)</script>)",
        "<script>alert('xss')</script><img src=x onerror=alert(1)>",
        "",
        "```rust",
        "fn main() { println!(\"<ok>\"); }",
        "```",
    ]
    .join("\n");

    let res = app
        .oneshot(authed_post(
            "/system/notes/render",
            json!({ "title": "Тест", "body": md }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["ok"], true);
    assert_eq!(body["checkTotal"], 2);
    assert_eq!(body["checkDone"], 1);
    assert_eq!(body["tags"], json!(["важно"]));

    let html = body["html"].as_str().unwrap();
    // Headings & inline formatting
    assert!(html.contains("<h1 data-note-line=\"0\">Заголовок <strong>жирный</strong> и <em>курсив</em></h1>"));
    assert!(html.contains("<del>старое</del>"));
    assert!(html.contains("<code>inline &lt;script&gt;</code>"));
    assert!(html.contains("<h3 data-note-line=\"2\">Подраздел</h3>"));

    // Interactive checkboxes & clickable tags
    assert!(html.contains("data-action=\"note-check-line\" data-line=\"4\""));
    assert!(html.contains("data-action=\"note-check-line\" data-line=\"5\""));
    assert!(html.contains("data-action=\"note-tag\" data-tag=\"важно\""));

    // Lists, blockquote, hr, code block
    assert!(html.contains("<ul class=\"note-md-list\">"));
    assert!(html.contains("<ol class=\"note-md-list\">"));
    assert!(html.contains("<blockquote data-note-line=\"10\">Цитата дня</blockquote>"));
    assert!(html.contains("<hr data-note-line=\"11\">"));
    assert!(html.contains("<span class=\"note-md-lang\">rust</span>"));
    assert!(html.contains("println!(&quot;&lt;ok&gt;&quot;);"));

    // Safe link allowed
    assert!(html.contains("<a href=\"https://karrenta.example/docs?a=1&amp;b=2\" target=\"_blank\" rel=\"noopener noreferrer\">Безопасная</a>"));

    // XSS strictly blocked
    assert!(!html.contains("<script>"));
    assert!(!html.contains("<img "));
    assert!(!html.contains("href=\"javascript:"));
    assert!(!html.contains("href=\"data:"));
    assert!(html.contains("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"));
}

#[tokio::test]
async fn notes_toggle_check_toggles_both_directions() {
    let (_tmp, app) = test_app();

    let initial = "# Задачи\n- [ ] Первая\n- [x] Вторая\n☐ Третья";

    // Toggle line 1: [ ] -> [x]
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/toggle-check",
            json!({ "body": initial, "line": 1 }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let b1 = json_body(res).await;
    assert_eq!(b1["ok"], true);
    let toggled = b1["body"].as_str().unwrap().to_string();
    assert_eq!(toggled, "# Задачи\n- [x] Первая\n- [x] Вторая\n☐ Третья");

    // Toggle line 1 back: [x] -> [ ]
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/toggle-check",
            json!({ "body": toggled, "line": 1 }),
        ))
        .await
        .unwrap();
    let b2 = json_body(res).await;
    assert_eq!(b2["body"], initial);

    // Toggle Unicode checkbox on line 3: ☐ -> ☑
    let res = app
        .oneshot(authed_post(
            "/system/notes/toggle-check",
            json!({ "body": initial, "line": 3 }),
        ))
        .await
        .unwrap();
    let b3 = json_body(res).await;
    assert_eq!(b3["body"], "# Задачи\n- [ ] Первая\n- [x] Вторая\n☑ Третья");
}

#[tokio::test]
async fn notes_find_case_insensitive_and_sensitive() {
    let (_tmp, app) = test_app();
    let text = "Привет мир\nмирный МИР";

    // Case-insensitive
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/find",
            json!({ "body": text, "query": "мир", "caseSensitive": false }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let body = json_body(res).await;
    assert_eq!(body["ok"], true);
    assert_eq!(
        body["matches"],
        json!([
            { "start": 7, "end": 10, "line": 0 },
            { "start": 11, "end": 14, "line": 1 },
            { "start": 18, "end": 21, "line": 1 }
        ])
    );

    // Case-sensitive
    let res = app
        .oneshot(authed_post(
            "/system/notes/find",
            json!({ "body": text, "query": "МИР", "caseSensitive": true }),
        ))
        .await
        .unwrap();
    let body = json_body(res).await;
    assert_eq!(
        body["matches"],
        json!([
            { "start": 18, "end": 21, "line": 1 }
        ])
    );
}

#[tokio::test]
async fn notes_export_md_txt_html_and_invalid_format() {
    let (_tmp, app) = test_app();

    // Markdown export
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/export",
            json!({ "title": "Отчёт: Q4", "body": "Итоги **года**", "format": "md" }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let md = json_body(res).await;
    assert_eq!(md["ok"], true);
    assert_eq!(md["filename"], "Отчёт_ Q4.md");
    assert_eq!(md["mime"], "text/markdown; charset=utf-8");
    assert_eq!(md["content"], "# Отчёт: Q4\n\nИтоги **года**");

    // Plain text export
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/export",
            json!({ "title": "План", "body": "Строка 1", "format": "txt" }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let txt = json_body(res).await;
    assert_eq!(txt["ok"], true);
    assert_eq!(txt["filename"], "План.txt");
    assert_eq!(txt["mime"], "text/plain; charset=utf-8");
    assert_eq!(txt["content"], "План\n\nСтрока 1");

    // HTML export (Brandbook + XSS-escaped title)
    let res = app
        .clone()
        .oneshot(authed_post(
            "/system/notes/export",
            json!({
                "title": "Заметка <script>",
                "body": "## Раздел\n- [ ] Задача #тег",
                "format": "html"
            }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let html = json_body(res).await;
    assert_eq!(html["ok"], true);
    assert_eq!(html["mime"], "text/html; charset=utf-8");
    let content = html["content"].as_str().unwrap();
    assert!(content.starts_with("<!doctype html>"));
    assert!(content.contains("<title>Заметка &lt;script&gt;</title>"));
    assert!(content.contains("#fafafa"));
    assert!(content.contains("#ef4444"));
    assert!(content.contains("data-action=\"note-check-line\" data-line=\"1\""));
    assert!(!content.contains("<script>"));

    // Invalid format returns 400
    let res = app
        .oneshot(authed_post(
            "/system/notes/export",
            json!({ "title": "Тест", "body": "abc", "format": "pdf" }),
        ))
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::BAD_REQUEST);
    let err = json_body(res).await;
    assert_eq!(err["ok"], false);
}
