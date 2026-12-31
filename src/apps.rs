//! KarrentaOS 8.2 «I Kissed Lstick» — Native Rust GUI Applications (egui · Neubrutalism).

use crate::agent::{render_agent_panel, AgentSource};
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
    frog_button(app, ui, size, true);
}

fn frog_button(app: &mut KarrentaApp, ui: &mut egui::Ui, size: f32, framed: bool) {
    if let Some(tex) = &app.textures.frog {
        let img = egui::Image::new(tex).fit_to_exact_size(Vec2::splat(size));
        let btn = egui::Button::image(img);
        let btn = if framed {
            btn.fill(Color32::from_rgb(0x11, 0x17, 0x23))
                .stroke(Stroke::new(2.0_f32, Color32::from_rgb(0x3A, 0x3A, 0x3A)))
        } else {
            btn.fill(Color32::TRANSPARENT).stroke(Stroke::NONE)
        };
        if ui
            .add(btn)
            .on_hover_text("Лягушка-мастер · Нажмите, чтобы погладить")
            .clicked()
        {
            app.pet();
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
        ui.label("Karrenta Nova Studios · Минск");
        ui.add_space(8.0);

        // Soul strip with Frog Master + Send Love button
        egui::Frame::NONE
            .fill(if app.data.settings.dark {
                Color32::from_rgb(0x14, 0x14, 0x14)
            } else {
                Color32::from_rgb(0xF0, 0xF0, 0xF0)
            })
            .stroke(Stroke::new(2.0_f32, accent))
            .inner_margin(10.0)
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    draw_frog_button(app, ui, 58.0);
                    ui.vertical(|ui| {
                        ui.label(
                            RichText::new("Лягушка-мастер 2.0")
                                .small()
                                .strong()
                                .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
                        );
                        let phrase = app.soul.phrase_for("about");
                        if ui
                            .add(egui::Label::new(phrase).sense(egui::Sense::click()))
                            .on_hover_text("Нажмите для новой фразы")
                            .clicked()
                        {
                            app.soul.next_phrase("about");
                        }
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            if ui
                                .button(format!("♥ Послать тепло ({})", app.soul.love_count))
                                .clicked()
                            {
                                let (_, msg) = app.soul.send_love();
                                app.push_toast(msg.to_string());
                            }
                            ui.label(
                                RichText::new(format!(
                                    "Поглаживаний лягушки: {}",
                                    app.soul.frog_pets
                                ))
                                .small(),
                            );
                        });
                    });
                });
            });

        ui.add_space(10.0);
        ui.label(
            RichText::new("Система")
                .strong()
                .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
        );
        egui::Grid::new("about_specs")
            .striped(true)
            .num_columns(2)
            .spacing([20.0, 6.0])
            .show(ui, |ui| {
                for (k, v) in [
                    ("Версия", format!("{VERSION} ({CODENAME})")),
                    (
                        "Архитектура",
                        "100% Pure Native Rust GUI (eframe / egui / resvg)".into(),
                    ),
                    ("Доля Web / JS / HTML", "0%".into()),
                    (
                        "Оформление",
                        "Мозаика 8.2 · Neubrutalism (3px рамки, жёсткие тени)".into(),
                    ),
                    (
                        "Пакеты и оболочка",
                        "KPM 1.0 · krsh 4.0 (TTY-режим) · Агент «Искра» (SYNC)".into(),
                    ),
                    (
                        "Шрифты",
                        "Встроенные Karrenta Sans & Karrenta Mono (TTF)".into(),
                    ),
                    (
                        "Банк души",
                        format!(
                            "{} фраз в нативном Rust Soul Engine",
                            SoulEngine::total_phrases()
                        ),
                    ),
                    ("Студия", "Karrenta Nova Studios · Минск".into()),
                ] {
                    ui.label(RichText::new(k).strong());
                    ui.label(v);
                    ui.end_row();
                }
            });
    });
}

