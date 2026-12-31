use eframe::egui::*;
use karrenta_os::{
    desktop::{AppId, KarrentaApp},
    luch::Action,
    windows::Pane,
};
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

// This test owns its process environment. Never point it at a live user profile.
#[test]
fn first_run_clicks_and_restored_session_cannot_bypass_selection() {
    let dir = std::env::temp_dir().join(format!(
        "kos-new-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::env::set_var("KOS_PROFILE", &dir);
    let ctx = Context::default();
    let mut app = KarrentaApp::from_ctx(&ctx);
    assert!(app.store.first);
    assert_eq!(app.store.visible(), [AppId::Settings]);
    frame(&mut app, &ctx, vec![]);
    click(&mut app, &ctx, pos2(660., 392.)); // Settings is permanent
    assert!(app.store.selection.is_empty());
    click(&mut app, &ctx, pos2(120., 188.));
    assert_eq!(app.store.selection.len(), 1);
    assert!(app.store.selection.contains(&AppId::Files));
    click(&mut app, &ctx, pos2(118., 496.));
    assert_eq!(app.store.selection.len(), 13);
    assert!(!app.store.selection.contains(&AppId::Settings));
    click(&mut app, &ctx, pos2(118., 496.));
    assert!(app.store.selection.is_empty());
    click(&mut app, &ctx, pos2(671., 496.));
    assert!(!app.store.first && !app.store.manual && !app.store.busy());
    assert!(!dir.join("Apps").exists());
    drop(app);
    let screen = Rect::from_min_size(Pos2::ZERO, vec2(800., 504.));
    let panes = [
        Pane::new(1, AppId::Notes, Default::default(), screen),
        Pane::new(2, AppId::Settings, Default::default(), screen),
    ];
    fs::write(
        dir.join("session-8.json"),
        serde_json::to_vec(&panes).unwrap(),
    )
    .unwrap();
    let ctx = Context::default();
    let mut app = KarrentaApp::from_ctx(&ctx);
    assert!(!app.store.first && !app.store.manual);
    assert_eq!(app.store.visible(), [AppId::Settings]);
    assert_eq!(app.panes.len(), 1);
    assert_eq!(app.panes[0].kind, AppId::Settings);
    let notes = app.data.notes.len();
    app.perform(&ctx, Action::New("Hidden".into()));
    app.perform(&ctx, Action::Timer(25));
    app.open_app(AppId::Games);
    assert!(app.pending.is_empty());
    assert_eq!(app.data.notes.len(), notes);
    app.panes.clear();
    frame(&mut app, &ctx, vec![]);
    click(&mut app, &ctx, pos2(400., 533.));
    assert_eq!(app.panes[0].kind, AppId::Settings);
    app.store.manual = true;
    frame(&mut app, &ctx, vec![]);
    assert!(!app.store.first);
    drop(app);
    let next = KarrentaApp::from_ctx(&Context::default());
    assert!(!next.store.first && !next.store.manual && !next.store.busy());
    assert_eq!(next.store.visible(), [AppId::Settings]);
}
