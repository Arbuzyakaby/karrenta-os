#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use karrenta_os::desktop::KarrentaApp;
use karrenta_os::soul::{CODENAME, VERSION};
use karrenta_os::theme::{rasterize_svg, FROG_SVG};

fn main() -> eframe::Result<()> {
    let icon = rasterize_svg(FROG_SVG, 64, 64).map(|img| eframe::egui::IconData {
        rgba: img.as_raw().to_vec(),
        width: img.width() as u32,
        height: img.height() as u32,
    });

    let mut viewport = eframe::egui::ViewportBuilder::default()
        .with_title(format!("KarrentaOS {VERSION} — {CODENAME} (100% Native Rust)"))
        .with_inner_size([1280.0, 800.0])
        .with_min_inner_size([800.0, 560.0]);
    if let Some(ic) = icon {
        viewport = viewport.with_icon(ic);
    }

    let options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    eframe::run_native(
        "KarrentaOS",
        options,
        Box::new(|cc| Ok(Box::new(KarrentaApp::new(cc)))),
    )
}