pub fn render_notes(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    if let Some(id) = app.view.linked.clone() {
        ui.horizontal_wrapped(|ui| {
            if ui.button("К заметкам").clicked() {
                app.view.linked = None;
                app.view.history = false;
            }
            ui.heading(app.data.folder_name(&id));
            ui.small("KNFS 3.0");
        });
        ui.separator();
        if let Some(i) = app
            .data
            .files
            .iter()
            .position(|f| f.id == id && f.kind == FileKind::Text && app.data.live(&id))
        {
            crate::files::editor(app, ui, i)
        } else {
            ui.label("Файл перемещён в корзину или удалён.");
        }
        return;
    }
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal_wrapped(|ui| {
        if crate::canvas::sticker_button(ui, "+ Новая заметка", AppId::Notes, -0.047).clicked()
        {
            let id = format!(
                "note_{}",
                chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
            );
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
            app.view.notes_preview = false;
            app.view.filter.clear();
            app.view.notes_selected = id;
            app.data.save();
        }
        ui.selectable_value(&mut app.view.notes_preview, false, "Правка");
        ui.selectable_value(&mut app.view.notes_preview, true, "Чтение");
        if ui
            .selectable_label(app.view.agent_panel, "Агент")
            .on_hover_text("Синхронизируемый агент с контекстом заметки")
            .clicked()
        {
            app.view.agent_panel = !app.view.agent_panel;
        }
        ui.separator();
        frog_button(app, ui, 24.0, ui.visuals().dark_mode);
        if ui.max_rect().width() < 725. {
            return;
        }
        let whisper = app.soul.phrase_for("notes");
        if ui
            .add(
                egui::Label::new(RichText::new(whisper).small())
                    .truncate()
                    .sense(egui::Sense::click()),
            )
            .clicked()
        {
            app.soul.next_phrase("notes");
        }
    });
    ui.separator();

    if !app
        .data
        .notes
        .iter()
        .any(|n| n.id == app.view.notes_selected)
    {
        if let Some(first) = app.data.notes.first() {
            app.view.notes_selected = first.id.clone();
            app.view.notes_preview = !first.body.is_empty();
        }
    }

    let mut delete_id: Option<String> = None;
    if let Some(id) = app.view.note_remove.clone() {
        ui.horizontal_wrapped(|ui| {
            if let Some(n) = app.data.notes.iter().find(|n| n.id == id) {
                ui.label(format!("Удалить «{}»?", n.title));
            }
            if ui.button("Удалить").clicked() {
                delete_id = Some(id);
                app.view.note_remove = None;
            }
            if ui.button("Отмена").clicked() {
                app.view.note_remove = None;
            }
        });
    }
    let narrow = ui.available_width() < 520.;
    if narrow {
        ui.horizontal_wrapped(|ui| {
            let title = app
                .data
                .notes
                .iter()
                .find(|n| n.id == app.view.notes_selected)
                .map(|n| n.title.clone())
                .unwrap_or("Заметки".into());
            egui::ComboBox::from_id_salt("notebook")
                .width(208.)
                .selected_text(title)
                .show_ui(ui, |ui| {
                    for n in &app.data.notes {
                        ui.selectable_value(&mut app.view.notes_selected, n.id.clone(), &n.title);
                    }
                });
            if !app.data.notes.is_empty() && ui.button("Удалить").clicked() {
                app.view.note_remove = Some(app.view.notes_selected.clone());
            }
        });
    }
    ui.horizontal_top(|ui| {
        if !narrow {
            let width = (ui.available_width() * 0.30).clamp(156., 246.);
            ui.allocate_ui_with_layout(
                egui::vec2(width, ui.available_height().max(220.)),
                egui::Layout::top_down(egui::Align::Min),
                |ui| {
                    egui::ScrollArea::vertical()
                        .id_salt("notes_sidebar")
                        .show(ui, |ui| {
                            ui.add(
                                egui::TextEdit::singleline(&mut app.view.filter)
                                    .hint_text("Найти заметку")
                                    .desired_width(f32::INFINITY),
                            );
                            let q = app.view.filter.trim().to_lowercase();
                            let mut notes: Vec<_> = app
                                .data
                                .notes
                                .iter()
                                .filter(|n| {
                                    q.is_empty()
                                        || n.title.to_lowercase().contains(&q)
                                        || n.body.to_lowercase().contains(&q)
                                })
                                .collect();
                            notes.sort_by_key(|n| (!n.pinned, std::cmp::Reverse(n.updated_at)));
                            if notes.is_empty() {
                                ui.weak("Нет заметок");
                            }
                            for note in notes {
                                let label = if note.title.is_empty() {
                                    "Без названия"
                                } else {
                                    &note.title
                                };
                                let subtitle = note
                                    .body
                                    .lines()
                                    .find(|l| !l.trim().is_empty())
                                    .unwrap_or("Пустая заметка")
                                    .trim_start_matches("# ")
                                    .chars()
                                    .take(40)
                                    .collect::<String>();
                                let title = if note.pinned {
                                    format!("★ {label}")
                                } else {
                                    label.into()
                                };
                                let resp = crate::panels::nav(
                                    ui,
                                    AppId::Notes,
                                    &title,
                                    &subtitle,
                                    app.view.notes_selected == note.id,
                                );
                                if resp.clicked() {
                                    app.view.notes_selected = note.id.clone();
                                }
                                resp.context_menu(|ui| {
                                    if ui.button("Удалить заметку").clicked() {
                                        app.view.note_remove = Some(note.id.clone());
                                        ui.close_menu();
                                    }
                                });
                            }
                            if !app.data.notes.is_empty() && ui.button("Удалить текущую").clicked()
                            {
                                app.view.note_remove = Some(app.view.notes_selected.clone());
                            }
                        });
                },
            );
            ui.separator();
        }
        ui.vertical(|ui| {
            if let Some(pos) = app
                .data
                .notes
                .iter()
                .position(|n| n.id == app.view.notes_selected)
            {
                let mut changed = false;
                ui.horizontal(|ui| {
                    if ui
                        .add(
                            egui::TextEdit::singleline(&mut app.data.notes[pos].title)
                                .font(crate::panels::display(22.))
                                .frame(false)
                                .hint_text("Заголовок")
                                .desired_width((ui.available_width() - 120.).max(95.)),
                        )
                        .changed()
                    {
                        changed = true;
                    }
                    if ui
                        .button(if app.data.notes[pos].pinned {
                            "Открепить"
                        } else {
                            "Закрепить"
                        })
                        .clicked()
                    {
                        app.data.notes[pos].pinned = !app.data.notes[pos].pinned;
                        changed = true;
                    }
                });
                let metrics = analyze_note(&app.data.notes[pos].body);
                if app.view.notes_preview {
                    let body_clone = app.data.notes[pos].body.clone();
                    let mut toggled_line: Option<usize> = None;
                    let read_h = (ui.available_height() - 48.0).max(200.0);
                    egui::ScrollArea::vertical()
                        .id_salt("notes_read")
                        .max_height(read_h)
                        .show(ui, |ui| {
                            for (idx, line) in body_clone.lines().enumerate() {
                                let t = line.trim_start();
                                if let Some(heading) = t.strip_prefix("# ") {
                                    ui.heading(RichText::new(heading).color(
                                        crate::theme::accent_ink(accent, app.data.settings.dark),
                                    ));
                                } else if let Some(rest) =
                                    t.strip_prefix("- [x]").or_else(|| t.strip_prefix("- [X]"))
                                {
                                    let mut checked = true;
                                    if ui.checkbox(&mut checked, rest.trim()).changed() {
                                        toggled_line = Some(idx);
                                    }
                                } else if let Some(rest) = t.strip_prefix("- [ ]") {
                                    let mut checked = false;
                                    if ui.checkbox(&mut checked, rest.trim()).changed() {
                                        toggled_line = Some(idx);
                                    }
                                } else if let Some(rest) = t.strip_prefix('☑') {
                                    let mut checked = true;
                                    if ui.checkbox(&mut checked, rest.trim()).changed() {
                                        toggled_line = Some(idx);
                                    }
                                } else if let Some(rest) = t.strip_prefix('☐') {
                                    let mut checked = false;
                                    if ui.checkbox(&mut checked, rest.trim()).changed() {
                                        toggled_line = Some(idx);
                                    }
                                } else {
                                    if line.is_empty() {
                                        ui.add_space(4.);
                                    } else {
                                        ui.label(line);
                                    }
                                }
                            }
                        });
                    if let Some(line_idx) = toggled_line {
                        app.data.notes[pos].body =
                            toggle_checkbox_line(&app.data.notes[pos].body, line_idx);
                        changed = true;
                    }
                } else if ui
                    .add(
                        egui::TextEdit::multiline(&mut app.data.notes[pos].body)
                            .font(egui::FontId::proportional(16.))
                            .frame(false)
                            .hint_text("Начните писать…")
                            .id_salt(&app.view.notes_selected)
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
                        metrics.words,
                        metrics.chars,
                        metrics.read_min,
                        metrics.checks_done,
                        metrics.checks_total
                    ))
                    .small(),
                );
                if changed {
                    app.data.notes[pos].updated_at = chrono::Local::now().timestamp();
                    app.data.save();
                }
            }
        });
    });

    if app.view.agent_panel {
        ui.separator();
        render_agent_panel(app, ui, AgentSource::Notes, true);
    }

    if let Some(id) = delete_id {
        app.data.notes.retain(|n| n.id != id);
        app.view.notes_selected = app
            .data
            .notes
            .first()
            .map(|n| n.id.clone())
            .unwrap_or_default();
        app.data.save();
    }
}

