use crate::{
    desktop::{AppId, KarrentaApp, View},
    knfs::{FileKind, WorkspaceData},
    theme::ACCENTS,
};
use base64::Engine;
use eframe::egui::*;
use std::path::Path;
pub struct Drag(pub String);

impl WorkspaceData {
    pub fn import(&mut self, path: &Path, folder: &str) -> Result<String, String> {
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .ok_or("Недопустимое имя")?;
        let name = self.unique(folder, name, "");
        self.check(folder, &name, "")?;
        let meta = path.metadata().map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.len() > 16 * 1024 * 1024 {
            return Err("Выберите файл до 16 МБ".into());
        }
        let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
        let (kind, content, binary) = if matches!(
            image::guess_format(&bytes),
            Ok(image::ImageFormat::Png | image::ImageFormat::Jpeg | image::ImageFormat::WebP)
        ) {
            decode(&bytes)?;
            (
                FileKind::Image,
                base64::engine::general_purpose::STANDARD.encode(bytes),
                true,
            )
        } else if let Some(text) = std::str::from_utf8(&bytes)
            .ok()
            .filter(|t| !t.contains('\0'))
        {
            if bytes.len() > 1024 * 1024 {
                (
                    FileKind::Binary,
                    base64::engine::general_purpose::STANDARD.encode(bytes),
                    true,
                )
            } else {
                (FileKind::Text, text.into(), false)
            }
        } else {
            (
                FileKind::Binary,
                base64::engine::general_purpose::STANDARD.encode(bytes),
                true,
            )
        };
        let id = self.create_entry(folder, &name, kind, &content);
        if binary {
            self.files.last_mut().unwrap().asset_key = Some("binary".into())
        }
        self.save();
        Ok(id)
    }
}
fn decode(bytes: &[u8]) -> Result<ColorImage, String> {
    let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 << 20);
    reader.limits(limits);
    let im = reader.decode().map_err(|e| e.to_string())?;
    let im = if im.width().max(im.height()) > 1920 {
        im.thumbnail(1920, 1920)
    } else {
        im
    }
    .to_rgba8();
    Ok(ColorImage::from_rgba_unmultiplied(
        [im.width() as usize, im.height() as usize],
        im.as_raw(),
    ))
}
fn thumbnail(app: &mut KarrentaApp, ui: &Ui, id: &str) -> Option<TextureHandle> {
    let f = app.data.entry(id)?;
    if !app.preview_cache.contains_key(id) {
        let t = match f.asset_key.as_deref() {
            Some("frog") => app.textures.frog.clone(),
            Some("legacy-frog") => {
                crate::theme::rasterize_svg(include_bytes!("../assets/frog-7.9.svg"), 384, 384)
                    .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR))
            }
            Some("banner") if matches!(f.id.as_str(), "banner-79" | "banner-81") => f
                .bytes()
                .ok()
                .and_then(|bytes| crate::theme::rasterize_svg(&bytes, 960, 504))
                .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR)),
            Some("banner-80") => {
                crate::theme::rasterize_svg(include_bytes!("../assets/banner-8.0.svg"), 960, 504)
                    .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR))
            }
            Some("banner") => app.textures.banner.clone(),
            _ => f
                .bytes()
                .and_then(|b| decode(&b))
                .ok()
                .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR)),
        };
        if let Some(t) = t {
            if app.preview_cache.len() >= 64 {
                if let Some(old_key) = app.preview_cache.keys().find(|k| k.as_str() != id).cloned() {
                    app.preview_cache.remove(&old_key);
                }
            }
            app.preview_cache.insert(id.into(), t);
        }
    }
    app.preview_cache.get(id).cloned()
}
fn picture(app: &mut KarrentaApp, ui: &mut Ui, id: &str, max: f32) {
    if let Some(t) = thumbnail(app, ui, id) {
        let size = t.size_vec2();
        let factor = (max / size.y).min(ui.available_width() / size.x).min(1.);
        ui.add(Image::new(&t).fit_to_exact_size(size * factor));
    } else {
        ui.label("Изображение недоступно");
    }
}
pub fn gallery(app: &mut KarrentaApp, ui: &mut Ui) {
    let list: Vec<_> = app
        .data
        .files
        .iter()
        .filter(|f| f.kind == FileKind::Image && app.data.live(&f.id))
        .map(|f| (f.id.clone(), f.name.clone()))
        .collect();
    if list.is_empty() {
        ui.label("Перетащите изображение из Windows в Проводник.");
        return;
    }
    if !list.iter().any(|(id, _)| id == &app.view.gallery_id) {
        app.view.gallery_id = list[0].0.clone()
    }
    let index = list
        .iter()
        .position(|(id, _)| id == &app.view.gallery_id)
        .unwrap_or_default();
    ui.horizontal(|ui| {
        if ui.button("<").on_hover_text("Назад").clicked() {
            app.view.gallery_id = list[(index + list.len() - 1) % list.len()].0.clone();
        }
        if ui.button(">").on_hover_text("Вперёд").clicked() {
            app.view.gallery_id = list[(index + 1) % list.len()].0.clone();
        }
        ui.small(format!("{} / {}", index + 1, list.len()));
        ui.add(Label::new(RichText::new(&list[index].1).strong()).truncate());
    });
    let id = app.view.gallery_id.clone();
    let height = (ui.available_height() - 84.).max(125.);
    ui.allocate_ui_with_layout(
        vec2(ui.available_width(), height),
        Layout::top_down(Align::Center),
        |ui| picture(app, ui, &id, height),
    );
    ScrollArea::horizontal().id_salt("film").show(ui, |ui| {
        ui.horizontal(|ui| {
            for (id, name) in list {
                let (r, resp) = ui.allocate_exact_size(vec2(84., 55.), Sense::click());
                if ui.is_rect_visible(r) {
                    ui.painter().rect_filled(r, 0., ui.visuals().panel_fill);
                    if let Some(t) = thumbnail(app, ui, &id) {
                        let size = t.size_vec2();
                        let scale = (76. / size.x).min(47. / size.y);
                        ui.painter().image(
                            t.id(),
                            Rect::from_center_size(r.center(), size * scale),
                            Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                            Color32::WHITE,
                        );
                    }
                    if app.view.gallery_id == id || resp.hovered() {
                        ui.painter().rect_stroke(
                            r,
                            0.,
                            Stroke::new(2_f32, crate::canvas::pigment(AppId::Gallery)),
                            StrokeKind::Inside,
                        );
                    }
                }
                if resp.on_hover_text(name).clicked() {
                    app.view.gallery_id = id;
                }
            }
        });
    });
}
pub fn open(app: &mut KarrentaApp, id: &str, kind: AppId) {
    let Some(f) = app.data.entry(id) else { return };
    let mut v = View::default();
    match kind {
        AppId::Files => {
            v.files_folder = if f.kind == FileKind::Folder {
                id.into()
            } else {
                v.files_selected = Some(id.into());
                v.rename = f.name.clone();
                f.parent.clone()
            };
            v.tabs[0] = v.files_folder.clone();
        }
        AppId::Notes if f.kind == FileKind::Text => v.linked = Some(id.into()),
        AppId::Code if f.kind == FileKind::Text => v.code_file_id = id.into(),
        AppId::Gallery if f.kind == FileKind::Image => v.gallery_id = id.into(),
        _ => return,
    }
    app.launch(kind, v)
}
pub fn drop_target(app: &mut KarrentaApp, r: &Response, kind: AppId, folder: Option<&str>) {
    let Some(d) = r.dnd_hover_payload::<Drag>() else {
        return;
    };
    let Some(f) = app.data.entry(&d.0) else {
        return;
    };
    let name = f.name.clone();
    if !matches!(
        (kind, &f.kind),
        (AppId::Files | AppId::Trash, _)
            | (AppId::Notes, FileKind::Text)
            | (AppId::Gallery, FileKind::Image)
    ) {
        return;
    }
    r.ctx.layer_painter(r.layer_id).rect_stroke(
        r.rect,
        0.,
        Stroke::new(2_f32, ACCENTS[0].1),
        StrokeKind::Inside,
    );
    if r.dnd_release_payload::<Drag>().is_none() {
        return;
    }
    match kind {
        AppId::Files => {
            if let Err(e) = app.data.relocate(&d.0, folder.unwrap_or("home"), &name) {
                app.push_toast(e);
                return;
            }
        }
        AppId::Trash => app.data.soft_delete(&d.0),
        AppId::Notes => app.view.linked = Some(d.0.clone()),
        AppId::Gallery => app.view.gallery_id = d.0.clone(),
        _ => return,
    }
    app.discover("По воздуху · первый перенос");
    app.data.save()
}
fn navigate(v: &mut View, id: String) {
    v.filter.clear();
    v.files_folder = id.clone();
    v.tabs[v.tab] = id;
    v.files_selected = None;
    v.history = false;
    v.favorites = false;
    v.preview = false;
}
fn select(app: &mut KarrentaApp, id: String) {
    app.view.rename = app.data.folder_name(&id);
    app.view.files_selected = Some(id);
    app.view.history = false;
    app.view.last_edit = None;
}
pub fn files(app: &mut KarrentaApp, ui: &mut Ui) {
    if app.view.tabs.is_empty() {
        app.view.tabs.push("home".into())
    }
    app.view.tab = app.view.tab.min(app.view.tabs.len() - 1);
    if !app.data.live(&app.view.files_folder) {
        navigate(&mut app.view, "home".into())
    }
    let folder = app.view.files_folder.clone();
    if app
        .view
        .files_selected
        .as_ref()
        .is_some_and(|id| !app.data.live(id))
    {
        app.view.files_selected = None;
        app.view.preview = false
    }

    if app.active
        && !ui.ctx().wants_keyboard_input()
        && ui.input(|i| i.key_pressed(Key::Space))
        && app.view.files_selected.is_some()
    {
        app.view.preview = !app.view.preview
    }
    if app.view.preview {
        if ui.button("Закрыть просмотр   ·   Пробел").clicked()
            || app.active && ui.input(|i| i.key_pressed(Key::Escape))
        {
            app.view.preview = false
        }
        if let Some(id) = app.view.files_selected.clone() {
            detail(app, ui, &id, true)
        }
        return;
    }
    ui.horizontal_wrapped(|ui| {
        for (i, id) in app.view.tabs.clone().into_iter().enumerate() {
            let r = ui.selectable_label(i == app.view.tab, app.data.folder_name(&id));
            if r.clicked() {
                app.view.tab = i;
                navigate(&mut app.view, id.clone())
            }
            drop_target(app, &r, AppId::Files, Some(&id));
        }
        if ui.button("+").on_hover_text("Новая вкладка").clicked() {
            app.view.tabs.push(folder.clone());
            app.view.tab = app.view.tabs.len() - 1;
        }
        if app.view.tabs.len() > 1 && ui.button("×").on_hover_text("Закрыть вкладку").clicked()
        {
            app.view.tabs.remove(app.view.tab);
            app.view.tab = app.view.tab.saturating_sub(1);
            let id = app.view.tabs[app.view.tab].clone();
            navigate(&mut app.view, id)
        }
        ui.separator();
        if crate::canvas::sticker_button(ui, "Импорт", AppId::Files, 0.054).clicked() {
            if let Some(paths) = rfd::FileDialog::new().pick_files() {
                for p in paths {
                    match app.data.import(&p, &folder) {
                        Ok(id) => select(app, id),
                        Err(e) => app.push_toast(e),
                    }
                }
            }
        }
        ui.menu_button("Копии", |ui| {
            if ui.button("Резервная копия").clicked() {
                match app.data.backup() {
                    Ok(p) => app.push_toast(format!("Копия сохранена · {}", p.display())),
                    Err(e) => app.push_toast(e),
                }
            }
            if ui.button("Восстановить…").clicked() {
                let mut dialog = rfd::FileDialog::new().add_filter("KNFS", &["json"]);
                if let Some(dir) = WorkspaceData::storage_path()
                    .and_then(|p| p.parent().map(std::path::Path::to_path_buf))
                {
                    dialog = dialog.set_directory(dir);
                }
                if let Some(p) = dialog.pick_file() {
                    match WorkspaceData::load_from(&p) {
                        Ok(ws) => app.restore = Some(ws),
                        Err(e) => app.push_toast(e),
                    }
                }
            }
        });
        ui.selectable_value(&mut app.view.file_list, false, "Плитки");
        ui.selectable_value(&mut app.view.file_list, true, "Список");
        ui.add(
            TextEdit::singleline(&mut app.view.filter)
                .desired_width(125.)
                .hint_text("Поиск в папке"),
        );
    });
    ui.horizontal_wrapped(|ui| {
        let home = ui.button("К началу");
        if home.clicked() {
            navigate(&mut app.view, "home".into())
        }
        drop_target(app, &home, AppId::Files, Some("home"));
        if ui
            .button("Вверх")
            .on_hover_text("На уровень выше")
            .clicked()
        {
            let parent = app
                .data
                .entry(&folder)
                .map(|f| f.parent.clone())
                .unwrap_or("home".into());
            navigate(&mut app.view, parent)
        }
        if ui
            .selectable_label(app.view.favorites, "★")
            .on_hover_text("Избранное")
            .clicked()
        {
            app.view.favorites = !app.view.favorites;
            app.view.files_selected = None;
        }
        ui.menu_button("+ Создать", |ui| {
            ui.add(
                TextEdit::singleline(&mut app.view.files_new_name)
                    .desired_width(if ui.available_width() < 300. {
                        110.
                    } else {
                        154.
                    })
                    .hint_text("Имя"),
            );
            for (k, name) in [(FileKind::Text, "+ Файл"), (FileKind::Folder, "+ Папка")] {
                if ui.button(name).clicked() {
                    let name = app.view.files_new_name.trim();
                    if let Err(e) = app.data.check(&folder, name, "") {
                        app.push_toast(e);
                        continue;
                    }
                    let id = app.data.create_entry(&folder, name, k, "");
                    select(app, id);
                    app.view.favorites = false;
                    app.view.files_new_name.clear();
                    app.data.save();
                    ui.close_menu();
                }
            }
        });
        if app.view.favorites {
            ui.label(RichText::new("Избранное").font(crate::panels::display(18.)));
        }
    });
    ui.separator();
    let query = app.view.filter.trim().to_lowercase();
    let list: Vec<_> = app
        .data
        .files
        .iter()
        .filter(|f| {
            (query.is_empty() || f.name.to_lowercase().contains(&query))
                && app.data.live(&f.id)
                && if app.view.favorites {
                    f.favorite
                } else {
                    f.parent == folder
                }
        })
        .map(|f| (f.id.clone(), f.name.clone(), f.kind.clone(), f.tag))
        .collect();
    let narrow = ui.available_width() < 540.;
    let layout = if narrow {
        Layout::top_down(Align::Min)
    } else {
        Layout::left_to_right(Align::Min)
    };
    ui.with_layout(layout, |ui| {
        let width = if narrow {
            ui.available_width()
        } else {
            ui.available_width() * 0.44
        };
        let height = if narrow {
            if app.view.files_selected.is_some() {
                92.
            } else {
                170.
            }
        } else {
            ui.available_height().max(210.)
        };
        ui.allocate_ui_with_layout(vec2(width, height), Layout::top_down(Align::Min), |left| {
            let h = height;
            let zone = left.interact(
                Rect::from_min_size(left.cursor().min, vec2(left.available_width(), h)),
                left.id().with("folder"),
                Sense::hover(),
            );
            ScrollArea::vertical()
                .id_salt("dir")
                .max_height(h)
                .show(left, |ui| {
                    if list.is_empty() {
                        ui.label(if query.is_empty() {
                            "Пусто. Перетащите сюда файл."
                        } else {
                            "Ничего не найдено"
                        });
                    }
                    let width = ui.available_width();
                    let cols = if app.view.file_list {
                        1
                    } else {
                        (width / 105.).floor().max(1.) as usize
                    };
                    let cell_w = (width - 8. * (cols - 1) as f32) / cols as f32;
                    let grid = !app.view.file_list;
                    Grid::new("folder-grid")
                        .num_columns(cols)
                        .spacing(vec2(8., 7.))
                        .show(ui, |ui| {
                            for (i, (id, name, k, tag)) in list.into_iter().enumerate() {
                                let (r, resp) = ui.allocate_exact_size(
                                    vec2(cell_w, if grid { 84. } else { 40. }),
                                    Sense::click_and_drag(),
                                );
                                let resp = resp
                                    .on_hover_cursor(CursorIcon::PointingHand)
                                    .on_hover_text(&name);
                                let selected = app.view.files_selected.as_ref() == Some(&id);
                                let bg = if selected {
                                    ui.visuals().selection.bg_fill
                                } else if resp.hovered() {
                                    ui.visuals().widgets.hovered.bg_fill
                                } else {
                                    ui.visuals().panel_fill
                                };
                                let ink = ui.visuals().text_color();
                                ui.painter().rect_filled(r, 0., bg);
                                let center = if grid {
                                    r.center_top() + vec2(0., 29.)
                                } else {
                                    r.left_center() + vec2(22., 0.)
                                };
                                let size = if grid { 38. } else { 27. };
                                let tile = Rect::from_center_size(center, Vec2::splat(size));
                                if k == FileKind::Image && ui.is_rect_visible(r) {
                                    if let Some(t) = thumbnail(app, ui, &id) {
                                        let dim = t.size_vec2();
                                        ui.painter().image(
                                            t.id(),
                                            Rect::from_center_size(
                                                center,
                                                dim * (size / dim.max_elem()),
                                            ),
                                            Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                                            Color32::WHITE,
                                        );
                                    } else {
                                        crate::panels::tile(ui, tile, AppId::Gallery);
                                    }
                                } else if k == FileKind::Folder {
                                    let color = crate::canvas::pigment(AppId::Files);
                                    ui.painter().rect_filled(
                                        Rect::from_min_size(
                                            tile.min + vec2(0., size * 0.12),
                                            vec2(size * 0.47, size * 0.25),
                                        ),
                                        2.,
                                        color,
                                    );
                                    ui.painter().rect_filled(
                                        Rect::from_min_size(
                                            tile.min + vec2(0., size * 0.25),
                                            vec2(size, size * 0.66),
                                        ),
                                        2.,
                                        color,
                                    );
                                    ui.painter().hline(
                                        tile.x_range(),
                                        center.y - size * 0.08,
                                        Stroke::new(2_f32, Color32::from_black_alpha(90)),
                                    );
                                } else {
                                    crate::panels::tile(
                                        ui,
                                        tile,
                                        if name.ends_with(".rs") {
                                            AppId::Code
                                        } else {
                                            AppId::Notes
                                        },
                                    );
                                }
                                if let Some(t) = tag {
                                    ui.painter().circle_filled(
                                        r.right_top() + vec2(-8., 8.),
                                        4.,
                                        ACCENTS[t % ACCENTS.len()].1,
                                    );
                                }
                                let mut job = text::LayoutJob::simple_singleline(
                                    name.clone(),
                                    FontId::proportional(14.),
                                    ink,
                                );
                                job.wrap.max_width = cell_w - if grid { 10. } else { 51. };
                                job.wrap.max_rows = 1;
                                job.wrap.break_anywhere = true;
                                let g = ui.painter().layout_job(job);
                                let pos = if grid {
                                    r.center_bottom() - vec2(g.size().x / 2., 27.)
                                } else {
                                    r.left_center() + vec2(43., -g.size().y / 2.)
                                };
                                ui.painter().galley(pos, g, ink);
                                if (i + 1) % cols == 0 {
                                    ui.end_row();
                                }
                                resp.dnd_set_drag_payload(Drag(id.clone()));
                                if resp.clicked() {
                                    select(app, id.clone());
                                    resp.surrender_focus()
                                }
                                if k == FileKind::Folder {
                                    drop_target(app, &resp, AppId::Files, Some(&id));
                                    if resp.double_clicked() {
                                        navigate(&mut app.view, id)
                                    }
                                } else if resp.double_clicked() {
                                    let target = if k == FileKind::Image {
                                        AppId::Gallery
                                    } else if name.ends_with(".rs") && app.store.has(AppId::Code) {
                                        AppId::Code
                                    } else {
                                        AppId::Notes
                                    };
                                    open(app, &id, target)
                                }
                            }
                        });
                });
            drop_target(app, &zone, AppId::Files, Some(&folder));
        });
        ui.separator();
        ui.vertical(|right| {
            if let Some(id) = app.view.files_selected.clone() {
                detail(app, right, &id, false)
            } else {
                right.heading("Быстрый доступ");
                let pins: Vec<_> = app
                    .data
                    .files
                    .iter()
                    .filter(|f| f.favorite && app.data.live(&f.id))
                    .take(6)
                    .map(|f| (f.id.clone(), f.name.clone(), f.kind.clone()))
                    .collect();
                if pins.is_empty() {
                    right.weak("Отметьте файл звёздочкой, чтобы закрепить его здесь.");
                }
                for (id, name, k) in pins {
                    let (app_id, hint) = match k {
                        FileKind::Folder => (AppId::Files, "Папка"),
                        FileKind::Image => (AppId::Gallery, "Изображение"),
                        _ => (AppId::Notes, "Документ"),
                    };
                    if crate::panels::nav(right, app_id, &name, hint, false).clicked() {
                        if k == FileKind::Folder {
                            navigate(&mut app.view, id)
                        } else {
                            if let Some(f) = app.data.entry(&id) {
                                navigate(&mut app.view, f.parent.clone());
                            }
                            select(app, id);
                        }
                    }
                }
            }
        });
    });
}

