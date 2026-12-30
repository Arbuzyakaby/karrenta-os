//! KarrentaOS 7.9 «Rust my Soul» — All 12 Native Rust GUI Applications (egui).

use crate::calc::{convert_unit, evaluate, format_programmer, AngleMode, CalcMode};
use crate::desktop::{AppId, KarrentaApp};
use crate::games::Dir;
use crate::i18n::LANGUAGES;
use crate::knfs::FileKind;
use crate::notes::{analyze_note, toggle_checkbox_line, Note};
use crate::soul::{SoulEngine, CODENAME, VERSION};
use crate::theme::{ACCENTS, WALLPAPERS};
use eframe::egui::{self, Color32, RichText, Stroke, Vec2};

pub fn draw_frog_button(app: &mut KarrentaApp, ui: &mut egui::Ui, size: f32) {
    if let Some(tex) = &app.textures.frog {
        let img = egui::Image::new(tex).fit_to_exact_size(Vec2::splat(size));
        let btn = egui::Button::image(img)
            .fill(Color32::from_rgb(0x11, 0x17, 0x23))
            .stroke(Stroke::new(2.0, Color32::from_rgb(0x3A, 0x3A, 0x3A)));
        if ui.add(btn).on_hover_text("Лягушка-мастер · Нажмите, чтобы погладить").clicked() {
            let (quote, rank, pets) = app.soul.pet_frog();
            app.push_toast(format!("{quote} ({pets} · {rank})"));
        }
    }
}

pub fn render_about(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    egui::ScrollArea::vertical().show(ui, |ui| {
        if let Some(banner) = &app.textures.banner {
            let w = ui.available_width().min(620.0);
            let h = w * (504.0 / 960.0);
            ui.add(egui::Image::new(banner).fit_to_exact_size(Vec2::new(w, h)));
            ui.add_space(10.0);
        }

        ui.horizontal(|ui| {
            ui.heading(RichText::new(format!("KarrentaOS {VERSION} — «{CODENAME}»")).strong());
        });
        ui.label("Эту псевдо-ОС разрабатывает небольшая команда разработчиков из Минска (Karrenta Nova Studios).");
        ui.add_space(8.0);

        // Soul strip with Frog Master + Send Love button
        egui::Frame::NONE
            .fill(if app.data.settings.dark { Color32::from_rgb(0x14, 0x14, 0x14) } else { Color32::from_rgb(0xF0, 0xF0, 0xF0) })
            .stroke(Stroke::new(2.0, accent))
            .inner_margin(10.0)
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    draw_frog_button(app, ui, 58.0);
                    ui.vertical(|ui| {
                        ui.label(RichText::new("ДУША 7.9 · ЛЯГУШКА-МАСТЕР").small().strong().color(accent));
                        let phrase = app.soul.phrase_for("about");
                        if ui.add(egui::Label::new(phrase).sense(egui::Sense::click())).on_hover_text("Нажмите для новой фразы").clicked() {
                            app.soul.next_phrase("about");
                        }
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            if ui.button(format!("♥ Послать тепло ({})", app.soul.love_count)).clicked() {
                                let (_, msg) = app.soul.send_love();
                                app.push_toast(msg.to_string());
                            }
                            ui.label(RichText::new(format!("Поглаживаний лягушки: {}", app.soul.frog_pets)).small());
                        });
                    });
                });
            });

        ui.add_space(10.0);
        ui.label(RichText::new("ХАРАКТЕРИСТИКИ 7.9").strong().color(accent));
        egui::Grid::new("about_specs").striped(true).num_columns(2).spacing([20.0, 6.0]).show(ui, |ui| {
            for (k, v) in [
                ("Версия", format!("{VERSION} ({CODENAME})")),
                ("Архитектура", "100% Pure Native Rust GUI (eframe / egui / resvg)".into()),
                ("Доля Web / JS / HTML", "0.0% (выпилено подчистую, без WebView2)".into()),
                ("Оформление", "Мозаика 7.9 (0px, 2px рамки, без теней)".into()),
                ("Шрифты", "Встроенные Karrenta Sans & Karrenta Mono (TTF)".into()),
                ("Банк души", format!("{} фраз в нативном Rust Soul Engine", SoulEngine::total_phrases())),
                ("Студия", "Karrenta Nova Studios · Минск".into()),
            ] {
                ui.label(RichText::new(k).strong());
                ui.label(v);
                ui.end_row();
            }
        });
    });
}