pub fn render_calculator(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut app.view.calc_mode, CalcMode::Standard, "Обычный");
        ui.selectable_value(&mut app.view.calc_mode, CalcMode::Scientific, "Научный");
        ui.selectable_value(&mut app.view.calc_mode, CalcMode::Programmer, "Программист");
        ui.selectable_value(&mut app.view.calc_mode, CalcMode::Converter, "Конвертер");
    });
    ui.separator();

    match app.view.calc_mode {
        CalcMode::Standard | CalcMode::Scientific => {
            ui.horizontal_wrapped(|ui| {
                let enter = ui
                    .add(
                        egui::TextEdit::singleline(&mut app.view.calc_expr)
                            .font(egui::TextStyle::Monospace)
                            .desired_width((ui.available_width() - 128.).clamp(128., 390.)),
                    )
                    .lost_focus()
                    && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if app.view.calc_mode == CalcMode::Scientific
                    && ui
                        .button(if app.view.calc_angle == AngleMode::Deg {
                            "DEG"
                        } else {
                            "RAD"
                        })
                        .clicked()
                {
                    app.view.calc_angle = if app.view.calc_angle == AngleMode::Deg {
                        AngleMode::Rad
                    } else {
                        AngleMode::Deg
                    };
                }
                if enter || ui.button("=").clicked() {
                    let ans = app.view.calc_result.parse::<f64>().unwrap_or(0.0);
                    match evaluate(&app.view.calc_expr, app.view.calc_angle, ans) {
                        Ok(res) => {
                            if !app.view.calc_expr.trim().is_empty() {
                                app.view
                                    .calc_tape
                                    .push(format!("{} = {res}", app.view.calc_expr));
                                if app.view.calc_tape.len() > 8 {
                                    app.view.calc_tape.remove(0);
                                }
                            }
                            app.view.calc_result = res;
                        }
                        Err(err) => app.view.calc_result = err,
                    }
                }
                if ui.button("C").clicked() {
                    app.view.calc_expr.clear();
                    app.view.calc_result = "0".into();
                }
            });
            ui.allocate_ui_with_layout(
                egui::vec2(ui.available_width(), 40.),
                egui::Layout::right_to_left(egui::Align::Center),
                |ui| {
                    ui.add(
                        egui::Label::new(
                            RichText::new(&app.view.calc_result)
                                .monospace()
                                .strong()
                                .size(28.0),
                        )
                        .wrap(),
                    );
                },
            );
            if let Some(egg) = SoulEngine::calc_egg(&app.view.calc_result) {
                ui.label(
                    RichText::new(egg)
                        .color(crate::theme::accent_ink(accent, app.data.settings.dark))
                        .small()
                        .monospace(),
                );
            }
            ui.add_space(6.0);
            let key_width = (ui.available_width() - 24.) / 4.;
            let rows: &[&[&str]] = if app.view.calc_mode == CalcMode::Scientific {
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
                        if ui
                            .add_sized(
                                [
                                    key_width,
                                    if app.view.calc_mode == CalcMode::Scientific {
                                        31.
                                    } else {
                                        46.
                                    },
                                ],
                                egui::Button::new(
                                    RichText::new(match key {
                                        "*" => "×",
                                        "/" => "÷",
                                        "<-" => "←",
                                        _ => key,
                                    })
                                    .size(19.)
                                    .color(
                                        if matches!(key, "+" | "-" | "*" | "/" | "=") {
                                            crate::theme::on_accent(crate::canvas::pigment(
                                                AppId::Calculator,
                                            ))
                                        } else {
                                            ui.visuals().text_color()
                                        },
                                    ),
                                )
                                .fill(
                                    if matches!(key, "+" | "-" | "*" | "/" | "=") {
                                        crate::canvas::pigment(AppId::Calculator)
                                    } else {
                                        ui.visuals().panel_fill
                                    },
                                ),
                            )
                            .clicked()
                        {
                            match key {
                                "<-" => {
                                    app.view.calc_expr.pop();
                                }
                                "=" => {
                                    let ans = app.view.calc_result.parse::<f64>().unwrap_or(0.0);
                                    match evaluate(&app.view.calc_expr, app.view.calc_angle, ans) {
                                        Ok(res) => {
                                            if !app.view.calc_expr.trim().is_empty() {
                                                app.view.calc_tape.push(format!(
                                                    "{} = {res}",
                                                    app.view.calc_expr
                                                ));
                                                if app.view.calc_tape.len() > 8 {
                                                    app.view.calc_tape.remove(0);
                                                }
                                            }
                                            app.view.calc_result = res;
                                        }
                                        Err(err) => app.view.calc_result = err,
                                    }
                                }
                                _ => app.view.calc_expr.push_str(key),
                            }
                        }
                    }
                });
            }
            if !app.view.calc_tape.is_empty() {
                ui.separator();
                for item in app.view.calc_tape.iter().rev().take(4) {
                    ui.label(RichText::new(item).monospace().small());
                }
            }
        }
        CalcMode::Programmer => {
            ui.horizontal(|ui| {
                ui.label("DEC:");
                ui.add(egui::DragValue::new(&mut app.view.calc_prog));
            });
            let (hex, dec, oct, bin) = format_programmer(app.view.calc_prog);
            egui::Grid::new("prog_grid").num_columns(2).show(ui, |ui| {
                for (k, v) in [("HEX", hex), ("DEC", dec), ("OCT", oct), ("BIN", bin)] {
                    ui.label(
                        RichText::new(k)
                            .strong()
                            .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
                    );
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
            ui.horizontal_wrapped(|ui| {
                for (i, c) in cats.iter().enumerate() {
                    if ui.selectable_label(app.view.conv_cat == i, *c).clicked() {
                        app.view.conv_cat = i;
                        app.view.conv_from = 0;
                        app.view.conv_to = 1;
                    }
                }
            });
            let names = unit_names[app.view.conv_cat];
            ui.horizontal_wrapped(|ui| {
                ui.add(egui::DragValue::new(&mut app.view.conv_val).speed(0.5));
                egui::ComboBox::from_id_salt("conv_from")
                    .selected_text(names[app.view.conv_from.min(names.len() - 1)])
                    .show_ui(ui, |ui| {
                        for (i, n) in names.iter().enumerate() {
                            ui.selectable_value(&mut app.view.conv_from, i, *n);
                        }
                    });
                ui.label("→");
                egui::ComboBox::from_id_salt("conv_to")
                    .selected_text(names[app.view.conv_to.min(names.len() - 1)])
                    .show_ui(ui, |ui| {
                        for (i, n) in names.iter().enumerate() {
                            ui.selectable_value(&mut app.view.conv_to, i, *n);
                        }
                    });
            });
            let res = convert_unit(
                app.view.conv_val,
                app.view.conv_cat,
                app.view.conv_from,
                app.view.conv_to,
            );
            ui.heading(
                RichText::new(format!(
                    "{res:.4} {}",
                    names[app.view.conv_to.min(names.len() - 1)]
                ))
                .monospace()
                .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
            );
        }
    }
}

pub fn render_terminal(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal_wrapped(|ui| {
        ui.label(
            RichText::new("krsh 4.0")
                .monospace()
                .strong()
                .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
        );
        if ui.small_button("help").clicked() {
            app.run_terminal_command("help");
        }
        if ui.small_button("kpm list").clicked() {
            app.run_terminal_command("kpm list");
        }
        if ui
            .small_button("Только TTY (gui off)")
            .on_hover_text("Полностью отключить GUI и оставить только терминал")
            .clicked()
        {
            app.run_terminal_command("gui off");
        }
        if ui
            .selectable_label(app.view.agent_panel, "Агент")
            .on_hover_text("Синхронизируемый агент в терминале")
            .clicked()
        {
            app.view.agent_panel = !app.view.agent_panel;
        }
    });
    ui.separator();
    let feed_h = if app.view.agent_panel {
        (ui.available_height() * 0.44).max(140.0)
    } else {
        (ui.available_height() - 48.0).max(180.0)
    };
    egui::ScrollArea::vertical()
        .id_salt("term_output")
        .stick_to_bottom(true)
        .max_height(feed_h)
        .show(ui, |ui| {
            for line in &app.view.term_lines {
                ui.label(RichText::new(line).monospace());
            }
        });
    ui.separator();
    ui.horizontal(|ui| {
        ui.label(
            RichText::new(format!(
                "krsh /{} $",
                app.data.folder_name(&app.view.term_cwd)
            ))
            .monospace()
            .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
        );
        let resp = ui.add(
            egui::TextEdit::singleline(&mut app.view.term_input)
                .font(egui::TextStyle::Monospace)
                .desired_width((ui.available_width() - 65.0).max(130.)),
        );
        if resp.has_focus() {
            if ui.input(|i| i.key_pressed(egui::Key::ArrowUp)) && !app.view.term_history.is_empty()
            {
                let next = match app.view.term_hist_pos {
                    None => app.view.term_history.len() - 1,
                    Some(p) => p.saturating_sub(1),
                };
                app.view.term_hist_pos = Some(next);
                app.view.term_input = app.view.term_history[next].clone();
            }
            if ui.input(|i| i.key_pressed(egui::Key::ArrowDown)) {
                if let Some(p) = app.view.term_hist_pos {
                    if p + 1 < app.view.term_history.len() {
                        app.view.term_hist_pos = Some(p + 1);
                        app.view.term_input = app.view.term_history[p + 1].clone();
                    } else {
                        app.view.term_hist_pos = None;
                        app.view.term_input.clear();
                    }
                }
            }
            if ui.input_mut(|i| i.consume_key(egui::Modifiers::NONE, egui::Key::Tab)) {
                if let Some(done) = crate::terminal::autocomplete(app, &app.view.term_input) {
                    app.view.term_input = done;
                }
            }
        }
        let run = (resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)))
            || ui.button("Ввод").clicked();
        if run {
            let cmd = app.view.term_input.trim().to_string();
            app.view.term_input.clear();
            if !cmd.is_empty() {
                app.run_terminal_command(&cmd);
            }
            resp.request_focus();
        }
    });
    if app.view.agent_panel {
        ui.separator();
        render_agent_panel(app, ui, AgentSource::Terminal, true);
    }
}

