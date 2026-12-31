use eframe::egui::*;
use karrenta_os::{
    agent::{ask_agent, AgentSource},
    code::{analyze_code, detect_language},
    desktop::{AppId, KarrentaApp},
    kpm::run_kpm_cli,
    soul::{CODENAME, VERSION},
};

fn temp_profile(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kos81-{tag}-{}-{}",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn version_and_codename_are_81_never_say_karrenta() {
    assert_eq!(VERSION, "8.1.0");
    assert_eq!(CODENAME, "Never Say Karrenta");
    assert!(karrenta_os::calc::evaluate("10 % 0", karrenta_os::calc::AngleMode::Deg, 0.0).is_err());
}

#[test]
fn kpm_package_manager_and_dependencies() {
    std::env::set_var("KOS_PROFILE", temp_profile("kpm"));
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);

    let list_out = run_kpm_cli(&mut app, &["list"]);
    assert!(list_out.contains("kos-code"));
    assert!(list_out.contains("kos-packages"));
    assert!(list_out.contains("agent-coder-skill"));

    // Installing agent-coder-skill should auto-install rust-templates dependency
    let inst = run_kpm_cli(&mut app, &["install", "agent-coder-skill"]);
    assert!(inst.contains("rust-templates"));
    assert!(inst.contains("agent-coder-skill"));
    assert!(app.data.kpm.is_installed("rust-templates"));
    assert!(app.data.kpm.is_installed("agent-coder-skill"));

    // Cannot remove rust-templates while agent-coder-skill depends on it
    let blocked = run_kpm_cli(&mut app, &["remove", "rust-templates"]);
    assert!(blocked.contains("Нельзя удалить"));

    // Remove dependent first, then dependency
    assert!(run_kpm_cli(&mut app, &["remove", "agent-coder-skill"]).contains("Удалён"));
    assert!(run_kpm_cli(&mut app, &["remove", "rust-templates"]).contains("Удалён"));

    // Custom package creation
    let created = run_kpm_cli(&mut app, &["create", "my-tool", "Мой тестовый пакет"]);
    assert!(created.contains("my-tool"));
    assert!(app.data.kpm.is_installed("my-tool"));

    let doctor = run_kpm_cli(&mut app, &["doctor"]);
    assert!(doctor.contains("8.1.0"));
}

#[test]
fn extended_krsh_and_tty_only_mode() {
    std::env::set_var("KOS_PROFILE", temp_profile("tty"));
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);

    app.run_terminal_command("write hello.txt Привет 8.1");
    app.run_terminal_command("cat hello.txt");
    assert!(app.view.term_lines.iter().any(|l| l.contains("Привет 8.1")));

    app.run_terminal_command("theme light");
    assert!(!app.data.settings.dark);
    app.run_terminal_command("accent 1");
    assert_eq!(app.data.settings.accent_idx, 1);

    // Disable GUI completely -> TTY-only mode
    app.run_terminal_command("gui off");
    assert!(app.data.settings.terminal_only);

    // Render pure TTY frame without crashing
    let _ = ctx.run(
        RawInput {
            screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1024., 640.))),
            ..Default::default()
        },
        |ctx| app.frame_ui(ctx),
    );
    assert!(app.data.settings.terminal_only);

    // Re-enable GUI via command
    app.run_terminal_command("gui on");
    assert!(!app.data.settings.terminal_only);
}

#[test]
fn synced_agent_across_desktop_notes_settings_code_and_terminal() {
    std::env::set_var("KOS_PROFILE", temp_profile("agent"));
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);

    let initial_len = app.data.agent.messages.len();

    ask_agent(&mut app, AgentSource::Desktop, "/status");
    ask_agent(&mut app, AgentSource::Notes, "добавь чеклист");
    ask_agent(&mut app, AgentSource::Settings, "включи светлую тему");
    ask_agent(&mut app, AgentSource::Code, "сгенерируй шаблон rust");
    app.run_terminal_command("agent kpm doctor");

    // All 5 sources wrote to the single synchronized conversation
    assert_eq!(app.data.agent.messages.len(), initial_len + 10);
    assert!(!app.data.settings.dark);
    assert!(app.data.agent.last_snippet.is_some());
    assert!(app
        .data
        .agent
        .messages
        .iter()
        .any(|m| m.source == AgentSource::Terminal));
    assert!(app
        .data
        .agent
        .messages
        .iter()
        .any(|m| m.source == AgentSource::Code));
    assert!(app
        .data
        .agent
        .messages
        .iter()
        .any(|m| m.source == AgentSource::Notes));
    assert!(app
        .data
        .agent
        .messages
        .iter()
        .any(|m| m.source == AgentSource::Settings));

    // Verify Code analyzer
    assert_eq!(detect_language("main.rs"), "Rust");
    let report = analyze_code("main.rs", "fn main() {\n    println!(\"ok\");\n}\n");
    assert!(report.iter().any(|l| l.contains("Баланс скобок корректен")));

    // Verify rendering new apps Code and Packages
    app.open_app(AppId::Code);
    app.open_app(AppId::Packages);
    let _ = ctx.run(
        RawInput {
            screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1280., 800.))),
            ..Default::default()
        },
        |ctx| app.frame_ui(ctx),
    );
    assert_eq!(app.panes.len(), 2);
}