pub fn render_files(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal(|ui| {
        if ui.button("K: Домой").clicked() {
            app.files_folder = "home".into();
            app.files_selected = None;
        }
        ui.label(RichText::new(format!("Папка: /{}", app.files_folder)).monospace());
        ui.separator();
        ui.add(egui::TextEdit::singleline(&mut app.files_new_name).hint_text("Имя файла или папки").desired_width(150.0));
        if ui.button("+ Файл").clicked() && !app.files_new_name.trim().is_empty() {
            let name = app.files_new_name.trim().to_string();
            let folder = app.files_folder.clone();
            app.data.create_entry(&folder, &name, FileKind::Text, "");
            app.files_new_name.clear();
            app.data.save();
            app.push_toast(format!("Создан файл «{name}»"));
        }
        if ui.button("+ Папка").clicked() && !app.files_new_name.trim().is_empty() {
            let name = app.files_new_name.trim().to_string();
            let folder = app.files_folder.clone();
            app.data.create_entry(&folder, &name, FileKind::Folder, "");
            app.files_new_name.clear();
            app.data.save();
            app.push_toast(format!("Создана папка «{name}»"));
        }
    });
    ui.separator();

    let entries: Vec<_> = app.data.list_folder(&app.files_folder).into_iter().cloned().collect();
    ui.columns(2, |cols| {
        egui::ScrollArea::vertical().id_salt("files_list").show(&mut cols[0], |ui| {
            if entries.is_empty() {
                ui.vertical_centered(|ui| {
                    ui.add_space(16.0);
                    draw_frog_button(app, ui, 64.0);
                    ui.label("В этой папке пока тихо.");
                });
            }
            for f in &entries {
                let icon = match f.kind {
                    FileKind::Folder => "[DIR]",
                    FileKind::Text => "[TXT]",
                    FileKind::Image => "[SVG]",
                };
                let selected = app.files_selected.as_deref() == Some(&f.id);
                let label = format!("{icon} {}", f.name);
                ui.horizontal(|ui| {
                    if ui.selectable_label(selected, label).clicked() {
                        if f.kind == FileKind::Folder {
                            app.files_folder = f.id.clone();
                            app.files_selected = None;
                        } else {
                            app.files_selected = Some(f.id.clone());
                        }
                    }
                    if ui.small_button("×").on_hover_text("В корзину").clicked() {
                        app.data.soft_delete(&f.id);
                        app.data.save();
                        if app.files_selected.as_deref() == Some(&f.id) {
                            app.files_selected = None;
                        }
                        app.push_toast(format!("«{}» отправлен в Корзину", f.name));
                    }
                });
            }
        });

        cols[1].vertical(|ui| {
            if let Some(sel_id) = app.files_selected.clone() {
                if let Some(idx) = app.data.files.iter().position(|f| f.id == sel_id) {
                    let kind = app.data.files[idx].kind.clone();
                    let name = app.data.files[idx].name.clone();
                    let asset_key = app.data.files[idx].asset_key.clone();
                    ui.label(RichText::new(&name).strong().color(accent));
                    ui.separator();
                    match kind {
                        FileKind::Text => {
                            let resp = ui.add(
                                egui::TextEdit::multiline(&mut app.data.files[idx].content)
                                    .font(egui::TextStyle::Monospace)
                                    .desired_width(f32::INFINITY)
                                    .desired_rows(12),
                            );
                            if resp.changed() {
                                app.data.save();
                            }
                        }
                        FileKind::Image => {
                            let tex = match asset_key.as_deref() {
                                Some("frog") => app.textures.frog.as_ref(),
                                _ => app.textures.banner.as_ref(),
                            };
                            if let Some(t) = tex {
                                let w = ui.available_width().min(280.0);
                                let aspect = t.size_vec2().y / t.size_vec2().x.max(1.0);
                                ui.add(egui::Image::new(t).fit_to_exact_size(Vec2::new(w, w * aspect)));
                            }
                        }
                        FileKind::Folder => {}
                    }
                }
            } else {
                ui.label("Выберите файл для просмотра или редактирования.");
            }
        });
    });
}