pub fn render_settings(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    use crate::panels::{display, nav};
    let tabs = [
        (AppId::Gallery, "Оформление"),
        (AppId::Settings, "Рабочий стол"),
        (AppId::Packages, "Приложения"),
        (AppId::About, "Профиль и язык"),
        (AppId::Code, "Агенты и MCP"),
        (AppId::Terminal, "Терминал"),
    ];
    let mut tab = app.view.preferences.min(tabs.len() - 1);
    let narrow = ui.available_width() < 550.;
    if narrow {
        egui::ComboBox::from_id_salt("pages")
            .selected_text(tabs[tab].1)
            .show_ui(ui, |ui| {
                for (i, (_, name)) in tabs.iter().enumerate() {
                    ui.selectable_value(&mut tab, i, *name);
                }
            });
    }
    ui.horizontal_top(|ui| {
        if !narrow {
            ui.allocate_ui_with_layout(
                egui::vec2(180., ui.available_height()),
                egui::Layout::top_down(egui::Align::Min),
                |ui| {
                    ui.horizontal(|ui| {
                        draw_frog_button(app, ui, 42.);
                        ui.vertical(|ui| {
                            ui.add(
                                egui::Label::new(RichText::new(&app.data.settings.name).strong())
                                    .truncate(),
                            );
                            ui.small(format!("KarrentaOS {VERSION}"));
                        });
                    });
                    ui.add_space(10.);
                    for (i, (id, name)) in tabs.iter().enumerate() {
                        if nav(ui, *id, name, "", i == tab).clicked() {
                            tab = i;
                        }
                    }
                },
            );
            ui.separator();
        }
        app.view.preferences = tab;
        ui.vertical(|ui| {
            ui.set_width(ui.available_width());
            ui.label(RichText::new(tabs[tab].1).font(display(28.)));
            ui.add_space(6.);
            egui::ScrollArea::vertical()
                .id_salt(("preferences", tab))
                .show(ui, |ui| {
                    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
                    let mut dirty = false;
                    match tab {
                        0 => {
                            ui.horizontal(|ui| {
                                let w = (ui.available_width() - 10.) / 2.;
                                for (dark, label) in [(false, "Светлая"), (true, "Тёмная")]
                                {
                                    let (r, resp) = ui.allocate_exact_size(
                                        egui::vec2(w, 103.),
                                        egui::Sense::click(),
                                    );
                                    let p = ui.painter();
                                    let ink = if dark { Color32::WHITE } else { Color32::BLACK };
                                    let bg = if dark {
                                        Color32::from_rgb(35, 30, 42)
                                    } else {
                                        Color32::from_rgb(254, 242, 219)
                                    };
                                    p.rect_filled(r, 0., bg);
                                    let window = egui::Rect::from_min_size(
                                        r.min + egui::vec2(w * 0.15, 10.),
                                        egui::vec2(w * 0.7, 55.),
                                    );
                                    p.rect_filled(
                                        window,
                                        0.,
                                        if dark {
                                            Color32::from_gray(13)
                                        } else {
                                            Color32::WHITE
                                        },
                                    );
                                    p.rect_filled(
                                        egui::Rect::from_min_size(
                                            window.min,
                                            egui::vec2(window.width() * 0.43, 10.),
                                        ),
                                        0.,
                                        accent,
                                    );
                                    for j in 0..3 {
                                        let y = window.top() + 21. + 10. * j as f32;
                                        p.hline(
                                            window.left() + 8.
                                                ..=window.right() - 12. - j as f32 * 9.,
                                            y,
                                            Stroke::new(3_f32, ink.gamma_multiply(0.35)),
                                        );
                                    }
                                    p.text(
                                        r.center_bottom() - egui::vec2(0., 18.),
                                        egui::Align2::CENTER_CENTER,
                                        label,
                                        egui::FontId::proportional(15.),
                                        ink,
                                    );
                                    if app.data.settings.dark == dark || resp.hovered() {
                                        p.rect_stroke(
                                            r,
                                            0.,
                                            Stroke::new(
                                                3_f32,
                                                crate::canvas::pigment(AppId::Settings),
                                            ),
                                            egui::StrokeKind::Inside,
                                        );
                                    }
                                    if resp.clicked() {
                                        app.data.settings.dark = dark;
                                        dirty = true;
                                    }
                                }
                            });
                            ui.add_space(10.);
                            ui.label(RichText::new("Цвет акцента").strong());
                            ui.horizontal_wrapped(|ui| {
                                for (i, (name, c)) in ACCENTS.iter().enumerate() {
                                    let (r, res) = ui.allocate_exact_size(
                                        Vec2::splat(32.),
                                        egui::Sense::click(),
                                    );
                                    ui.painter().circle_filled(r.center(), 14., *c);
                                    ui.painter().circle_stroke(
                                        r.center(),
                                        14.,
                                        Stroke::new(
                                            1.5_f32,
                                            ui.visuals().text_color().gamma_multiply(0.6),
                                        ),
                                    );
                                    if i == app.data.settings.accent_idx || res.hovered() {
                                        ui.painter().circle_stroke(
                                            r.center(),
                                            9.,
                                            Stroke::new(2_f32, crate::theme::on_accent(*c)),
                                        );
                                    }
                                    if res.on_hover_text(*name).clicked() {
                                        app.data.settings.accent_idx = i;
                                        dirty = true;
                                    }
                                }
                            });
                            ui.add_space(10.);
                            ui.label(RichText::new("Обои").strong());
                            ui.horizontal_wrapped(|ui| {
                                for (id, name) in WALLPAPERS {
                                    if ui
                                        .selectable_label(app.data.settings.wallpaper == *id, *name)
                                        .clicked()
                                    {
                                        app.data.settings.wallpaper = (*id).into();
                                        dirty = true;
                                    }
                                }
                            });
                        }
                        1 => {
                            ui.horizontal_wrapped(|ui| {
                                ui.label("Рабочий стол");
                                for (key, label) in [
                                    ("graphical", "Только док и окна"),
                                    ("full", "Ярлыки и виджеты"),
                                ] {
                                    if ui
                                        .selectable_label(
                                            app.data.settings.install_mode == key,
                                            label,
                                        )
                                        .clicked()
                                    {
                                        app.data.settings.install_mode = key.into();
                                        dirty = true;
                                    }
                                }
                            });
                            dirty |= ui
                                .checkbox(
                                    &mut app.data.settings.still,
                                    "Отключить движение обоев и анимацию окон",
                                )
                                .changed();
                            dirty |= ui
                                .checkbox(
                                    &mut app.data.settings.no_restore,
                                    "Начинать с пустого рабочего стола",
                                )
                                .changed();
                            if ui
                                .checkbox(
                                    &mut app.data.settings.show_desktop_frog,
                                    "Показывать Лягушку-мастера на рабочем столе",
                                )
                                .changed()
                            {
                                dirty = true;
                            }
                        }
                        2 => {
                            ui.horizontal_wrapped(|ui| {
                                if ui
                                    .button(
                                        if crate::packages::optional().all(|id| app.store.has(id)) {
                                            "Мои приложения…"
                                        } else {
                                            "Установить приложения…"
                                        },
                                    )
                                    .clicked()
                                {
                                    app.setup_mode = 1;
                                    app.store.manual = true;
                                }
                                ui.small(format!(
                                    "Установлено {} из {}",
                                    app.store.visible().len(),
                                    crate::desktop::ALL_APPS.len()
                                ));
                                if app.store.has(AppId::Packages)
                                    && ui.button("Менеджер пакетов KPM").clicked()
                                {
                                    app.open_app(AppId::Packages);
                                }
                                if app.store.busy() {
                                    ui.spinner();
                                } else if !app.store.failures.is_empty()
                                    || app.store.problem.is_some()
                                {
                                    ui.colored_label(
                                        ui.visuals().error_fg_color,
                                        "Ошибка установки",
                                    );
                                }
                            });

                            ui.separator();
                            let ids = app.store.visible();
                            for id in ids {
                                if nav(ui, id, app.app_title(id), "", false).clicked() {
                                    app.open_app(id);
                                }
                            }
                        }
                        3 => {
                            ui.horizontal_wrapped(|ui| {
                                ui.label("Ваше имя:");
                                if ui
                                    .text_edit_singleline(&mut app.data.settings.name)
                                    .changed()
                                {
                                    dirty = true;
                                }
                            });
                            ui.label(
                                RichText::new("Язык названий приложений").strong().color(
                                    crate::theme::accent_ink(accent, app.data.settings.dark),
                                ),
                            );
                            ui.horizontal_wrapped(|ui| {
                                for (code, label) in LANGUAGES {
                                    if ui
                                        .selectable_label(
                                            app.data.settings.language == *code,
                                            *label,
                                        )
                                        .clicked()
                                    {
                                        app.data.settings.language = (*code).to_string();
                                        dirty = true;
                                    }
                                }
                            });
                            ui.add_space(8.0);
                        }
                        4 => {
                            ui.heading("MCP");
                            crate::mcp::settings(app, ui);
                            ui.add_space(14.);
                            ui.separator();
                            ui.checkbox(&mut app.view.agent_panel, "Искра в настройках");
                            if app.view.agent_panel {
                                render_agent_panel(app, ui, AgentSource::Settings, true);
                            }
                        }
                        _ => {
                            ui.horizontal_wrapped(|ui| {
                                let tty_btn = egui::Button::new(
                                    RichText::new("Отключить GUI (только терминал TTY0)")
                                        .strong()
                                        .color(crate::theme::on_accent(ACCENTS[0].1)),
                                )
                                .fill(ACCENTS[0].1);
                                if ui.add(tty_btn).clicked() {
                                    app.data.settings.terminal_only = true;
                                    dirty = true;
                                }
                                ui.small("Вернуться в GUI можно командой `gui on`");
                            });
                        }
                    }
                    if dirty {
                        app.data.save();
                    }
                });
        });
    });
}

