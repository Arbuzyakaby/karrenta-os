use eframe::egui::*;
use karrenta_os::desktop::{AppId, KarrentaApp};
use std::fs;

fn frame(app: &mut KarrentaApp, ctx: &Context, events: Vec<Event>) {
    let input = RawInput {
        screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(800., 560.))),
        events,
        ..Default::default()
    };
    let _ = ctx.run(input, |ctx| app.frame_ui(ctx));
}
fn click(app: &mut KarrentaApp, ctx: &Context, pos: Pos2) {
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

#[test]
fn full_setup_and_free_layout() {
    let dir = std::env::temp_dir().join(format!("kos-full-{}", rand::random::<u64>()));
    std::env::set_var("KOS_PROFILE", &dir);
    let ctx = Context::default();
    let mut app = KarrentaApp::from_ctx(&ctx);
    frame(&mut app, &ctx, vec![]);
    click(&mut app, &ctx, pos2(650., 119.));
    assert_eq!(app.setup_mode, 2);
    assert_eq!(app.store.selection.len(), 13);
    click(&mut app, &ctx, pos2(120., 188.));
    assert_eq!(app.store.selection.len(), 13);
    click(&mut app, &ctx, pos2(390., 119.));
    assert_eq!(app.setup_mode, 1);
    assert!(app.store.selection.is_empty());
    drop(app);
    let ctx = Context::default();
    let mut app = KarrentaApp::inspection(&ctx);
    app.store.manual = true;
    frame(&mut app, &ctx, vec![]);
    click(&mut app, &ctx, pos2(650., 119.));
    click(&mut app, &ctx, pos2(660., 500.));
    assert_eq!(app.data.settings.install_mode, "full");
    assert!(!app.store.manual && !app.data.settings.terminal_only);
    frame(&mut app, &ctx, vec![]);
    click(&mut app, &ctx, pos2(70., 467.));
    assert!(app.data.settings.canvas.editing);
    let n = app.data.settings.canvas.shapes.len();
    click(&mut app, &ctx, pos2(128., 467.));
    assert_eq!(app.data.settings.canvas.shapes.len(), n + 1);
    click(&mut app, &ctx, pos2(412., 468.));
    assert_eq!(app.data.settings.canvas.icons.len(), 14);
    click(&mut app, &ctx, pos2(301., 468.));
    assert!(app.data.settings.canvas.aligned);
    assert!(app.data.settings.canvas.icons.is_empty());
    click(&mut app, &ctx, pos2(301., 468.));
    assert!(!app.data.settings.canvas.aligned);
    click(&mut app, &ctx, pos2(72., 205.));
    assert!(app.panes.iter().any(|w| w.kind == AppId::Files));
    let file = dir.join("workspace-8.0.json");
    app.data.write_to(&file).unwrap();
    let saved = karrenta_os::knfs::WorkspaceData::load_from(&file).unwrap();
    assert_eq!(saved.settings.canvas.shapes.len(), n + 1);
    assert!(!saved.settings.canvas.editing);
    drop(app);
    fs::remove_dir_all(dir).unwrap();
}