pub fn render_notes(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal(|ui| {
        if ui.button("+ Новая заметка").clicked() {
            let id = format!("note_{}", chrono::Local::now().timestamp_nanos_opt().unwrap_or(0));
            app.data.notes.insert(
                0,
                Note {
                    id: id.clone(),
                    title: "Новая заметка".into(),
                    body: String::new(),
                    pinned: false,
                    updated_at: chrono::Local::now().timestamp(),
                },
            );
            app.notes_selected = id;
            app.data.save();
        }
        ui.selectable_value(&mut app.notes_preview, false, "Правка");
        ui.selectable_value(&mut app.notes_preview, true, "Чтение и чекбоксы");
        ui.separator();
        draw_frog_button(app, ui, 24.0);
        let whisper = app.soul.phrase_for("notes");
        if ui.add(egui::Label::new(RichText::new(whisper).small()).sense(egui::Sense::click())).clicked() {
            app.soul.next_phrase("notes");
        }
    });
    ui.separator();

    if app.notes_selected.is_empty() {
        if let Some(first) = app.data.notes.first() {
            app.notes_selected = first.id.clone();
        }
    }

    let mut delete_id: Option<String> = None;
    ui.columns(2, |cols| {
        egui::ScrollArea::vertical().id_salt("notes_sidebar").show(&mut cols[0], |ui| {
            for note in &app.data.notes {
                let active = app.notes_selected == note.id;
                let prefix = if note.pinned { "★ " } else { "" };
                ui.horizontal(|ui| {
                    if ui.selectable_label(active, format!("{prefix}{}", note.title)).clicked() {
                        app.notes_selected = note.id.clone();
                    }
                    if ui.small_button("×").clicked() {
                        delete_id = Some(note.id.clone());
                    }
                });
            }
        });

        cols[1].vertical(|ui| {
            if let Some(pos) = app.data.notes.iter().position(|n| n.id == app.notes_selected) {
                let mut changed = false;
                ui.horizontal(|ui| {
                    if ui.text_edit_singleline(&mut app.data.notes[pos].title).changed() {
                        changed = true;
                    }
                    if ui.button(if app.data.notes[pos].pinned { "Открепить" } else { "Закрепить" }).clicked() {
                        app.data.notes[pos].pinned = !app.data.notes[pos].pinned;
                        changed = true;
                    }
                });
                let metrics = analyze_note(&app.data.notes[pos].body);
                if app.notes_preview {
                    let body_clone = app.data.notes[pos].body.clone();
                    let mut toggled_line: Option<usize> = None;
                    egui::ScrollArea::vertical().id_salt("notes_read").max_height(260.0).show(ui, |ui| {
                        for (idx, line) in body_clone.lines().enumerate() {
                            let t = line.trim_start();
                            if t.starts_with("# ") {
                                ui.heading(RichText::new(&t[2..]).color(accent));
                            } else if t.starts_with("- [x]") || t.starts_with("- [X]") {
                                let mut checked = true;
                                if ui.checkbox(&mut checked, t[5..].trim()).changed() {
                                    toggled_line = Some(idx);
                                }
                            } else if t.starts_with("- [ ]") {
                                let mut checked = false;
                                if ui.checkbox(&mut checked, t[5..].trim()).changed() {
                                    toggled_line = Some(idx);
                                }
                            } else {
                                ui.label(line);
                            }
                        }
                    });
                    if let Some(line_idx) = toggled_line {
                        app.data.notes[pos].body = toggle_checkbox_line(&app.data.notes[pos].body, line_idx);
                        changed = true;
                    }
                } else if ui
                    .add(
                        egui::TextEdit::multiline(&mut app.data.notes[pos].body)
                            .desired_width(f32::INFINITY)
                            .desired_rows(12),
                    )
                    .changed()
                {
                    changed = true;
                }
                ui.separator();
                ui.label(
                    RichText::new(format!(
                        "{} слов · {} симв. · ~{} мин · чекбоксы: {}/{}",
                        metrics.words, metrics.chars, metrics.read_min, metrics.checks_done, metrics.checks_total
                    ))
                    .small()
                    .monospace(),
                );
                if changed {
                    app.data.notes[pos].updated_at = chrono::Local::now().timestamp();
                    app.data.save();
                }
            }
        });
    });

    if let Some(id) = delete_id {
        app.data.notes.retain(|n| n.id != id);
        app.notes_selected = app.data.notes.first().map(|n| n.id.clone()).unwrap_or_default();
        app.data.save();
    }
}