pub fn render_tasks(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let total = app.data.tasks.len();
    let done = app.data.tasks.iter().filter(|t| t.done).count();
    let pct = if total == 0 {
        0.0
    } else {
        done as f32 / total as f32
    };
    ui.heading(format!("Готово   {done} / {total}"));
    ui.add(
        egui::ProgressBar::new(pct)
            .desired_height(6.)
            .corner_radius(0.)
            .fill(accent),
    );
    ui.add_space(6.0);

    ui.horizontal(|ui| {
        let enter = ui
            .add(
                egui::TextEdit::singleline(&mut app.view.task_draft)
                    .hint_text("Новая задача…")
                    .desired_width((ui.available_width() - 128.).clamp(128., 390.)),
            )
            .lost_focus()
            && ui.input(|i| i.key_pressed(egui::Key::Enter));
        if (enter || crate::canvas::sticker_button(ui, "Добавить", AppId::Tasks, 0.067).clicked())
            && !app.view.task_draft.trim().is_empty()
        {
            let text = app.view.task_draft.trim().to_string();
            app.data.tasks.push(crate::knfs::TaskItem {
                id: format!(
                    "t_{}",
                    chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
                ),
                text,
                done: false,
            });
            app.view.task_draft.clear();
            app.data.save();
        }
    });
    ui.separator();

    let mut remove_idx: Option<usize> = None;
    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut app.view.task_filter, 0, "Все");
        ui.selectable_value(
            &mut app.view.task_filter,
            1,
            format!("В работе  {}", total - done),
        );
        ui.selectable_value(&mut app.view.task_filter, 2, format!("Готово  {done}"));
    });
    let mut dirty = false;
    for (i, t) in app.data.tasks.iter_mut().enumerate() {
        if (app.view.task_filter == 1 && t.done) || (app.view.task_filter == 2 && !t.done) {
            continue;
        }
        egui::Frame::NONE
            .fill(ui.visuals().panel_fill)
            .inner_margin(9.)
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    let label = if t.done {
                        RichText::new(&t.text).strikethrough().weak()
                    } else {
                        RichText::new(&t.text)
                    };
                    let item = ui.add_sized(
                        [ui.available_width() - 36., 30.],
                        egui::Checkbox::new(&mut t.done, label),
                    );
                    if t.id == app.view.task_target {
                        item.clone().highlight();
                        if !item.changed() {
                            item.scroll_to_me(Some(egui::Align::Center));
                        } else {
                            app.view.task_target.clear();
                        }
                    }
                    if item.changed() {
                        dirty = true;
                    }
                    if ui.small_button("×").clicked() {
                        remove_idx = Some(i);
                    }
                });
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
    let mins = app.view.focus_remaining / 60;
    let secs = app.view.focus_remaining % 60;
    ui.vertical_centered(|ui| {
        let frac = app.view.focus_remaining as f32 / app.view.focus_total.max(1) as f32;
        crate::panels::meter(
            ui,
            frac,
            &format!("{mins:02}:{secs:02}"),
            AppId::Focus,
            128.,
        );
        ui.add_space(8.0);
        ui.horizontal_wrapped(|ui| {
            if ui
                .button(if app.view.focus_running {
                    "Пауза"
                } else if app.view.focus_remaining > 0
                    && app.view.focus_remaining < app.view.focus_total
                {
                    "Продолжить"
                } else {
                    "Старт"
                })
                .clicked()
            {
                if app.view.focus_remaining == 0 {
                    app.view.focus_remaining = app.view.focus_total;
                }
                app.view.focus_running = !app.view.focus_running;
            }
            if ui.button("Сброс").clicked() {
                app.view.focus_remaining = app.view.focus_total;
                app.view.focus_running = false;
            }
            if ui.button("25 мин").clicked() {
                app.view.focus_total = 25 * 60;
                app.view.focus_remaining = app.view.focus_total;
                app.view.focus_running = false;
            }
            if ui.button("5 мин").clicked() {
                app.view.focus_total = 5 * 60;
                app.view.focus_remaining = app.view.focus_total;
                app.view.focus_running = false;
            }
        });
        ui.add_space(10.0);
        let phrase = app.soul.phrase_for("focus");
        if ui
            .add(egui::Label::new(phrase).sense(egui::Sense::click()))
            .clicked()
        {
            app.soul.next_phrase("focus");
        }
    });
}

