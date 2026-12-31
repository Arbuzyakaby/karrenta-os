use crate::{
    desktop::{AppId, KarrentaApp, View},
    knfs::{FileKind, WorkspaceData},
    theme::{icon, ACCENTS},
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
fn picture(app: &mut KarrentaApp, ui: &mut Ui, id: &str, max: f32) {
    let Some(f) = app.data.entry(id) else { return };
    if !app.preview_cache.contains_key(id) {
        let t = match f.asset_key.as_deref() {
            Some("frog") => app.textures.frog.clone(),
            Some("legacy-frog") => {
                crate::theme::rasterize_svg(include_bytes!("../assets/frog-7.9.svg"), 384, 384)
                    .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR))
            }
            Some("banner") if f.id == "banner-79" => {
                crate::theme::rasterize_svg(include_bytes!("../assets/banner-7.9.svg"), 960, 504)
                    .map(|im| ui.ctx().load_texture(id, im, TextureOptions::LINEAR))
            }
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
            if app.preview_cache.len() >= 8 {
                app.preview_cache.clear()
            }
            app.preview_cache.insert(id.into(), t);
        }
    }
    if let Some(t) = app.preview_cache.get(id) {
        let size = t.size_vec2();
        let factor = (max / size.y).min(ui.available_width() / size.x).min(1.);
        ui.add(Image::new(t).fit_to_exact_size(size * factor));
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
    ui.horizontal_wrapped(|ui| {
        for (id, name) in list {
            ui.selectable_value(&mut app.view.gallery_id, id, name);
        }
    });
    ui.separator();
    let id = app.view.gallery_id.clone();
    ui.vertical_centered(|ui| picture(app, ui, &id, ui.available_height().max(280.) - 8.));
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
    let a = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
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
        if ui.button("Импорт").clicked() {
            if let Some(paths) = rfd::FileDialog::new().pick_files() {
                for p in paths {
                    match app.data.import(&p, &folder) {
                        Ok(id) => select(app, id),
                        Err(e) => app.push_toast(e),
                    }
                }
            }
        }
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
    ui.horizontal_wrapped(|ui| {
        let home = ui.button("K: /");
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
                app.data.save()
            }
        }
    });
    ui.separator();
    let list: Vec<_> = app
        .data
        .files
        .iter()
        .filter(|f| {
            app.data.live(&f.id)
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
            ui.available_width() * 0.39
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
                        ui.label("Пусто. Перетащите сюда файл.");
                    }
                    for (id, name, k, tag) in list {
                        let (r, resp) = ui.allocate_exact_size(
                            vec2(ui.available_width(), 35.),
                            Sense::click_and_drag(),
                        );
                        let resp = resp
                            .on_hover_cursor(CursorIcon::PointingHand)
                            .on_hover_text(&name);
                        if resp.hovered() || app.view.files_selected.as_ref() == Some(&id) {
                            ui.painter()
                                .rect_filled(r, 0., ui.visuals().widgets.hovered.bg_fill);
                        }
                        let ink = ui.visuals().text_color();
                        let color = tag.map(|t| ACCENTS[t % ACCENTS.len()].1).unwrap_or(a);
                        icon(
                            ui.painter(),
                            Rect::from_center_size(
                                r.left_center() + vec2(17., 0.),
                                Vec2::splat(21.),
                            ),
                            match k {
                                FileKind::Folder => "files",
                                FileKind::Image => "gallery",
                                _ => "notes",
                            },
                            ink,
                            color,
                        );
                        if tag.is_some() {
                            ui.painter().rect_filled(
                                Rect::from_min_size(r.min, vec2(4., 35.)),
                                0.,
                                color,
                            );
                        }
                        ui.painter()
                            .with_clip_rect(ui.clip_rect().intersect(r))
                            .text(
                                r.left_center() + vec2(36., 0.),
                                Align2::LEFT_CENTER,
                                name,
                                FontId::proportional(14.),
                                ink,
                            );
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
                            open(
                                app,
                                &id,
                                if k == FileKind::Image {
                                    AppId::Gallery
                                } else {
                                    AppId::Notes
                                },
                            )
                        }
                    }
                });
            drop_target(app, &zone, AppId::Files, Some(&folder));
        });
        ui.separator();
        ui.vertical(|right| {
            if let Some(id) = app.view.files_selected.clone() {
                detail(app, right, &id, false)
            } else {
                right.heading("KNFS 3.0");
                right.label(
                    "Двойной щелчок открывает папку или файл. Пробел включает быстрый просмотр.",
                );
                right.separator();
                right.label(
                    "Перетащите файл на вкладку, в папку или в окно Блокнота, Галереи или Корзины.",
                );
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
                .font(TextStyle::Monospace)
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
