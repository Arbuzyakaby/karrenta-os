pub mod agent;
pub mod canvas;
pub mod mcp;
pub mod apps;
pub mod calc;
pub mod code;
pub mod desktop;
pub mod games;
pub mod i18n;
pub mod knfs;
pub mod kpm;
pub mod notes;
pub mod soul;
pub mod terminal;
pub mod theme;

pub mod files;
pub mod luch;
pub mod packages;
pub mod panels;
pub mod setup;
pub mod shell;
pub mod street;
pub mod windows;

/// Package entry point. Host and panels are built together from one locked graph.
/// The flag propagates KNFS edits from each module's own copy of DIRTY.
#[macro_export]
macro_rules! export_panel {
    ($render:path) => {
        #[no_mangle]
        pub fn kos_render_v1(
            app: &mut $crate::desktop::KarrentaApp,
            ui: &mut eframe::egui::Ui,
            _: $crate::desktop::AppId,
        ) -> bool {
            $render(app, ui);
            $crate::knfs::DIRTY.swap(false, std::sync::atomic::Ordering::Relaxed)
        }
    };
}