pub fn render_games(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut app.view.games_tab, 0, "Змейка");
        ui.selectable_value(&mut app.view.games_tab, 1, "2048");
    });
    ui.separator();

    if app.view.games_tab == 0 {
        ui.horizontal_wrapped(|ui| {
            ui.label(format!(
                "Счёт: {} · Рекорд: {}",
                app.view.snake.score, app.data.snake_best
            ));
            if ui.button("Сначала").clicked() {
                app.view.snake = crate::games::SnakeGame::new();
                app.view.playing = true;
                app.last_snake = std::time::Instant::now();
            }
            if !app.view.snake.over
                && ui
                    .button(if app.view.playing {
                        "Пауза"
                    } else {
                        "Играть"
                    })
                    .clicked()
            {
                app.view.playing = !app.view.playing;
                app.last_snake = std::time::Instant::now();
            }
        });
        if app.active
            && app.view.playing
            && ui.input(|i| i.key_pressed(egui::Key::ArrowUp) || i.key_pressed(egui::Key::W))
        {
            app.view.snake.set_dir(Dir::Up);
        }
        if app.active
            && app.view.playing
            && ui.input(|i| i.key_pressed(egui::Key::ArrowDown) || i.key_pressed(egui::Key::S))
        {
            app.view.snake.set_dir(Dir::Down);
        }
        if app.active
            && app.view.playing
            && ui.input(|i| i.key_pressed(egui::Key::ArrowLeft) || i.key_pressed(egui::Key::A))
        {
            app.view.snake.set_dir(Dir::Left);
        }
        if app.active
            && app.view.playing
            && ui.input(|i| i.key_pressed(egui::Key::ArrowRight) || i.key_pressed(egui::Key::D))
        {
            app.view.snake.set_dir(Dir::Right);
        }
        let cell = (ui.available_width() / 16.).min(19.);
        let size = Vec2::new(
            app.view.snake.width as f32 * cell,
            app.view.snake.height as f32 * cell,
        );
        let (rect, _) = ui.allocate_exact_size(size, egui::Sense::hover());
        let p = ui.painter();
        p.rect_filled(rect, 0.0, Color32::from_rgb(0x0D, 0x0D, 0x0D));
        p.rect_stroke(
            rect,
            0.0,
            Stroke::new(2.0_f32, Color32::from_rgb(0x3A, 0x3A, 0x3A)),
            egui::StrokeKind::Inside,
        );
        let fx = rect.min.x + app.view.snake.food.0 as f32 * cell;
        let fy = rect.min.y + app.view.snake.food.1 as f32 * cell;
        p.rect_filled(
            egui::Rect::from_min_size(egui::pos2(fx + 2.0, fy + 2.0), Vec2::splat(cell - 4.0)),
            0.0,
            accent,
        );
        for (i, &(x, y)) in app.view.snake.body.iter().enumerate() {
            let col = if i == 0 {
                Color32::from_rgb(0x99, 0xE4, 0xA5)
            } else {
                Color32::from_rgb(0x45, 0x9B, 0x5E)
            };
            let r = egui::Rect::from_min_size(
                egui::pos2(
                    rect.min.x + x as f32 * cell + 1.0,
                    rect.min.y + y as f32 * cell + 1.0,
                ),
                Vec2::splat(cell - 2.0),
            );
            p.rect_filled(r, 0.0, col);
        }
        if !app.view.snake.over {
            ui.small("Стрелки или WASD");
        }
        if app.view.snake.over {
            ui.label(
                RichText::new("Партия окончена! Ещё раунд — и рекорд твой.")
                    .color(crate::theme::accent_ink(accent, app.data.settings.dark)),
            );
        }
    } else {
        ui.horizontal_wrapped(|ui| {
            ui.label(format!(
                "Счёт: {} · Рекорд: {}",
                app.view.g2048.score, app.data.g2048_best
            ));
            if crate::canvas::sticker_button(ui, "Новая партия", AppId::Games, -0.076).clicked()
            {
                app.view.g2048 = crate::games::Game2048::new();
            }
        });
        let mut mv = None;
        if app.active && ui.input(|i| i.key_pressed(egui::Key::ArrowLeft)) {
            mv = Some(Dir::Left);
        }
        if app.active && ui.input(|i| i.key_pressed(egui::Key::ArrowRight)) {
            mv = Some(Dir::Right);
        }
        if app.active && ui.input(|i| i.key_pressed(egui::Key::ArrowUp)) {
            mv = Some(Dir::Up);
        }
        if app.active && ui.input(|i| i.key_pressed(egui::Key::ArrowDown)) {
            mv = Some(Dir::Down);
        }
        if let Some(d) = mv {
            app.view.g2048.move_dir(d);
            if app.view.g2048.score > app.data.g2048_best {
                app.data.g2048_best = app.view.g2048.score;
                app.data.save();
            }
        }
        if app.view.g2048.over {
            ui.label("Нет доступных ходов");
        } else {
            ui.small("Двигайте плитки стрелками");
        }
        egui::Grid::new("g2048_grid")
            .spacing([6.0, 6.0])
            .show(ui, |ui| {
                for row in &app.view.g2048.grid {
                    for &v in row {
                        let fill = match v {
                            0 => Color32::from_rgb(0x1C, 0x1C, 0x1C),
                            2 => Color32::from_rgb(0x2E, 0x2E, 0x2E),
                            4 => Color32::from_rgb(0x40, 0x40, 0x40),
                            8 => Color32::from_rgb(0xEA, 0x58, 0x0C),
                            16 | 32 => accent,
                            _ => Color32::from_rgb(0x16, 0xA3, 0x4A),
                        };
                        let text = if v == 0 { String::new() } else { v.to_string() };
                        ui.add_sized(
                            [62.0, 52.0],
                            egui::Button::new(
                                RichText::new(text)
                                    .color(if v >= 8 {
                                        crate::theme::on_accent(fill)
                                    } else {
                                        Color32::WHITE
                                    })
                                    .size(18.0),
                            )
                            .sense(egui::Sense::hover())
                            .fill(fill),
                        );
                    }
                    ui.end_row();
                }
            });
    }
}