pub fn render_calculator(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal(|ui| {
        ui.selectable_value(&mut app.calc_mode, CalcMode::Standard, "Обычный");
        ui.selectable_value(&mut app.calc_mode, CalcMode::Scientific, "Научный");
        ui.selectable_value(&mut app.calc_mode, CalcMode::Programmer, "Программист");
        ui.selectable_value(&mut app.calc_mode, CalcMode::Converter, "Конвертер");
    });
    ui.separator();

    match app.calc_mode {
        CalcMode::Standard | CalcMode::Scientific => {
            ui.horizontal(|ui| {
                let enter = ui
                    .add(egui::TextEdit::singleline(&mut app.calc_expr).font(egui::TextStyle::Monospace).desired_width(240.0))
                    .lost_focus()
                    && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if app.calc_mode == CalcMode::Scientific {
                    if ui.button(if app.calc_angle == AngleMode::Deg { "DEG" } else { "RAD" }).clicked() {
                        app.calc_angle = if app.calc_angle == AngleMode::Deg { AngleMode::Rad } else { AngleMode::Deg };
                    }
                }
                if enter || ui.button("=").clicked() {
                    let ans = app.calc_result.parse::<f64>().unwrap_or(0.0);
                    match evaluate(&app.calc_expr, app.calc_angle, ans) {
                        Ok(res) => {
                            app.calc_tape.push(format!("{} = {res}", app.calc_expr));
                            if app.calc_tape.len() > 8 {
                                app.calc_tape.remove(0);
                            }
                            app.calc_result = res;
                        }
                        Err(err) => app.calc_result = err,
                    }
                }
                if ui.button("C").clicked() {
                    app.calc_expr.clear();
                    app.calc_result = "0".into();
                }
            });
            ui.heading(RichText::new(&app.calc_result).monospace().strong().size(28.0));
            if let Some(egg) = SoulEngine::calc_egg(&app.calc_result) {
                ui.label(RichText::new(egg).color(accent).small().monospace());
            }
            ui.add_space(6.0);
            let rows: &[&[&str]] = if app.calc_mode == CalcMode::Scientific {
                &[
                    &["sin(", "cos(", "tan(", "sqrt("],
                    &["pi", "e", "^", "!"],
                    &["7", "8", "9", "/"],
                    &["4", "5", "6", "*"],
                    &["1", "2", "3", "-"],
                    &["0", ".", "(", ")"],
                    &["+", "ans", "<-", "="],
                ]
            } else {
                &[
                    &["7", "8", "9", "/"],
                    &["4", "5", "6", "*"],
                    &["1", "2", "3", "-"],
                    &["0", ".", "<-", "+"],
                ]
            };
            for row in rows {
                ui.horizontal(|ui| {
                    for &key in *row {
                        if ui.add_sized([58.0, 32.0], egui::Button::new(key)).clicked() {
                            match key {
                                "<-" => {
                                    app.calc_expr.pop();
                                }
                                "=" => {
                                    let ans = app.calc_result.parse::<f64>().unwrap_or(0.0);
                                    if let Ok(r) = evaluate(&app.calc_expr, app.calc_angle, ans) {
                                        app.calc_result = r;
                                    }
                                }
                                _ => app.calc_expr.push_str(key),
                            }
                        }
                    }
                });
            }
            if !app.calc_tape.is_empty() {
                ui.separator();
                for item in app.calc_tape.iter().rev().take(4) {
                    ui.label(RichText::new(item).monospace().small());
                }
            }
        }
        CalcMode::Programmer => {
            ui.horizontal(|ui| {
                ui.label("DEC:");
                ui.add(egui::DragValue::new(&mut app.calc_prog));
            });
            let (hex, dec, oct, bin) = format_programmer(app.calc_prog);
            egui::Grid::new("prog_grid").num_columns(2).show(ui, |ui| {
                for (k, v) in [("HEX", hex), ("DEC", dec), ("OCT", oct), ("BIN", bin)] {
                    ui.label(RichText::new(k).strong().color(accent));
                    ui.label(RichText::new(v).monospace());
                    ui.end_row();
                }
            });
        }
        CalcMode::Converter => {
            let cats = ["Длина", "Масса", "Температура", "Данные"];
            let unit_names: &[&[&str]] = &[
                &["м", "км", "см", "мм", "миля"],
                &["кг", "г", "т", "фунт"],
                &["°C", "°F", "K"],
                &["Б", "КБ", "МБ", "ГБ"],
            ];
            ui.horizontal(|ui| {
                for (i, c) in cats.iter().enumerate() {
                    if ui.selectable_label(app.conv_cat == i, *c).clicked() {
                        app.conv_cat = i;
                        app.conv_from = 0;
                        app.conv_to = 1;
                    }
                }
            });
            let names = unit_names[app.conv_cat];
            ui.horizontal(|ui| {
                ui.add(egui::DragValue::new(&mut app.conv_val).speed(0.5));
                egui::ComboBox::from_id_salt("conv_from")
                    .selected_text(names[app.conv_from.min(names.len() - 1)])
                    .show_ui(ui, |ui| {
                        for (i, n) in names.iter().enumerate() {
                            ui.selectable_value(&mut app.conv_from, i, *n);
                        }
                    });
                ui.label("→");
                egui::ComboBox::from_id_salt("conv_to")
                    .selected_text(names[app.conv_to.min(names.len() - 1)])
                    .show_ui(ui, |ui| {
                        for (i, n) in names.iter().enumerate() {
                            ui.selectable_value(&mut app.conv_to, i, *n);
                        }
                    });
            });
            let res = convert_unit(app.conv_val, app.conv_cat, app.conv_from, app.conv_to);
            ui.heading(RichText::new(format!("{res:.4} {}", names[app.conv_to.min(names.len() - 1)])).monospace().color(accent));
        }
    }
}

