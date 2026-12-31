use eframe::egui;
use karrenta_os::agent::{ask_agent, AgentSource};
use karrenta_os::calc::{evaluate, AngleMode};
use karrenta_os::desktop::{AppId, KarrentaApp};
use karrenta_os::windows::Layout;

fn temp_profile(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kos-82-fix-{name}-{}-{}",
        std::process::id(),
        rand::random::<u64>()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn closing_or_snapping_windows_from_inside_render_does_not_panic() {
    let dir = temp_profile("pane-mut");
    std::env::set_var("KOS_PROFILE", &dir);
    let ctx = egui::Context::default();
    let mut app = KarrentaApp::inspection(&ctx);
    app.open_app(AppId::Notes);
    app.open_app(AppId::Terminal);

    let input = egui::RawInput {
        screen_rect: Some(egui::Rect::from_min_size(
            egui::Pos2::ZERO,
            egui::vec2(1280.0, 800.0),
        )),
        ..Default::default()
    };
    let _ = ctx.run(input.clone(), |ctx| app.frame_ui(ctx));
    assert_eq!(app.panes.len(), 2);

    let term_id = app
        .panes
        .iter()
        .find(|p| p.kind == AppId::Terminal)
        .unwrap()
        .id;
    let notes_id = app
        .panes
        .iter()
        .find(|p| p.kind == AppId::Notes)
        .unwrap()
        .id;

    // Simulate closing earlier pane and self-pane during a live render pass.
    app.run_terminal_command(&format!("snap {term_id} left"));
    assert_eq!(
        app.panes.iter().find(|p| p.id == term_id).unwrap().mode,
        Layout::Left
    );
    app.run_terminal_command(&format!("close {notes_id}"));
    let _ = ctx.run(input.clone(), |ctx| app.frame_ui(ctx));
    assert_eq!(app.panes.len(), 1);

    app.run_terminal_command("close all");
    let _ = ctx.run(input, |ctx| app.frame_ui(ctx));
    assert!(app.panes.is_empty());

    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn agent_unicode_prompts_and_advertised_commands_work() {
    let dir = temp_profile("agent-utf8");
    std::env::set_var("KOS_PROFILE", &dir);
    let ctx = egui::Context::default();
    let mut app = KarrentaApp::inspection(&ctx);

    // Characters whose to_lowercase() changes UTF-8 byte length (İ -> i\u{307}, ẞ -> ss).
    let r1 = ask_agent(&mut app, AgentSource::Desktop, "Новая заметка İstanbul ẞ");
    assert!(r1.contains("İstanbul ẞ"));
    let r2 = ask_agent(&mut app, AgentSource::Desktop, "Задача проверить İstanbul");
    assert!(r2.contains("проверить İstanbul"));

    // Advertised commands from /help
    let r3 = ask_agent(&mut app, AgentSource::Desktop, "таймер 15");
    assert!(r3.contains("15"));
    let r4 = ask_agent(&mut app, AgentSource::Desktop, "обои lipstick");
    assert!(r4.contains("lipstick"));
    assert_eq!(app.data.settings.wallpaper, "lipstick");
    let r5 = ask_agent(&mut app, AgentSource::Desktop, "установи json-fmt");
    assert!(r5.contains("json-fmt"));
    assert!(app.data.kpm.is_installed("json-fmt"));

    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn terminal_cp_preserves_asset_key() {
    let dir = temp_profile("cp-asset");
    std::env::set_var("KOS_PROFILE", &dir);
    let ctx = egui::Context::default();
    let mut app = KarrentaApp::inspection(&ctx);

    app.run_terminal_command("cd pictures");
    app.run_terminal_command("cp Лягушка-мастер.svg frog-copy.svg");
    let copy = app
        .data
        .files
        .iter()
        .find(|f| f.name == "frog-copy.svg")
        .expect("copied image exists");
    assert_eq!(copy.asset_key.as_deref(), Some("frog"));
    assert!(!copy.bytes().unwrap().is_empty());

    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn calculator_precedence_and_large_numbers() {
    assert_eq!(evaluate("-2^2", AngleMode::Deg, 0.0).unwrap(), "-4");
    assert_eq!(evaluate("(-2)^2", AngleMode::Deg, 0.0).unwrap(), "4");
    assert_eq!(evaluate("2^-3", AngleMode::Deg, 0.0).unwrap(), "0.125");
    assert_eq!(evaluate("2^3^2", AngleMode::Deg, 0.0).unwrap(), "512");
    let big = evaluate("170!", AngleMode::Deg, 0.0).unwrap();
    assert!(big.contains('e'), "expected scientific notation, got {big}");
    assert!(big.len() < 24);
}