pub fn render_trash(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let deleted: Vec<_> = app.data.list_trash().into_iter().cloned().collect();
    if deleted.is_empty() {
        app.view.confirm = false;
        ui.vertical_centered(|ui| {
            ui.add_space(18.0);
            draw_frog_button(app, ui, 84.0);
            ui.add_space(8.0);
            ui.heading("Корзина пуста");
            let phrase = app.soul.phrase_for("trash");
            if ui
                .add(egui::Label::new(phrase).sense(egui::Sense::click()))
                .clicked()
            {
                app.soul.next_phrase("trash");
            }
        });
        return;
    }
    ui.horizontal_wrapped(|ui| {
        ui.label(format!("Объектов в корзине: {}", deleted.len()));
        if !app.view.confirm && ui.button("Очистить корзину").clicked() {
            app.view.confirm = true
        } else if app.view.confirm && ui.button("Отмена").clicked() {
            app.view.confirm = false
        } else if app.view.confirm && ui.button("Удалить навсегда").clicked() {
            app.view.confirm = false;
            app.data.empty_trash();
            app.data.save();
            app.push_toast("Корзина очищена".into());
        }
    });
    ui.separator();
    for f in &deleted {
        ui.horizontal_wrapped(|ui| {
            ui.label(&f.name);
            if ui.button("Вернуть").clicked() {
                app.data.restore(&f.id);
                app.data.save();
                app.push_toast(format!("Восстановлен «{}»", app.data.folder_name(&f.id)));
            }
        });
    }
}

