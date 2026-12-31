#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use karrenta_os::desktop::KarrentaApp;
use karrenta_os::soul::{CODENAME, VERSION};
use karrenta_os::theme::{rasterize_svg, FROG_SVG};

fn main() -> eframe::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("--mcp") {
        karrenta_os::mcp::serve();
        return Ok(());
    }
    let Some(table) = option_env!("KOS_BUILD_MANIFEST") else {
        rfd::MessageDialog::new().set_title("KarrentaOS · Сборка").set_description("В этой сборке нет каталога приложений. Соберите KarrentaOS через bundle.ps1 и откройте EXE из target/dist.").show();
        return Ok(());
    };
    let _guard = match karrenta_os::knfs::WorkspaceData::storage_path()
        .and_then(|path| karrenta_os::knfs::lock_profile(&path).ok())
    {
        Some(file) => file,
        None => {
            rfd::MessageDialog::new().set_title("KarrentaOS · KNFS").set_description("Профиль уже открыт в другом окне или недоступен для записи. Проверьте папку профиля.").show();
            return Ok(());
        }
    };
    let icon = rasterize_svg(FROG_SVG, 64, 64).map(|img| eframe::egui::IconData {
        rgba: img.as_raw().to_vec(),
        width: img.width() as u32,
        height: img.height() as u32,
    });

    let mut viewport = eframe::egui::ViewportBuilder::default()
        .with_title(format!("KarrentaOS {VERSION} — {CODENAME}"))
        .with_inner_size([1280.0, 800.0])
        .with_min_inner_size([800.0, 560.0]);
    if let Some(ic) = icon {
        viewport = viewport.with_icon(ic);
    }

    let options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    let tty_arg = std::env::args()
        .skip(1)
        .any(|a| matches!(a.as_str(), "--tty" | "--no-gui" | "--terminal-only" | "-t"));

    // SAFETY: bundle.ps1 supplies hashes of the modules built with this host.
    let catalog = unsafe { karrenta_os::packages::Catalog::from_build(table) };
    eframe::run_native(
        "KarrentaOS",
        options,
        Box::new(move |cc| {
            let mut app = KarrentaApp::with_catalog(&cc.egui_ctx, catalog);
            if tty_arg {
                app.data.settings.terminal_only = true;
                app.store.skip();
            }
            Ok(Box::new(app))
        }),
    )
}
