//! Exercises the actual stdio process and the Settings controls without a live user profile.
use eframe::egui::*;
use karrenta_os::desktop::{AppId, KarrentaApp};
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
    time::{Duration, Instant},
};

fn frame(app: &mut KarrentaApp, ctx: &Context, events: Vec<Event>) {
    let raw = RawInput {
        screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1280., 800.))),
        events,
        ..Default::default()
    };
    let _ = ctx.run(raw, |ctx| app.frame_ui(ctx));
}
fn click(app: &mut KarrentaApp, ctx: &Context, x: f32, y: f32) {
    let pos = pos2(x, y);
    for pressed in [true, false] {
        frame(
            app,
            ctx,
            vec![
                Event::PointerMoved(pos),
                Event::PointerButton {
                    pos,
                    button: PointerButton::Primary,
                    pressed,
                    modifiers: Modifiers::NONE,
                },
            ],
        );
    }
    frame(app, ctx, vec![]);
}
fn check(app: &mut KarrentaApp, ctx: &Context, mode: &'static str) {
    let client = std::thread::spawn(move || {
        let exe = std::env::var("KOS_MCP_TEST_EXE")
            .unwrap_or_else(|_| env!("CARGO_BIN_EXE_KarrentaOS").into());
        if let Ok(python) = std::env::var("KOS_MCP_TEST_PYTHON") {
            assert!(Command::new(python)
                .args(["-X", "utf8", "tests/mcp_client.py", &exe, mode])
                .status()
                .unwrap()
                .success());
            return;
        }
        let mut child = Command::new(exe)
            .arg("--mcp")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut input = child.stdin.take().unwrap();
        let mut output = BufReader::new(child.stdout.take().unwrap()).lines();
        let mut send = |req: Value| {
            writeln!(input, "{req}").unwrap();
            if req.get("id").is_none() {
                return Value::Null;
            }
            let response: Value = serde_json::from_str(&output.next().unwrap().unwrap()).unwrap();
            assert_eq!(response["id"], req["id"]);
            assert!(response.get("error").is_none(), "{response}");
            response["result"].clone()
        };
        send(
            json!({"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"KOS QA","version":"1"}}}),
        );
        send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}));
        let list = send(json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}));
        assert_eq!(list["tools"].as_array().unwrap().len(), 18);
        let mut call = |name: &str, args: Value| {
            send(
                json!({"jsonrpc":"2.0","method":"tools/call","id":name,"params":{"name":name,"arguments":args}}),
            )
        };
        let status = call("status", json!({}));
        assert_eq!(status["isError"], mode == "off", "{mode}: {status}");
        if mode != "off" {
            let info: Value =
                serde_json::from_str(status["content"][0]["text"].as_str().unwrap()).unwrap();
            assert_eq!(info["write"], mode == "write", "{mode}");
            let result = call(
                "new_file",
                json!({"parent":"home","name":"qa.txt","text":"Привет"}),
            );
            assert_eq!(result["isError"], mode != "write", "{result}");
        }
        drop(input);
        assert!(child.wait().unwrap().success());
    });
    let started = Instant::now();
    while !client.is_finished() {
        assert!(
            started.elapsed() < Duration::from_secs(60),
            "MCP timed out during {mode}"
        );
        frame(app, ctx, vec![]);
        std::thread::sleep(Duration::from_millis(12));
    }
    client.join().unwrap();
}

#[test]
fn settings_control_live_access() {
    let root = std::env::temp_dir().join(format!("kos-mcp-gui-{}", rand::random::<u64>()));
    std::env::set_var("KOS_PROFILE", &root);
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);
    app.data.settings.install_mode = "full".into();
    app.open_app(AppId::Settings);
    for _ in 0..5 {
        frame(&mut app, &ctx, vec![]);
    }
    click(&mut app, &ctx, 360., 412.);
    assert_eq!(app.panes[0].view.preferences, 4);
    click(&mut app, &ctx, 665., 227.);
    assert!(root.join("mcp-session.json").exists());
    check(&mut app, &ctx, "read");
    click(&mut app, &ctx, 525., 263.);
    check(&mut app, &ctx, "write");
    assert!(app.data.files.iter().any(|f| f.name == "qa.txt"));
    click(&mut app, &ctx, 665., 227.);
    assert!(!root.join("mcp-session.json").exists());
    check(&mut app, &ctx, "off");
    drop(app);
    std::fs::remove_dir_all(root).unwrap();
}