pub fn render_telemetry(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let cpu = app.sys.global_cpu_usage();
    let total_mem = app.sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_mem = app.sys.used_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let mem_pct = if total_mem > 0.0 {
        (used_mem / total_mem) as f32
    } else {
        0.0
    };

    ui.columns(2, |cols| {
        cols[0].vertical_centered(|ui| {
            crate::panels::meter(
                ui,
                cpu / 100.,
                &format!("{cpu:.0}%"),
                AppId::Telemetry,
                125.,
            );
            ui.label(format!("Процессор · {} потоков", app.sys.cpus().len()));
        });
        cols[1].vertical_centered(|ui| {
            crate::panels::meter(
                ui,
                mem_pct,
                &format!("{:.0}%", mem_pct * 100.),
                AppId::Gallery,
                125.,
            );
            ui.label(format!("Память · {used_mem:.1} из {total_mem:.1} ГБ"));
        });
    });
    ui.add_space(8.);
    ui.separator();
    ui.label(format!("Открыто окон · {}", app.panes.len()));
    ui.small("Процессор за последние 2 минуты");
    let (r, _) =
        ui.allocate_exact_size(egui::vec2(ui.available_width(), 68.), egui::Sense::hover());
    let dx = r.width() / 60.;
    for (i, y) in app.cpu.iter().rev().enumerate() {
        let clamped = if y.is_finite() {
            y.clamp(0.0, 100.0)
        } else {
            0.0
        };
        let x = r.right() - dx * (i as f32 + 0.5);
        ui.painter().line_segment(
            [
                egui::pos2(x, r.bottom()),
                egui::pos2(x, r.bottom() - (clamped * 0.68).max(2.)),
            ],
            Stroke::new(dx * 0.7, accent),
        );
    }
}

pub fn render(app: &mut KarrentaApp, ui: &mut egui::Ui, id: AppId) {
    match id {
        AppId::About => render_about(app, ui),
        AppId::Files => crate::files::files(app, ui),
        AppId::Notes => render_notes(app, ui),
        AppId::Code => crate::code::render_code(app, ui),
        AppId::Calculator => render_calculator(app, ui),
        AppId::Terminal => render_terminal(app, ui),
        AppId::Packages => crate::kpm::render_packages(app, ui),
        AppId::Settings => render_settings(app, ui),
        AppId::Tasks => render_tasks(app, ui),
        AppId::Focus => render_focus(app, ui),
        AppId::Games => render_games(app, ui),
        AppId::Gallery => crate::files::gallery(app, ui),
        AppId::Trash => render_trash(app, ui),
        AppId::Telemetry => render_telemetry(app, ui),
    }
}
