//! KarrentaOS 8.2 «I Kissed Lstick» — Native Rust Code Editor («Код») with Synced Agent.

use crate::agent::{render_agent_panel, AgentSource};
use crate::desktop::KarrentaApp;
use crate::knfs::FileKind;
use crate::theme::{accent_ink, on_accent, ACCENTS};
use eframe::egui::{self, Color32, RichText, Stroke};

pub fn detect_language(filename: &str) -> &'static str {
    match filename
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "rs" => "Rust",
        "py" => "Python",
        "toml" => "TOML",
        "json" => "JSON",
        "md" => "Markdown",
        "txt" => "Text",
        "sh" | "krsh" => "krsh",
        "c" | "h" => "C",
        "cpp" | "hpp" => "C++",
        _ => "Plain",
    }
}

pub fn analyze_code(filename: &str, content: &str) -> Vec<String> {
    let lang = detect_language(filename);
    let lines = content.lines().count();
    let mut out = vec![format!(
        "[Код · {lang}] {filename} — {lines} строк, {} байт",
        content.len()
    )];
    match lang {
        "JSON" => match serde_json::from_str::<serde_json::Value>(content) {
            Ok(_) => out.push("✓ Синтаксис JSON корректен.".into()),
            Err(e) => out.push(format!("✗ Ошибка JSON: {e}")),
        },
        "Rust" => {
            let fns: Vec<&str> = content
                .lines()
                .filter(|l| {
                    l.trim_start().starts_with("fn ") || l.trim_start().starts_with("pub fn ")
                })
                .map(|l| l.trim())
                .collect();
            let structs = content
                .lines()
                .filter(|l| l.contains("struct ") || l.contains("enum "))
                .count();
            let open_braces = content.chars().filter(|&c| c == '{').count();
            let close_braces = content.chars().filter(|&c| c == '}').count();
            if open_braces != close_braces {
                out.push(format!(
                    "⚠ Дисбаланс фигурных скобок: '{{' = {open_braces}, '}}' = {close_braces}"
                ));
            } else {
                out.push("✓ Баланс скобок корректен.".into());
            }
            out.push(format!(
                "Найдено функций: {}, структур/enum: {}",
                fns.len(),
                structs
            ));
            for line in content.lines() {
                if let Some(rest) = line.trim().strip_prefix("println!(") {
                    if let Some(inner) = rest.strip_suffix(");") {
                        out.push(format!("stdout › {}", inner.trim_matches('"')));
                    }
                }
            }
        }
        _ => {
            let words = content.split_whitespace().count();
            out.push(format!("✓ Файл прочитан ({words} слов)."));
        }
    }
    out
}