fn detail(app: &mut KarrentaApp, ui: &mut Ui, id: &str, preview: bool) {
    let Some(i) = app.data.files.iter().position(|f| f.id == id) else {
        return;
    };
    let f = &app.data.files[i];
    let (name, parent, k) = (f.name.clone(), f.parent.clone(), f.kind.clone());
    if !preview {
        ui.horizontal_wrapped(|ui| {
            ui.add(
                TextEdit::singleline(&mut app.view.rename)
                    .desired_width((ui.available_width() - 120.).max(125.)),
            );
            if ui.button("Применить").clicked() {
                match app.data.relocate(id, &parent, app.view.rename.trim()) {
                    Ok(()) => app.data.save(),
                    Err(e) => app.push_toast(e),
                }
            }
        });
        ui.horizontal_wrapped(|ui| {
            if k != FileKind::Binary
                && (k != FileKind::Text || app.store.has(AppId::Notes))
                && (k != FileKind::Image || app.store.has(AppId::Gallery))
                && ui
                    .button(match k {
                        FileKind::Image => "Галерея",
                        FileKind::Text => "Блокнот",
                        _ => "Открыть",
                    })
                    .clicked()
            {
                match k {
                    FileKind::Folder => navigate(&mut app.view, id.into()),
                    FileKind::Text => open(app, id, AppId::Notes),
                    _ => open(app, id, AppId::Gallery),
                }
            }
            if k != FileKind::Folder && ui.button("Экспорт").clicked() {
                let safe = name.replace(['/', '\\', ':'], "_");
                if let Some(path) = rfd::FileDialog::new().set_file_name(&safe).save_file() {
                    match app.data.files[i]
                        .bytes()
                        .and_then(|b| crate::knfs::atomic(&path, &b).map_err(|e| e.to_string()))
                    {
                        Ok(()) => app.push_toast("Файл сохранён".into()),
                        Err(e) => app.push_toast(e),
                    }
                }
            }
            if ui
                .add_enabled(app.store.has(AppId::Trash), Button::new("В корзину"))
                .on_disabled_hover_text("Установите Корзину в Настройках")
                .clicked()
            {
                app.data.soft_delete(id);
                app.view.files_selected = None;
                app.data.save();
            }
        });
        ui.horizontal_wrapped(|ui| {
            let f = &mut app.data.files[i];
            if ui
                .selectable_label(f.favorite, "★")
                .on_hover_text("Избранное")
                .clicked()
            {
                f.favorite = !f.favorite;
                app.data.save()
            }
            for (j, (title, c)) in ACCENTS.iter().enumerate() {
                let selected = app.data.files[i].tag == Some(j);
                if ui
                    .add(
                        Button::new(
                            RichText::new(if selected { "·" } else { " " })
                                .color(crate::theme::on_accent(*c)),
                        )
                        .fill(*c)
                        .min_size(Vec2::splat(22.)),
                    )
                    .on_hover_text(*title)
                    .clicked()
                {
                    app.data.files[i].tag = if selected { None } else { Some(j) };
                    app.data.save()
                }
            }
        });
    } else {
        ui.heading(&name);
    }
    match k {
        FileKind::Image => picture(app, ui, id, ui.available_height().max(170.)),
        FileKind::Folder => {
            ui.label(format!(
                "В папке объектов: {}",
                app.data.list_folder(id).len()
            ));
        }
        FileKind::Binary => {
            ui.label("Двоичный файл · доступен экспорт");
        }
        FileKind::Text if preview => {
            ui.monospace(&app.data.files[i].content);
        }
        FileKind::Text => editor(app, ui, i),
    }
}
pub fn editor(app: &mut KarrentaApp, ui: &mut Ui, i: usize) {
    let f = &mut app.data.files[i];
    if ui
        .selectable_label(app.view.history, format!("История · {}", f.history.len()))
        .clicked()
    {
        app.view.history = !app.view.history
    }
    if app.view.history {
        let mut restore = None;
        if f.history.is_empty() {
            ui.label("Первая версия появится после правки.");
        }
        for v in f.history.iter().rev() {
            let at = chrono::DateTime::from_timestamp(v.at, 0)
                .map(|d| {
                    d.with_timezone(&chrono::Local)
                        .format("%d.%m %H:%M:%S")
                        .to_string()
                })
                .unwrap_or_default();
            if ui
                .button(format!("Вернуть · {at}"))
                .on_hover_text(v.text.chars().take(360).collect::<String>())
                .clicked()
            {
                restore = Some(v.text.clone())
            }
        }
        if let Some(old) = restore {
            f.edit(old, true);
            app.view.history = false;
            app.data.save()
        }
    } else {
        let mut text = f.content.clone();
        let resp = ui.add(
            TextEdit::multiline(&mut text)
                .id_salt(&f.id)
                .font(FontId::proportional(16.))
                .desired_width(f32::INFINITY)
                .desired_rows(9),
        );
        if resp.changed() {
            let fresh = app.view.last_edit.as_ref() != Some(&f.id);
            app.view.last_edit = Some(f.id.clone());
            f.edit(text, fresh);
            app.data.save()
        }
        if resp.lost_focus() {
            app.view.last_edit = None;
        }
    }
}
