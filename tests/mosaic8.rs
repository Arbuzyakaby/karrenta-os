use eframe::egui::*;
use karrenta_os::{
    desktop::{AppId, KarrentaApp, View, ALL_APPS},
    knfs::{FileKind, WorkspaceData},
    luch::{parse, Action},
    windows::{Layout, Pane},
};
use std::fs;

fn scratch(tag: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "kos-test-{tag}-{}-{}",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap()
    ));
    fs::create_dir_all(&dir).unwrap();
    dir
}
#[test]
fn legacy_profile_roundtrip_and_recovery() {
    let dir = scratch("upgrade");
    let old = dir.join("workspace-7.9.json");
    let path = dir.join("workspace-8.0.json");
    let mut data = WorkspaceData::default();
    data.settings.name = "Минск".into();
    data.settings.wallpaper = "rust".into();
    data.files.last_mut().unwrap().id = "banner-79".into();
    let id = data.create_entry("docs", "Идея.md", FileKind::Text, "первая редакция");
    let mut json = serde_json::to_value(&data).unwrap();
    json.as_object_mut().unwrap().remove("journal");
    for f in json["files"].as_array_mut().unwrap() {
        for k in ["history", "tag"] {
            f.as_object_mut().unwrap().remove(k);
        }
    }
    for k in ["lamps", "no_restore", "still"] {
        json["settings"].as_object_mut().unwrap().remove(k);
    }
    let raw = serde_json::to_vec(&json).unwrap();
    fs::write(&old, &raw).unwrap();
    let mut ws = WorkspaceData::migrate(&path).unwrap();
    assert_eq!(ws.settings.name, "Минск");
    assert_eq!(ws.settings.wallpaper, "street");
    assert!(ws.live("banner-79") && ws.live("banner-80") && ws.live("frog-80"));
    assert_eq!(
        ws.entry("frog-art").unwrap().bytes().unwrap(),
        include_bytes!("../assets/frog-7.9.svg")
    );
    let f = ws.files.iter_mut().find(|f| f.id == id).unwrap();
    f.edit("вторая".into(), true);
    f.tag = Some(3);
    ws.write_to(&path).unwrap();
    let backup = dir.join("backup.json");
    ws.write_to(&backup).unwrap();
    ws.soft_delete("docs");
    ws.empty_trash();
    ws.write_to(&path).unwrap();
    assert!(!WorkspaceData::load_from(&path).unwrap().live(&id));
    let restored = WorkspaceData::load_from(&backup).unwrap();
    assert_eq!(
        restored.entry(&id).unwrap().history[0].text,
        "первая редакция"
    );
    assert_eq!(restored.entry(&id).unwrap().tag, Some(3));
    restored.write_to(&path).unwrap();
    assert_eq!(
        WorkspaceData::migrate(&path)
            .unwrap()
            .entry(&id)
            .unwrap()
            .content,
        "вторая"
    );
    assert_eq!(fs::read(&old).unwrap(), raw);
    fs::write(&path, "{").unwrap();
    assert!(WorkspaceData::migrate(&path).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), "{");
}
#[test]
fn tree_operations_preserve_descendants() {
    let mut ws = WorkspaceData::default();
    let dir = ws.create_entry("docs", "Зима", FileKind::Folder, "");
    let file = ws.create_entry(&dir, "код", FileKind::Text, "1");
    assert!(ws.relocate("docs", &dir, "docs").is_err());
    assert!(ws.relocate("docs", &file, "docs").is_err());
    assert!(ws.check("home", "документы", "").is_err());
    assert!(ws.check("home", "../", "").is_err());
    ws.soft_delete(&dir);
    assert!(!ws.live(&file));
    assert!(ws.list_folder(&dir).is_empty());
    ws.create_entry("docs", "Зима", FileKind::Folder, "");
    ws.restore(&dir);
    assert!(ws.live(&file));
    assert_eq!(ws.folder_name(&dir), "Зима (2)");
    ws.relocate(&file, "projects", "код.rs").unwrap();
    ws.soft_delete("docs");
    ws.empty_trash();
    assert!(ws.entry(&dir).is_none());
    assert!(ws.live(&file));
}
#[test]
fn imports_are_lossless() {
    let dir = scratch("import");
    let mut ws = WorkspaceData::default();
    for (name, bytes) in [
        ("пример.txt", "Ёжик".as_bytes()),
        ("данные.bin", &[0, 255, 1]),
    ] {
        let p = dir.join(name);
        fs::write(&p, bytes).unwrap();
        let id = ws.import(&p, "docs").unwrap();
        assert_eq!(ws.entry(&id).unwrap().bytes().unwrap(), bytes)
    }
    let p = dir.join("pic.png");
    image::RgbaImage::new(32, 32).save(&p).unwrap();
    let id = ws.import(&p, "pictures").unwrap();
    let f = ws.entry(&id).unwrap();
    assert_eq!(f.kind, FileKind::Image);
    assert_eq!(f.bytes().unwrap(), fs::read(p).unwrap())
}
#[test]
fn luch_commands() {
    for (query, act) in [
        ("125 * 48", Action::Copy("6000".into())),
        ("25 минут", Action::Timer(25)),
        ("тёмная тема", Action::Theme(true)),
        ("заметка Купить молоко", Action::New("Купить молоко".into())),
        ("> neofetch", Action::Run("neofetch".into())),
        ("лягушка", Action::Frog),
        (
            "#EF4444",
            Action::Color(Color32::from_rgb(239, 68, 68), "#EF4444".into()),
        ),
    ] {
        assert_eq!(parse(query), Some(act))
    }
    for q in ["0 мин", "99999999999 мин", "#😄aa", "1/0", "", ">"] {
        assert_eq!(parse(q), None)
    }
}
#[test]
fn tiling_and_session() {
    let s = Rect::from_min_size(Pos2::ZERO, vec2(800., 504.));
    let mut panes: Vec<_> = ALL_APPS
        .iter()
        .enumerate()
        .map(|(i, id)| Pane::new(i as u64 + 1, *id, View::default(), s))
        .collect();
    let n = ALL_APPS.len();
    for (i, p) in panes.iter_mut().enumerate() {
        p.mode = Layout::Grid(i, n);
        assert!(s.contains_rect(p.rect(s)))
    }
    for i in 0..n {
        for j in i + 1..n {
            assert!(!panes[i].rect(s).intersects(panes[j].rect(s)))
        }
    }
    panes[0].view.tabs.push("docs".into());
    panes[1].minimized = true;
    let bytes = serde_json::to_vec(&panes).unwrap();
    let read: Vec<Pane> = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(read[0].view.tabs.len(), 2);
    assert!(read[1].minimized)
}
#[test]
fn native_pointer_and_keyboard() {
    let folder = scratch("ui");
    std::env::set_var("KOS_PROFILE", folder);
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);
    let mut time = 0.;
    let mut frame = |app: &mut KarrentaApp, events: Vec<Event>| {
        time += 0.12;
        let input = RawInput {
            screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1280., 800.))),
            events,
            time: Some(time),
            ..Default::default()
        };
        let _ = ctx.run(input, |ctx| app.frame_ui(ctx));
    };
    let mut click = |app: &mut KarrentaApp, x, y| {
        let pos = pos2(x, y);
        for pressed in [true, false] {
            frame(
                app,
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
        for _ in 0..3 {
            frame(app, vec![])
        }
    };
    click(&mut app, 34., 772.);
    if !app.start_open {
        click(&mut app, 34., 772.)
    }
    assert!(app.start_open);
    click(&mut app, 85., 772.);
    assert!(app.luch_open);
    click(&mut app, 315., 772.);
    assert_eq!(app.panes[0].kind, AppId::Files);
    click(&mut app, 910., 121.);
    assert_eq!(app.panes.len(), 2);
    click(&mut app, 970., 144.);
    assert!(app.panes[1].minimized);
    click(&mut app, 175., 772.);
    assert!(app.switch.is_some());
    click(&mut app, 86., 772.);
    assert!(app.luch_open);
    frame(&mut app, vec![Event::Text("25 мин".into())]);
    frame(
        &mut app,
        vec![Event::Key {
            key: Key::Enter,
            physical_key: None,
            pressed: true,
            repeat: false,
            modifiers: Modifiers::NONE,
        }],
    );
    frame(&mut app, vec![]);
    assert_eq!(app.panes.last().unwrap().kind, AppId::Focus);
    assert!(app.panes.last().unwrap().view.focus_running);
    app.panes.clear();
    app.serial = 0;
    app.open_app(AppId::Files);
    app.open_app(AppId::Notes);
    frame(&mut app, vec![]);
    app.tile();
    app.panes[0].view.files_folder = "docs".into();
    app.panes[0].view.tabs[0] = "docs".into();
    for _ in 0..4 {
        frame(&mut app, vec![])
    }
    let start = pos2(76., 153.);
    frame(
        &mut app,
        vec![
            Event::PointerMoved(start),
            Event::PointerButton {
                pos: start,
                button: PointerButton::Primary,
                pressed: true,
                modifiers: Modifiers::NONE,
            },
        ],
    );
    let dest = pos2(990., 240.);
    for px in [pos2(142., 168.), pos2(280., 183.), dest, dest] {
        frame(&mut app, vec![Event::PointerMoved(px)])
    }
    frame(
        &mut app,
        vec![Event::PointerButton {
            pos: dest,
            button: PointerButton::Primary,
            pressed: false,
            modifiers: Modifiers::NONE,
        }],
    );
    assert_eq!(
        app.panes
            .iter()
            .find(|p| p.kind == AppId::Notes)
            .unwrap()
            .view
            .linked
            .as_deref(),
        Some("readme")
    );
    app.panes.clear();
    app.data.settings.wallpaper = "street".into();
    frame(&mut app, vec![]);
    for f in [0.068, 0.121, 0.19, 0.275, 0.395, 0.546, 0.746, 1.] {
        let pos = pos2(1280. * (0.346 + 0.452 * f), 744. * (0.64 - 0.432 * f));
        frame(&mut app, vec![Event::PointerMoved(pos)]);
        for pressed in [true, false] {
            frame(
                &mut app,
                vec![Event::PointerButton {
                    pos,
                    button: PointerButton::Primary,
                    pressed,
                    modifiers: Modifiers::NONE,
                }],
            )
        }
    }
    assert_eq!(app.data.settings.lamps, 255);
    assert!(app.data.journal.finds.iter().any(|e| e.contains("фонарей")));
    for &kind in ALL_APPS {
        app.open_app(kind);
    }
    frame(&mut app, vec![]);
    app.tile();
    for _ in 0..3 {
        frame(&mut app, vec![])
    }
    assert_eq!(app.panes.len(), ALL_APPS.len());
    eframe::App::on_exit(&mut app, None);
    let restored = KarrentaApp::inspection(&Context::default());
    assert_eq!(restored.panes.len(), ALL_APPS.len());
    assert_eq!(restored.data.settings.lamps, 255);
}

#[test]
fn second_writer_is_excluded() {
    let path = scratch("lock").join("workspace-8.0.json");
    let guard = karrenta_os::knfs::lock_profile(&path).unwrap();
    assert!(karrenta_os::knfs::lock_profile(&path).is_err());
    drop(guard);
    assert!(karrenta_os::knfs::lock_profile(&path).is_ok());
}
