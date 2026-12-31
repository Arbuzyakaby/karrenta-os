//! Run via bundle.ps1. This uses actual release modules, with no in-process fixtures.
use eframe::egui::*;
use karrenta_os::{
    desktop::{AppId, KarrentaApp, ALL_APPS},
    packages::{optional, Catalog},
};

fn finish(app: &mut KarrentaApp) {
    for _ in 0..1000 {
        app.store.poll();
        if !app.store.busy() {
            assert!(app.store.failures.is_empty(), "{:?}", app.store.failures);
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    panic!("Offline mirror timed out")
}

fn main() {
    let Some(table) = option_env!("KOS_BUILD_MANIFEST") else {
        panic!("Run bundle.ps1")
    };
    // SAFETY: this test is built alongside the host with its identical pinned catalog.
    let catalog = unsafe { Catalog::from_build(table) };
    let root = std::env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .parent()
        .unwrap()
        .join(format!(
            "bundle-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
    std::env::set_var("KOS_PROFILE", &root);
    let ctx = Context::default();
    let mut app = KarrentaApp::with_catalog(&ctx, catalog.clone());
    assert!(app.store.first);
    assert_eq!(app.store.visible(), [AppId::Settings]);
    assert!(!root.join("Apps").exists());
    app.store.selection.insert(AppId::Notes);
    app.store.install_selected();
    finish(&mut app);
    assert_eq!(app.store.visible(), [AppId::Notes, AppId::Settings]);
    assert_eq!(std::fs::read_dir(root.join("Apps")).unwrap().count(), 1);
    drop(app);
    let mut app = KarrentaApp::with_catalog(&ctx, catalog.clone());
    assert!(!app.store.first && !app.store.busy());
    assert_eq!(app.store.visible(), [AppId::Notes, AppId::Settings]);
    app.store.selection.extend(optional());
    app.store.install_selected();
    finish(&mut app);
    assert_eq!(app.store.visible(), ALL_APPS);
    app.data.settings.install_mode = "full".into();
    for &id in ALL_APPS {
        println!("Rendering {}", id.key());
        app.panes.clear();
        app.open_app(id);
        for _ in 0..4 {
            let _ = ctx.run(
                RawInput {
                    screen_rect: Some(Rect::from_min_size(Pos2::ZERO, vec2(1280., 800.))),
                    ..Default::default()
                },
                |ctx| app.frame_ui(ctx),
            );
        }
        assert_eq!(app.panes[0].kind, id);
    }
    drop(app);
    let app = KarrentaApp::with_catalog(&ctx, catalog);
    assert!(!app.store.first && !app.store.busy());
    assert_eq!(app.store.visible(), ALL_APPS);
    println!("Verified selective installation, all 14 apps and two restarts");
}