pub fn render_terminal(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    egui::ScrollArea::vertical().stick_to_bottom(true).max_height(260.0).show(ui, |ui| {
        for line in &app.term_lines {
            ui.label(RichText::new(line).monospace());
        }
    });
    ui.separator();
    ui.horizontal(|ui| {
        ui.label(RichText::new(format!("rust@karrenta:/{}$", app.term_cwd)).monospace().color(accent));
        let resp = ui.add(
            egui::TextEdit::singleline(&mut app.term_input)
                .font(egui::TextStyle::Monospace)
                .desired_width(ui.available_width() - 60.0),
        );
        let run = (resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter))) || ui.button("Run").clicked();
        if run {
            let cmd = app.term_input.trim().to_string();
            app.term_input.clear();
            if !cmd.is_empty() {
                app.run_terminal_command(&cmd);
            }
            resp.request_focus();
        }
    });
}

pub fn render_settings(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let mut dirty = false;
    egui::ScrollArea::vertical().show(ui, |ui| {
        ui.label(RichText::new("ПРОФИЛЬ И ОФОРМЛЕНИЕ").strong().color(accent));
        ui.horizontal(|ui| {
            ui.label("Ваше имя:");
            if ui.text_edit_singleline(&mut app.data.settings.name).changed() {
                dirty = true;
            }
        });
        ui.horizontal(|ui| {
            ui.label("Тема:");
            if ui.selectable_label(!app.data.settings.dark, "Светлая · Бумага").clicked() {
                app.data.settings.dark = false;
                dirty = true;
            }
            if ui.selectable_label(app.data.settings.dark, "Тёмная · Zune Обсидиан").clicked() {
                app.data.settings.dark = true;
                dirty = true;
            }
        });
        ui.add_space(6.0);
        ui.label(RichText::new("ЦВЕТ АКЦЕНТА").strong().color(accent));
        ui.horizontal_wrapped(|ui| {
            for (i, (label, col)) in ACCENTS.iter().enumerate() {
                let selected = app.data.settings.accent_idx == i;
                let btn = egui::Button::new(RichText::new(*label).color(Color32::from_rgb(0x0A, 0x0A, 0x0A)))
                    .fill(*col)
                    .stroke(Stroke::new(if selected { 3.0 } else { 1.0 }, Color32::WHITE));
                if ui.add(btn).clicked() {
                    app.data.settings.accent_idx = i;
                    dirty = true;
                }
            }
        });
        ui.add_space(8.0);
        ui.label(RichText::new("ОБОИ РАБОЧЕГО СТОЛА").strong().color(accent));
        ui.horizontal_wrapped(|ui| {
            for (id, name) in WALLPAPERS {
                if ui.selectable_label(app.data.settings.wallpaper == *id, *name).clicked() {
                    app.data.settings.wallpaper = (*id).to_string();
                    dirty = true;
                }
            }
        });
        ui.add_space(8.0);
        ui.label(RichText::new("ЯЗЫК ИНТЕРФЕЙСА (11 ЯЗЫКОВ В RUST)").strong().color(accent));
        ui.horizontal_wrapped(|ui| {
            for (code, label) in LANGUAGES {
                if ui.selectable_label(app.data.settings.language == *code, *label).clicked() {
                    app.data.settings.language = (*code).to_string();
                    dirty = true;
                }
            }
        });
        ui.add_space(8.0);
        if ui.checkbox(&mut app.data.settings.show_desktop_frog, "Показывать Лягушку-мастера на рабочем столе").changed() {
            dirty = true;
        }
        ui.separator();
        ui.horizontal(|ui| {
            draw_frog_button(app, ui, 36.0);
            ui.label("Все настройки сохраняются нативно в %LOCALAPPDATA%\\KarrentaOS\\workspace-7.9.json");
        });
    });
    if dirty {
        app.data.save();
    }
}

