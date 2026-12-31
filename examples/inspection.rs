use eframe::egui::*;
use karrenta_os::desktop::{AppId, KarrentaApp, ALL_APPS};
struct Tour {
    app: KarrentaApp,
    idx: usize,
    step: usize,
}
impl eframe::App for Tour {
    fn update(&mut self, c: &Context, f: &mut eframe::Frame) {
        let a = &mut self.app;
        if self.step == 0 {
            a.panes.clear();
            a.dismiss();
            a.serial = 0;
            a.data.settings.dark = true;
            match self.idx {
                0 => {
                    a.data.settings.dark = false;
                    a.data.settings.install_mode = "full".into();
                    a.data.settings.wallpaper = "lipstick".into();
                    a.open_app(AppId::Notes);
                }
                1 if std::env::args().any(|a| a == "edit") => {
                    a.data.settings.canvas.editing = true;
                }
                1..=12 => {
                    a.open_app(ALL_APPS[self.idx - 1]);
                }
                13 => a.start_open = true,
                14 => {
                    a.search();
                    a.luch_query = "25 мин".into();
                }
                15 => a.frog_open = true,
                16..=18 => {
                    a.data.settings.dark = self.idx == 16;
                    a.open_app(AppId::Files);
                    a.open_app(AppId::Notes);
                }
                19 => {
                    a.search();
                }
                20 => {
                    a.data.settings.dark = false;
                    a.open_app(AppId::Settings)
                }
                21 => {
                    std::env::set_var(
                        "KOS_PROFILE",
                        format!("target/first-{}", std::process::id()),
                    );
                    // SAFETY: inspection uses only the same compile-time table as the host.
                    let catalog = option_env!("KOS_BUILD_MANIFEST")
                        .map(|json| unsafe { karrenta_os::packages::Catalog::from_build(json) })
                        .unwrap_or_default();
                    *a = KarrentaApp::with_catalog(c, catalog);
                }
                22 => {
                    a.store
                        .selection
                        .extend([AppId::Files, AppId::Notes, AppId::Focus]);
                }
                23 => {
                    a.store.skip();
                    a.start_open = true;
                }
                24 => {
                    *a = KarrentaApp::inspection(c);
                    a.data.settings.install_mode = "full".into();
                    a.data.settings.wallpaper = "lipstick".into();
                    a.open_app(AppId::Files);
                }
                25 => a.open_app(AppId::Settings),
                _ => {
                    c.send_viewport_cmd(ViewportCommand::Close);
                    return;
                }
            }
        }
        if self.step == 1 {
            if self.idx == 0 && !a.panes.is_empty() {
                a.panes[0].bounds = [585., 290., 640., 415.];
            }
            if self.idx == 25 {
                a.panes[0].view.preferences = 4;
            }
            if (16..=18).contains(&self.idx) {
                a.tile();
                if self.idx == 18 {
                    a.switch = Some(0)
                }
            }
            if (self.idx == 1 || self.idx == 16) && !a.panes.is_empty() {
                a.panes[0].view.files_folder = "docs".into();
                a.panes[0].view.tabs = vec!["home".into(), "docs".into()];
                a.panes[0].view.tab = 1;
                a.panes[0].view.files_selected = Some("readme".into());
                a.panes[0].view.rename = a.data.folder_name("readme");
            }
        }
        a.update(c, f);
        self.step += 1;
        if (self.step == 17 || self.step.is_multiple_of(80)) && c.input(|i| i.time > 0.8) {
            c.send_viewport_cmd(ViewportCommand::Screenshot(Default::default()))
        }
        if let Some(im) = c.input(|i| {
            i.events.iter().find_map(|e| {
                if let Event::Screenshot { image, .. } = e {
                    Some(image.clone())
                } else {
                    None
                }
            })
        }) {
            let save = image::RgbaImage::from_raw(
                im.width() as u32,
                im.height() as u32,
                im.as_raw().to_vec(),
            )
            .unwrap();
            save.save(format!(
                "target/shots/{}{}.png",
                if im.width() < 1000 { "small" } else { "" },
                self.idx
            ))
            .unwrap();
            if std::env::args().any(|a| a == "cover" || (a == "edit" && self.idx == 1)) {
                c.send_viewport_cmd(ViewportCommand::Close);
            }
            self.idx += 1;
            self.step = 0;
        }
        c.request_repaint();
    }
}
fn main() -> eframe::Result<()> {
    std::fs::create_dir_all("target/shots").unwrap();
    std::env::set_var("KOS_PROFILE", format!("target/tour-{}", std::process::id()));
    let small = std::env::args().any(|a| a == "small");
    let viewport = ViewportBuilder::default()
        .with_inner_size(if small { [800., 560.] } else { [1280., 800.] })
        .with_title("KOS • UI inspection");
    eframe::run_native(
        "KOS inspection",
        eframe::NativeOptions {
            viewport,
            ..Default::default()
        },
        Box::new(|cc| {
            Ok(Box::new(Tour {
                app: KarrentaApp::inspection(&cc.egui_ctx),
                idx: if std::env::args().any(|a| a == "first") {
                    21
                } else {
                    0
                },
                step: 0,
            }))
        }),
    )
}
