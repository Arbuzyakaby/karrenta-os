use karrenta_os::calc::{convert_unit, evaluate, format_programmer, AngleMode};
use karrenta_os::games::{Dir, Game2048, SnakeGame};
use karrenta_os::i18n::{tr, LANGUAGES};
use karrenta_os::knfs::{FileKind, WorkspaceData};
use karrenta_os::notes::{analyze_note, toggle_checkbox_line};
use karrenta_os::soul::SoulEngine;
use karrenta_os::theme::{rasterize_svg, BANNER_SVG, FROG_SVG};
use std::path::Path;

#[test]
fn zero_web_files_and_zero_web_deps_in_repo() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let cargo_toml = std::fs::read_to_string(root.join("Cargo.toml")).unwrap();
    for forbidden in ["wry", "webview", "axum", "WebView2", "actix", "rocket"] {
        assert!(
            !cargo_toml.to_lowercase().contains(&forbidden.to_lowercase()),
            "Cargo.toml must not contain web dependency: {forbidden}"
        );
    }

    let forbidden_exts = ["js", "mjs", "cjs", "html", "htm", "css"];
    fn scan(dir: &Path, forbidden_exts: &[&str], hits: &mut Vec<String>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for entry in rd.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if matches!(name.as_str(), ".git" | "target" | "Karrenta Shared" | "Karrenta Studio" | ".openai") {
                continue;
            }
            if p.is_dir() {
                scan(&p, forbidden_exts, hits);
            } else {
                if matches!(name.as_str(), "package.json" | "vercel.json" | "WebView2Loader.dll") {
                    hits.push(p.display().to_string());
                }
                if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
                    if forbidden_exts.contains(&ext.to_ascii_lowercase().as_str()) {
                        hits.push(p.display().to_string());
                    }
                }
            }
        }
    }
    let mut hits = Vec::new();
    scan(root, &forbidden_exts, &mut hits);
    assert!(hits.is_empty(), "Found forbidden web files in pure Rust repo: {hits:?}");
}

#[test]
fn soul_engine_and_frog_work() {
    let mut soul = SoulEngine::default();
    assert!(SoulEngine::total_phrases() >= 40);
    let (q, rank, pets) = soul.pet_frog();
    assert_eq!(pets, 1);
    assert!(!q.is_empty() && !rank.is_empty());
    let (cnt, msg) = soul.send_love();
    assert_eq!(cnt, 80);
    assert!(!msg.is_empty());
    assert!(SoulEngine::calc_egg("7.9").is_some());
    assert!(SoulEngine::calc_egg("404").is_some());
}

#[test]
fn calc_notes_knfs_games_and_svgs_work() {
    assert_eq!(evaluate("2 + 2 * 3", AngleMode::Deg, 0.0).unwrap(), "8");
    assert_eq!(evaluate("sin(90)", AngleMode::Deg, 0.0).unwrap(), "1");
    assert_eq!(format_programmer(255).0, "FF");
    assert!((convert_unit(100.0, 2, 0, 1) - 212.0).abs() < 1e-6);

    let m = analyze_note("- [x] Rust\n- [ ] Tea\nHello world");
    assert_eq!(m.checks_done, 1);
    assert_eq!(m.checks_total, 2);
    let toggled = toggle_checkbox_line("- [ ] Tea", 0);
    assert_eq!(toggled, "- [x] Tea");

    let mut ws = WorkspaceData::default();
    let id = ws.create_entry("docs", "test.txt", FileKind::Text, "hi");
    ws.soft_delete(&id);
    assert_eq!(ws.list_trash().len(), 1);
    ws.restore(&id);
    assert_eq!(ws.list_trash().len(), 0);

    let mut snake = SnakeGame::new();
    snake.step();
    assert!(!snake.over);
    let mut g = Game2048::new();
    g.move_dir(Dir::Left);

    assert_eq!(LANGUAGES.len(), 11);
    assert_eq!(tr("en", "frog"), "Frog Master");
    assert!(rasterize_svg(FROG_SVG, 64, 64).is_some());
    assert!(rasterize_svg(BANNER_SVG, 200, 105).is_some());
}