pub fn render_tasks(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let total = app.data.tasks.len();
    let done = app.data.tasks.iter().filter(|t| t.done).count();
    let pct = if total == 0 { 1.0 } else { done as f32 / total as f32 };
    ui.add(egui::ProgressBar::new(pct).text(format!("Готово: {done} / {total}")).fill(accent));
    ui.add_space(6.0);

    ui.horizontal(|ui| {
        let enter = ui
            .add(egui::TextEdit::singleline(&mut app.task_draft).hint_text("Новая задача…").desired_width(240.0))
            .lost_focus()
            && ui.input(|i| i.key_pressed(egui::Key::Enter));
        if (enter || ui.button("Добавить").clicked()) && !app.task_draft.trim().is_empty() {
            let text = app.task_draft.trim().to_string();
            app.data.tasks.push(crate::knfs::TaskItem {
                id: format!("t_{}", chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)),
                text,
                done: false,
            });
            app.task_draft.clear();
            app.data.save();
        }
    });
    ui.separator();

    let mut remove_idx: Option<usize> = None;
    let mut dirty = false;
    for (i, t) in app.data.tasks.iter_mut().enumerate() {
        ui.horizontal(|ui| {
            if ui.checkbox(&mut t.done, &t.text).changed() {
                dirty = true;
            }
            if ui.small_button("×").clicked() {
                remove_idx = Some(i);
            }
        });
    }
    if let Some(i) = remove_idx {
        app.data.tasks.remove(i);
        dirty = true;
    }
    if dirty {
        app.data.save();
    }
}

pub fn render_focus(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let mins = app.focus_remaining / 60;
    let secs = app.focus_remaining % 60;
    ui.vertical_centered(|ui| {
        ui.heading(RichText::new(format!("{mins:02}:{secs:02}")).monospace().size(48.0).color(accent));
        let frac = 1.0 - (app.focus_remaining as f32 / app.focus_total.max(1) as f32);
        ui.add(egui::ProgressBar::new(frac).fill(accent));
        ui.add_space(8.0);
        ui.horizontal(|ui| {
            if ui.button(if app.focus_running { "Пауза" } else { "Старт" }).clicked() {
                app.focus_running = !app.focus_running;
            }
            if ui.button("25 мин").clicked() {
                app.focus_total = 25 * 60;
                app.focus_remaining = app.focus_total;
                app.focus_running = false;
            }
            if ui.button("5 мин").clicked() {
                app.focus_total = 5 * 60;
                app.focus_remaining = app.focus_total;
                app.focus_running = false;
            }
        });
        ui.add_space(10.0);
        let phrase = app.soul.phrase_for("focus");
        if ui.add(egui::Label::new(phrase).sense(egui::Sense::click())).clicked() {
            app.soul.next_phrase("focus");
        }
    });
}