pub fn render_code(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let dark = app.data.settings.dark;

    let text_files: Vec<(String, String)> = app
        .data
        .files
        .iter()
        .filter(|f| f.kind == FileKind::Text && app.data.live(&f.id))
        .map(|f| (f.id.clone(), f.name.clone()))
        .collect();

    if !text_files
        .iter()
        .any(|(id, _)| id == &app.view.code_file_id)
    {
        app.view.code_file_id = text_files
            .iter()
            .find(|(_, n)| n.ends_with(".rs"))
            .or_else(|| text_files.first())
            .map(|(id, _)| id.clone())
            .unwrap_or_default();
    }

    ui.horizontal_wrapped(|ui| {
        ui.label(
            RichText::new("Проект")
                .strong()
                .monospace()
                .color(accent_ink(accent, dark)),
        );
        ui.add(
            egui::TextEdit::singleline(&mut app.view.code_new_name)
                .hint_text("new_file.rs")
                .desired_width(135.0),
        );
        if crate::canvas::sticker_button(ui, "+ Файл", crate::desktop::AppId::Code, -0.086)
            .clicked()
        {
            let name = app.view.code_new_name.trim().to_string();
            let folder = if app.data.live("projects") {
                "projects"
            } else {
                "home"
            };
            match app.data.check(folder, &name, "") {
                Ok(()) => {
                    let starter = if name.ends_with(".rs") {
                        "fn main() {\n    println!(\"I Kissed Lstick 8.2\");\n}\n"
                    } else if name.ends_with(".json") {
                        "{\n  \"os\": \"KarrentaOS\",\n  \"version\": \"8.2.0\"\n}\n"
                    } else {
                        ""
                    };
                    let id = app
                        .data
                        .create_entry(folder, &name, FileKind::Text, starter);
                    app.view.code_file_id = id;
                    app.view.code_new_name.clear();
                    app.data.save();
                }
                Err(e) => app.push_toast(e),
            }
        }
        if let Some(f) = app.data.entry(&app.view.code_file_id).cloned() {
            let run_btn = egui::Button::new(
                RichText::new("Проверить код")
                    .strong()
                    .color(on_accent(accent)),
            )
            .fill(accent);
            if ui.add(run_btn).clicked() {
                app.view.code_output = analyze_code(&f.name, &f.content);
            }
        }
        let agent_btn = egui::Button::new(if app.view.agent_panel {
            "Агент ✓"
        } else {
            "Агент"
        })
        .selected(app.view.agent_panel);
        if ui
            .add(agent_btn)
            .on_hover_text("Синхронизируемый агент с контекстом открытого файла")
            .clicked()
        {
            app.view.agent_panel = !app.view.agent_panel;
        }
    });
    ui.separator();

    let total_w = ui.available_width();
    let show_sidebar = total_w >= 540.0;
    let show_agent = app.view.agent_panel && total_w >= 580.0;
    let avail_h = ui.available_height().max(260.0);

    ui.horizontal_top(|ui| {
        if show_sidebar {
            let sw = (total_w * 0.22).clamp(130.0, 190.0);
            ui.allocate_ui_with_layout(
                egui::vec2(sw, avail_h),
                egui::Layout::top_down(egui::Align::Min),
                |ui| {
                    ui.label(RichText::new("Файлы").font(crate::panels::display(18.)));
                    egui::ScrollArea::vertical()
                        .id_salt("code_files")
                        .show(ui, |ui| {
                            for (id, name) in &text_files {
                                let active = &app.view.code_file_id == id;
                                if crate::panels::nav(
                                    ui,
                                    crate::desktop::AppId::Code,
                                    name,
                                    detect_language(name),
                                    active,
                                )
                                .clicked()
                                {
                                    app.view.code_output.clear();
                                    app.view.code_file_id = id.clone();
                                }
                            }
                        });
                },
            );
            ui.separator();
        }

        let agent_w = if show_agent {
            (total_w * 0.34).clamp(220.0, 310.0)
        } else {
            0.0
        };
        let editor_w =
            (ui.available_width() - agent_w - if show_agent { 16.0 } else { 0.0 }).max(220.0);

        ui.allocate_ui_with_layout(
            egui::vec2(editor_w, avail_h),
            egui::Layout::top_down(egui::Align::Min),
            |ui| {
                if !show_sidebar && !text_files.is_empty() {
                    let selected_name = text_files
                        .iter()
                        .find(|(id, _)| id == &app.view.code_file_id)
                        .map(|(_, n)| n.as_str())
                        .unwrap_or("Файл");
                    egui::ComboBox::from_id_salt("code_file_combo")
                        .selected_text(selected_name)
                        .show_ui(ui, |ui| {
                            for (id, name) in &text_files {
                                ui.selectable_value(&mut app.view.code_file_id, id.clone(), name);
                            }
                        });
                }

                if let Some(pos) = app
                    .data
                    .files
                    .iter()
                    .position(|f| f.id == app.view.code_file_id)
                {
                    let fname = app.data.files[pos].name.clone();
                    let lang = detect_language(&fname);
                    let line_count = app.data.files[pos].content.lines().count().max(1);
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(&fname).strong().monospace());
                        ui.label(
                            RichText::new(format!("[{lang}] · {line_count} строк"))
                                .small()
                                .monospace(),
                        );
                    });

                    let mut text = app.data.files[pos].content.clone();
                    let editor_h = (avail_h
                        - if app.view.code_output.is_empty() {
                            64.0
                        } else {
                            155.0
                        })
                    .max(140.0);
                    let max_cols = text.lines().map(|l| l.chars().count()).max().unwrap_or(0);
                    let content_w = ((max_cols as f32 * 9.0) + 40.0).max(editor_w - 48.0);
                    egui::ScrollArea::both()
                        .id_salt("code_editor_scroll")
                        .max_height(editor_h)
                        .show(ui, |ui| {
                            ui.horizontal_top(|ui| {
                                let nums: String = (1..=line_count.max(12))
                                    .map(|n| format!("{n:>3}"))
                                    .collect::<Vec<_>>()
                                    .join("\n");
                                ui.vertical(|ui| {
                                    ui.add_space(4.0);
                                    ui.label(
                                        RichText::new(nums)
                                            .monospace()
                                            .color(ui.visuals().weak_text_color()),
                                    );
                                });
                                let resp = ui.add(
                                    egui::TextEdit::multiline(&mut text)
                                        .id_salt(("code_ed", &app.view.code_file_id))
                                        .font(egui::TextStyle::Monospace)
                                        .code_editor()
                                        .desired_width(content_w)
                                        .desired_rows(14),
                                );
                                if resp.changed() {
                                    let fid = app.view.code_file_id.clone();
                                    let fresh = app.view.last_edit.as_ref() != Some(&fid);
                                    app.view.last_edit = Some(fid);
                                    app.data.files[pos].edit(text, fresh);
                                    app.data.save();
                                }
                                if resp.lost_focus() {
                                    app.view.last_edit = None;
                                }
                            });
                        });

                    if !app.view.code_output.is_empty() {
                        ui.separator();
                        egui::Frame::NONE
                            .fill(if dark {
                                Color32::from_rgb(0x0E, 0x0E, 0x0E)
                            } else {
                                Color32::from_rgb(0xF0, 0xEE, 0xE2)
                            })
                            .stroke(Stroke::new(1.5_f32, ui.visuals().text_color()))
                            .inner_margin(6.0)
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new("ВЫВОД").small().strong().monospace());
                                    if ui.small_button("×").clicked() {
                                        app.view.code_output.clear();
                                    }
                                });
                                for line in &app.view.code_output {
                                    ui.label(RichText::new(line).monospace().small());
                                }
                            });
                    }
                } else {
                    ui.label("Создайте или импортируйте текстовый файл в KNFS.");
                }
            },
        );

        if show_agent {
            ui.separator();
            ui.allocate_ui_with_layout(
                egui::vec2(agent_w, avail_h),
                egui::Layout::top_down(egui::Align::Min),
                |ui| {
                    render_agent_panel(app, ui, AgentSource::Code, true);
                },
            );
        }
    });

    if app.view.agent_panel && !show_agent {
        ui.separator();
        render_agent_panel(app, ui, AgentSource::Code, true);
    }
}