pub fn render_games(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal(|ui| {
        ui.selectable_value(&mut app.games_tab, 0, "Змейка");
        ui.selectable_value(&mut app.games_tab, 1, "2048");
    });
    ui.separator();

    if app.games_tab == 0 {
        ui.horizontal(|ui| {
            ui.label(format!("Счёт: {} · Рекорд: {}", app.snake.score, app.data.snake_best));
            if ui.button("Новая партия").clicked() {
                app.snake = crate::games::SnakeGame::new();
            }
        });
        if ui.input(|i| i.key_pressed(egui::Key::ArrowUp) || i.key_pressed(egui::Key::W)) {
            app.snake.set_dir(Dir::Up);
        }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowDown) || i.key_pressed(egui::Key::S)) {
            app.snake.set_dir(Dir::Down);
        }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowLeft) || i.key_pressed(egui::Key::A)) {
            app.snake.set_dir(Dir::Left);
        }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowRight) || i.key_pressed(egui::Key::D)) {
            app.snake.set_dir(Dir::Right);
        }
        let cell = 18.0;
        let size = Vec2::new(app.snake.width as f32 * cell, app.snake.height as f32 * cell);
        let (rect, _) = ui.allocate_exact_size(size, egui::Sense::hover());
        let p = ui.painter();
        p.rect_filled(rect, 0.0, Color32::from_rgb(0x0D, 0x0D, 0x0D));
        p.rect_stroke(rect, 0.0, Stroke::new(2.0, Color32::from_rgb(0x3A, 0x3A, 0x3A)), egui::StrokeKind::Inside);
        let fx = rect.min.x + app.snake.food.0 as f32 * cell;
        let fy = rect.min.y + app.snake.food.1 as f32 * cell;
        p.rect_filled(egui::Rect::from_min_size(egui::pos2(fx + 2.0, fy + 2.0), Vec2::splat(cell - 4.0)), 0.0, accent);
        for (i, &(x, y)) in app.snake.body.iter().enumerate() {
            let col = if i == 0 { Color32::from_rgb(0x99, 0xE4, 0xA5) } else { Color32::from_rgb(0x45, 0x9B, 0x5E) };
            let r = egui::Rect::from_min_size(egui::pos2(rect.min.x + x as f32 * cell + 1.0, rect.min.y + y as f32 * cell + 1.0), Vec2::splat(cell - 2.0));
            p.rect_filled(r, 0.0, col);
        }
        if app.snake.over {
            ui.label(RichText::new("Партия окончена! Ещё раунд — и рекорд твой.").color(accent));
        }
    } else {
        ui.horizontal(|ui| {
            ui.label(format!("Счёт: {} · Рекорд: {}", app.g2048.score, app.data.g2048_best));
            if ui.button("Новая партия").clicked() {
                app.g2048 = crate::games::Game2048::new();
            }
        });
        let mut mv = None;
        if ui.input(|i| i.key_pressed(egui::Key::ArrowLeft)) { mv = Some(Dir::Left); }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowRight)) { mv = Some(Dir::Right); }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowUp)) { mv = Some(Dir::Up); }
        if ui.input(|i| i.key_pressed(egui::Key::ArrowDown)) { mv = Some(Dir::Down); }
        if let Some(d) = mv {
            app.g2048.move_dir(d);
            if app.g2048.score > app.data.g2048_best {
                app.data.g2048_best = app.g2048.score;
                app.data.save();
            }
        }
        egui::Grid::new("g2048_grid").spacing([6.0, 6.0]).show(ui, |ui| {
            for r in 0..4 {
                for c in 0..4 {
                    let v = app.g2048.grid[r][c];
                    let fill = match v {
                        0 => Color32::from_rgb(0x1C, 0x1C, 0x1C),
                        2 => Color32::from_rgb(0x2E, 0x2E, 0x2E),
                        4 => Color32::from_rgb(0x40, 0x40, 0x40),
                        8 => Color32::from_rgb(0xEA, 0x58, 0x0C),
                        16 | 32 => accent,
                        _ => Color32::from_rgb(0x16, 0xA3, 0x4A),
                    };
                    let text = if v == 0 { String::new() } else { v.to_string() };
                    ui.add_sized([62.0, 52.0], egui::Button::new(RichText::new(text).strong().size(18.0)).fill(fill));
                }
                ui.end_row();
            }
        });
    }
}

pub fn render_gallery(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    ui.horizontal(|ui| {
        if ui.selectable_label(app.gallery_idx == 0, "Лягушка-мастер.svg").clicked() {
            app.gallery_idx = 0;
        }
        if ui.selectable_label(app.gallery_idx == 1, "Rust my Soul 7.9.svg").clicked() {
            app.gallery_idx = 1;
        }
    });
    ui.separator();
    ui.vertical_centered(|ui| {
        if app.gallery_idx == 0 {
            if let Some(tex) = &app.textures.frog {
                ui.add(egui::Image::new(tex).fit_to_exact_size(Vec2::splat(300.0)));
                ui.label("Лягушка-мастер · Нативный векторный рендер resvg (Rust)");
            }
        } else if let Some(tex) = &app.textures.banner {
            ui.add(egui::Image::new(tex).fit_to_exact_size(Vec2::new(480.0, 252.0)));
            ui.label("KarrentaOS 7.9 «Rust my Soul» · Брендбук Мозаики 7.9");
        }
    });
}

pub fn render_trash(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let deleted: Vec<_> = app.data.list_trash().into_iter().cloned().collect();
    if deleted.is_empty() {
        ui.vertical_centered(|ui| {
            ui.add_space(18.0);
            draw_frog_button(app, ui, 84.0);
            ui.add_space(8.0);
            ui.heading("Корзина пуста");
            let phrase = app.soul.phrase_for("trash");
            if ui.add(egui::Label::new(phrase).sense(egui::Sense::click())).clicked() {
                app.soul.next_phrase("trash");
            }
        });
        return;
    }
    ui.horizontal(|ui| {
        ui.label(format!("Объектов в корзине: {}", deleted.len()));
        if ui.button("Очистить корзину").clicked() {
            app.data.empty_trash();
            app.data.save();
            app.push_toast("Корзина очищена".into());
        }
    });
    ui.separator();
    for f in &deleted {
        ui.horizontal(|ui| {
            ui.label(&f.name);
            if ui.button("Вернуть").clicked() {
                app.data.restore(&f.id);
                app.data.save();
                app.push_toast(format!("Восстановлен «{}»", f.name));
            }
        });
    }
}

pub fn render_telemetry(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let cpu = app.sys.global_cpu_usage();
    let total_mem = app.sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_mem = app.sys.used_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let mem_pct = if total_mem > 0.0 { (used_mem / total_mem) as f32 } else { 0.0 };

    ui.label(RichText::new("НАТИВНАЯ ТЕЛЕМЕТРИЯ RUST (sysinfo)").strong().color(accent));
    ui.add_space(6.0);
    ui.label(format!("CPU: {cpu:.1}% ({} потоков)", app.sys.cpus().len()));
    ui.add(egui::ProgressBar::new((cpu / 100.0).clamp(0.0, 1.0)).fill(accent));
    ui.add_space(6.0);
    ui.label(format!("RAM: {used_mem:.2} / {total_mem:.2} ГБ"));
    ui.add(egui::ProgressBar::new(mem_pct.clamp(0.0, 1.0)).fill(accent));
    ui.add_space(6.0);
    ui.label(format!("Открыто окон: {}", app.open_windows.len()));
    ui.label(format!("Движок GUI: 100% Native Rust (eframe/glow) · WebView2: НЕТ"));
}

pub fn open_app_window(app: &mut KarrentaApp, ctx: &egui::Context, id: AppId) {
    let title = app.app_title(id).to_string();
    let mut is_open = true;
    let default_size = match id {
        AppId::About => [660.0, 520.0],
        AppId::Files | AppId::Notes => [640.0, 420.0],
        AppId::Terminal => [580.0, 360.0],
        AppId::Gallery => [520.0, 390.0],
        AppId::Calculator => [360.0, 420.0],
        AppId::Games => [350.0, 380.0],
        _ => [460.0, 360.0],
    };

    egui::Window::new(title)
        .id(egui::Id::new(format!("kos_win_{id:?}")))
        .open(&mut is_open)
        .default_size(default_size)
        .resizable(true)
        .show(ctx, |ui| match id {
            AppId::About => render_about(app, ui),
            AppId::Files => render_files(app, ui),
            AppId::Notes => render_notes(app, ui),
            AppId::Calculator => render_calculator(app, ui),
            AppId::Terminal => render_terminal(app, ui),
            AppId::Settings => render_settings(app, ui),
            AppId::Tasks => render_tasks(app, ui),
            AppId::Focus => render_focus(app, ui),
            AppId::Games => render_games(app, ui),
            AppId::Gallery => render_gallery(app, ui),
            AppId::Trash => render_trash(app, ui),
            AppId::Telemetry => render_telemetry(app, ui),
        });

    if !is_open {
        app.open_windows.retain(|&w| w != id);
    }
}
