//! KarrentaOS 7.9 «Rust my Soul» — Native Rust Desktop Shell (Mosaic 7.9).

use crate::apps::{draw_frog_button, open_app_window};
use crate::calc::{evaluate, AngleMode, CalcMode};
use crate::games::{Game2048, SnakeGame};
use crate::i18n::tr;
use crate::knfs::{FileKind, WorkspaceData};
use crate::soul::{SoulEngine, CODENAME, VERSION};
use crate::theme::{apply_mosaic_theme, install_karrenta_fonts, load_embedded_textures, EmbeddedTextures, ACCENTS};
use chrono::Timelike;
use eframe::egui::{self, Color32, Pos2, Rect, RichText, Stroke, Vec2};
use std::time::{Duration, Instant};
use sysinfo::System;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum AppId {
    Files,
    Notes,
    Calculator,
    Terminal,
    Tasks,
    Focus,
    Games,
    Gallery,
    Telemetry,
    Settings,
    Trash,
    About,
}

pub const ALL_APPS: &[AppId] = &[
    AppId::Files,
    AppId::Notes,
    AppId::Calculator,
    AppId::Terminal,
    AppId::Tasks,
    AppId::Focus,
    AppId::Games,
    AppId::Gallery,
    AppId::Telemetry,
    AppId::Settings,
    AppId::Trash,
    AppId::About,
];

impl AppId {
    pub fn key(self) -> &'static str {
        match self {
            AppId::Files => "files",
            AppId::Notes => "notes",
            AppId::Calculator => "calculator",
            AppId::Terminal => "terminal",
            AppId::Tasks => "tasks",
            AppId::Focus => "focus",
            AppId::Games => "games",
            AppId::Gallery => "gallery",
            AppId::Telemetry => "telemetry",
            AppId::Settings => "settings",
            AppId::Trash => "trash",
            AppId::About => "about",
        }
    }

    pub fn glyph(self) -> &'static str {
        match self {
            AppId::Files => "DIR",
            AppId::Notes => "MD",
            AppId::Calculator => "123",
            AppId::Terminal => ">_",
            AppId::Tasks => "CHK",
            AppId::Focus => "25m",
            AppId::Games => "PLY",
            AppId::Gallery => "IMG",
            AppId::Telemetry => "CPU",
            AppId::Settings => "CFG",
            AppId::Trash => "DEL",
            AppId::About => "K.",
        }
    }
}

pub struct KarrentaApp {
    pub data: WorkspaceData,
    pub soul: SoulEngine,
    pub textures: EmbeddedTextures,
    pub open_windows: Vec<AppId>,
    pub start_open: bool,
    pub spotlight_open: bool,
    pub spotlight_query: String,
    pub toast: Option<(String, Instant)>,

    // App states
    pub files_folder: String,
    pub files_selected: Option<String>,
    pub files_new_name: String,

    pub notes_selected: String,
    pub notes_preview: bool,

    pub calc_mode: CalcMode,
    pub calc_angle: AngleMode,
    pub calc_expr: String,
    pub calc_result: String,
    pub calc_tape: Vec<String>,
    pub calc_prog: i64,
    pub conv_cat: usize,
    pub conv_from: usize,
    pub conv_to: usize,
    pub conv_val: f64,

    pub term_cwd: String,
    pub term_input: String,
    pub term_lines: Vec<String>,

    pub task_draft: String,

    pub focus_total: u32,
    pub focus_remaining: u32,
    pub focus_running: bool,
    pub last_tick: Instant,

    pub games_tab: usize,
    pub snake: SnakeGame,
    pub g2048: Game2048,
    pub last_snake: Instant,

    pub gallery_idx: usize,

    pub sys: System,
    pub last_sys_refresh: Instant,
}

impl KarrentaApp {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        install_karrenta_fonts(&cc.egui_ctx);
        let data = WorkspaceData::load();
        apply_mosaic_theme(&cc.egui_ctx, data.settings.dark, data.settings.accent_idx);
        let textures = load_embedded_textures(&cc.egui_ctx);
        let first_note = data.notes.first().map(|n| n.id.clone()).unwrap_or_default();
        let mut sys = System::new_all();
        sys.refresh_all();

        Self {
            data,
            soul: SoulEngine::default(),
            textures,
            open_windows: vec![AppId::About],
            start_open: false,
            spotlight_open: false,
            spotlight_query: String::new(),
            toast: Some((format!("KarrentaOS {VERSION} «{CODENAME}» — 100% Pure Rust!"), Instant::now())),

            files_folder: "home".into(),
            files_selected: None,
            files_new_name: String::new(),

            notes_selected: first_note,
            notes_preview: false,

            calc_mode: CalcMode::Standard,
            calc_angle: AngleMode::Deg,
            calc_expr: String::new(),
            calc_result: "0".into(),
            calc_tape: Vec::new(),
            calc_prog: 79,
            conv_cat: 0,
            conv_from: 0,
            conv_to: 1,
            conv_val: 1.0,

            term_cwd: "home".into(),
            term_input: String::new(),
            term_lines: vec![
                format!("KarrentaOS {VERSION} «{CODENAME}» — krsh 3.0 (100% Native Rust)"),
                "Введите help, neofetch, rust, love, frog или soul.".into(),
            ],

            task_draft: String::new(),

            focus_total: 25 * 60,
            focus_remaining: 25 * 60,
            focus_running: false,
            last_tick: Instant::now(),

            games_tab: 0,
            snake: SnakeGame::new(),
            g2048: Game2048::new(),
            last_snake: Instant::now(),

            gallery_idx: 0,

            sys,
            last_sys_refresh: Instant::now(),
        }
    }

    pub fn app_title(&self, id: AppId) -> &'static str {
        tr(&self.data.settings.language, id.key())
    }

    pub fn open_app(&mut self, id: AppId) {
        if !self.open_windows.contains(&id) {
            self.open_windows.push(id);
        }
        self.start_open = false;
        self.spotlight_open = false;
    }

    pub fn push_toast(&mut self, msg: String) {
        self.toast = Some((msg, Instant::now()));
    }

    pub fn run_terminal_command(&mut self, raw: &str) {
        self.term_lines.push(format!("rust@karrenta:/{}$ {raw}", self.term_cwd));
        let mut parts = raw.split_whitespace();
        let cmd = parts.next().unwrap_or("").to_ascii_lowercase();
        let rest: String = parts.collect::<Vec<_>>().join(" ");

        let out = match cmd.as_str() {
            "help" => "Команды: help, ls, cd <dir>, pwd, cat <file>, mkdir <name>, touch <name>, calc <expr>, date, whoami, neofetch, sysinfo, rust, love, frog, soul, clear".into(),
            "clear" => {
                self.term_lines.clear();
                return;
            }
            "pwd" => format!("/{}", self.term_cwd),
            "whoami" => format!("{} (KarrentaOS 7.9 Pure Rust)", self.data.settings.name),
            "date" => chrono::Local::now().format("%d.%m.%Y %H:%M:%S").to_string(),
            "ls" => {
                let items: Vec<String> = self.data.list_folder(&self.term_cwd).iter().map(|f| f.name.clone()).collect();
                if items.is_empty() { "(пусто)".into() } else { items.join("   ") }
            }
            "cd" => {
                if rest.is_empty() || rest == "~" || rest == "/" {
                    self.term_cwd = "home".into();
                    "/home".into()
                } else if let Some(f) = self.data.files.iter().find(|f| !f.deleted && f.kind == FileKind::Folder && (f.id == rest || f.name.eq_ignore_ascii_case(&rest))) {
                    self.term_cwd = f.id.clone();
                    format!("/{}", self.term_cwd)
                } else {
                    format!("Папка не найдена: {rest}")
                }
            }
            "cat" => {
                if let Some(f) = self.data.files.iter().find(|f| !f.deleted && f.parent == self.term_cwd && f.name.eq_ignore_ascii_case(&rest)) {
                    f.content.clone()
                } else {
                    format!("Файл не найден: {rest}")
                }
            }
            "mkdir" if !rest.is_empty() => {
                let cwd = self.term_cwd.clone();
                self.data.create_entry(&cwd, &rest, FileKind::Folder, "");
                self.data.save();
                format!("Создана папка: {rest}")
            }
            "touch" if !rest.is_empty() => {
                let cwd = self.term_cwd.clone();
                self.data.create_entry(&cwd, &rest, FileKind::Text, "");
                self.data.save();
                format!("Создан файл: {rest}")
            }
            "calc" => evaluate(&rest, AngleMode::Deg, 0.0).unwrap_or_else(|e| format!("Ошибка: {e}")),
            "neofetch" => format!(
                "  ╔════════════╗   OS     : KarrentaOS {VERSION} ({CODENAME})\n  ║  ██  ███   ║   Core   : 100% Native Rust (0% Web / 0% JS)\n  ║  ██ ██     ║   GUI    : Mosaic 7.9 (eframe / egui / resvg)\n  ║  ████      ║   Studio : Karrenta Nova Studios (Минск)\n  ║  ██ ██  ●  ║   Files  : {} объектов KNFS\n  ╚════════════╝   Soul   : {} тёплых фраз",
                self.data.files.len(),
                SoulEngine::total_phrases()
            ),
            "sysinfo" => format!(
                "CPU: {:.1}% ({} потоков) | RAM: {:.2}/{:.2} ГБ",
                self.sys.global_cpu_usage(),
                self.sys.cpus().len(),
                self.sys.used_memory() as f64 / 1e9,
                self.sys.total_memory() as f64 / 1e9
            ),
            "rust" => "[T]RUST MY SOUL — 100% чистый Rust, 0 байт JS/HTML/CSS/WebView2. Доверь душу ядру!".into(),
            "love" => {
                let (cnt, msg) = self.soul.send_love();
                format!("♥ [{cnt}] {msg}")
            }
            "frog" => {
                let (q, rank, pets) = self.soul.pet_frog();
                format!("🌱 Лягушка-мастер (поглаживаний: {pets} · {rank}): «{q}»")
            }
            "soul" => format!("♥ {}", self.soul.next_phrase("desktop")),
            _ => format!("Неизвестная команда: {cmd}. Введите help."),
        };
        for l in out.lines() {
            self.term_lines.push(l.to_string());
        }
        if self.term_lines.len() > 160 {
            let drain = self.term_lines.len() - 160;
            self.term_lines.drain(0..drain);
        }
    }

    fn draw_wallpaper(&self, ui: &egui::Ui, rect: Rect) {
        let p = ui.painter();
        let accent = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        match self.data.settings.wallpaper.as_str() {
            "editorial" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0xFA, 0xFA, 0xFA));
                p.rect_filled(Rect::from_min_size(rect.min, Vec2::new(rect.width(), 6.0)), 0.0, accent);
            }
            "grid" => {
                let bg = if self.data.settings.dark { Color32::from_rgb(0x0D, 0x0D, 0x0D) } else { Color32::from_rgb(0xF3, 0xF3, 0xF3) };
                let line = if self.data.settings.dark { Color32::from_rgb(0x1E, 0x1E, 0x1E) } else { Color32::from_rgb(0xDD, 0xDD, 0xDD) };
                p.rect_filled(rect, 0.0, bg);
                let step = 48.0;
                let mut x = rect.min.x;
                while x < rect.max.x {
                    p.line_segment([Pos2::new(x, rect.min.y), Pos2::new(x, rect.max.y)], Stroke::new(1.0, line));
                    x += step;
                }
                let mut y = rect.min.y;
                while y < rect.max.y {
                    p.line_segment([Pos2::new(rect.min.x, y), Pos2::new(rect.max.x, y)], Stroke::new(1.0, line));
                    y += step;
                }
            }
            "frog" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x11, 0x17, 0x23));
                if let Some(tex) = &self.textures.frog {
                    let side = rect.height().min(rect.width()) * 0.72;
                    let r = Rect::from_center_size(rect.center(), Vec2::splat(side));
                    p.image(tex.id(), r, Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)), Color32::WHITE);
                }
            }
            "obsidian" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x0A, 0x0A, 0x0A));
                p.rect_filled(Rect::from_min_size(Pos2::new(rect.max.x - 160.0, rect.min.y), Vec2::new(12.0, rect.height())), 0.0, accent);
            }
            _ => {
                // Default: Rust my Soul 7.9 architectural split wallpaper
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x0A, 0x0A, 0x0A));
                let spine_x = rect.min.x + (rect.width() * 0.06).max(48.0);
                p.rect_filled(Rect::from_min_max(Pos2::new(spine_x, rect.min.y), Pos2::new(spine_x + 8.0, rect.max.y)), 0.0, accent);
                p.rect_filled(Rect::from_min_max(Pos2::new(spine_x + 8.0, rect.min.y), Pos2::new(spine_x + 12.0, rect.max.y)), 0.0, Color32::from_rgb(0xEA, 0x58, 0x0C));
                let step = 64.0;
                let line = Color32::from_rgb(0x18, 0x18, 0x18);
                let mut x = rect.min.x;
                while x < rect.max.x {
                    p.line_segment([Pos2::new(x, rect.min.y), Pos2::new(x, rect.max.y)], Stroke::new(1.0, line));
                    x += step;
                }
                let mut y = rect.min.y;
                while y < rect.max.y {
                    p.line_segment([Pos2::new(rect.min.x, y), Pos2::new(rect.max.x, y)], Stroke::new(1.0, line));
                    y += step;
                }
            }
        }
    }
}

impl eframe::App for KarrentaApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        apply_mosaic_theme(ctx, self.data.settings.dark, self.data.settings.accent_idx);
        let accent = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;

        // Keyboard shortcut: Ctrl+Space -> Spotlight
        if ctx.input(|i| i.modifiers.ctrl && i.key_pressed(egui::Key::Space)) {
            self.spotlight_open = !self.spotlight_open;
            self.start_open = false;
        }

        // Timers: Focus & Snake & Telemetry
        if self.last_tick.elapsed() >= Duration::from_secs(1) {
            self.last_tick = Instant::now();
            if self.focus_running && self.focus_remaining > 0 {
                self.focus_remaining -= 1;
                if self.focus_remaining == 0 {
                    self.focus_running = false;
                    self.push_toast("Сессия Фокуса завершена! Сделай глоток воды.".into());
                }
            }
        }
        if self.open_windows.contains(&AppId::Games) && self.games_tab == 0 && !self.snake.over && self.last_snake.elapsed() >= Duration::from_millis(160) {
            self.last_snake = Instant::now();
            self.snake.step();
            if self.snake.score > self.data.snake_best {
                self.data.snake_best = self.snake.score;
                self.data.save();
            }
        }
        if self.last_sys_refresh.elapsed() >= Duration::from_secs(2) {
            self.last_sys_refresh = Instant::now();
            self.sys.refresh_cpu_usage();
            self.sys.refresh_memory();
        }
        ctx.request_repaint_after(Duration::from_millis(250));

        // Bottom Dock 7.9
        egui::TopBottomPanel::bottom("kos_dock")
            .exact_height(50.0)
            .frame(
                egui::Frame::NONE
                    .fill(if self.data.settings.dark { Color32::from_rgb(0x0E, 0x0E, 0x0E) } else { Color32::from_rgb(0xF5, 0xF5, 0xF5) })
                    .stroke(Stroke::new(2.0, if self.data.settings.dark { Color32::from_rgb(0x2E, 0x2E, 0x2E) } else { Color32::from_rgb(0x0A, 0x0A, 0x0A) }))
                    .inner_margin(egui::Margin::symmetric(10, 6)),
            )
            .show(ctx, |ui| {
                ui.horizontal_centered(|ui| {
                    let start_btn = egui::Button::new(RichText::new(" K.  Пуск ").strong().color(Color32::from_rgb(0x0A, 0x0A, 0x0A))).fill(accent);
                    if ui.add(start_btn).clicked() {
                        self.start_open = !self.start_open;
                        self.spotlight_open = false;
                    }
                    ui.separator();
                    for &id in ALL_APPS {
                        let open = self.open_windows.contains(&id);
                        let lbl = format!("{} {}", id.glyph(), self.app_title(id));
                        let btn = egui::Button::new(RichText::new(lbl).small())
                            .stroke(Stroke::new(if open { 2.0 } else { 1.0 }, if open { accent } else { Color32::from_rgb(0x3A, 0x3A, 0x3A) }));
                        if ui.add(btn).clicked() {
                            self.open_app(id);
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let now = chrono::Local::now();
                        ui.label(RichText::new(now.format("%H:%M").to_string()).monospace().strong());
                        if ui.button(if self.data.settings.dark { "☀" } else { "☾" }).on_hover_text("Переключить тему").clicked() {
                            self.data.settings.dark = !self.data.settings.dark;
                            self.data.save();
                        }
                        draw_frog_button(self, ui, 28.0);
                    });
                });
            });

        // Main Desktop Surface
        egui::CentralPanel::default().frame(egui::Frame::NONE).show(ctx, |ui| {
            let rect = ui.max_rect();
            self.draw_wallpaper(ui, rect);

            // Desktop clock + greeting + soulful phrase (top-right editorial block)
            let now = chrono::Local::now();
            let (greet, phrase) = self.soul.greeting_for_hour(now.hour(), &self.data.settings.name);
            let light_wall = self.data.settings.wallpaper == "editorial" || (self.data.settings.wallpaper == "grid" && !self.data.settings.dark);
            let desk_ink = if light_wall { Color32::from_rgb(0x0A, 0x0A, 0x0A) } else { Color32::from_rgb(0xFA, 0xFA, 0xFA) };

            egui::Area::new(egui::Id::new("kos_desktop_intro"))
                .fixed_pos(Pos2::new(rect.max.x - 420.0, rect.min.y + 28.0))
                .show(ctx, |ui| {
                    ui.with_layout(egui::Layout::top_down(egui::Align::RIGHT), |ui| {
                        ui.label(RichText::new(now.format("%H:%M").to_string()).size(54.0).strong().color(desk_ink));
                        ui.label(RichText::new(format!("{greet} · {}", now.format("%d.%m.%Y"))).size(15.0).color(desk_ink));
                        if ui.add(egui::Label::new(RichText::new(phrase).color(accent).size(13.0)).sense(egui::Sense::click())).on_hover_text("Нажмите для новой тёплой фразы").clicked() {
                            self.soul.next_phrase("desktop");
                        }
                    });
                });

            // Desktop shortcuts (left column)
            egui::Area::new(egui::Id::new("kos_desktop_icons"))
                .fixed_pos(Pos2::new(rect.min.x + 24.0, rect.min.y + 24.0))
                .show(ctx, |ui| {
                    for &id in &[AppId::Files, AppId::Notes, AppId::Terminal, AppId::Calculator, AppId::Games, AppId::Gallery, AppId::Settings, AppId::About] {
                        let btn = egui::Button::new(
                            RichText::new(format!("[{}]  {}", id.glyph(), self.app_title(id))).color(Color32::from_rgb(0xFA, 0xFA, 0xFA)),
                        )
                        .fill(Color32::from_rgba_unmultiplied(0x0A, 0x0A, 0x0A, 220))
                        .stroke(Stroke::new(2.0, Color32::from_rgb(0x2E, 0x2E, 0x2E)));
                        if ui.add_sized([156.0, 34.0], btn).clicked() {
                            self.open_app(id);
                        }
                        ui.add_space(6.0);
                    }
                });

            // Bottom-right signature + Frog Master companion
            egui::Area::new(egui::Id::new("kos_signature"))
                .fixed_pos(Pos2::new(rect.max.x - 310.0, rect.max.y - 60.0))
                .show(ctx, |ui| {
                    ui.horizontal(|ui| {
                        if self.data.settings.show_desktop_frog {
                            draw_frog_button(self, ui, 40.0);
                        }
                        egui::Frame::NONE
                            .fill(Color32::from_rgba_unmultiplied(0x0A, 0x0A, 0x0A, 230))
                            .stroke(Stroke::new(2.0, accent))
                            .inner_margin(egui::Margin::symmetric(10, 6))
                            .show(ui, |ui| {
                                ui.vertical(|ui| {
                                    ui.label(RichText::new(format!("KarrentaOS {VERSION} · {CODENAME}")).strong().small().color(Color32::WHITE));
                                    ui.label(RichText::new("100% Pure Rust · Karrenta Nova Studios").small().color(Color32::from_rgb(0xA3, 0xA3, 0xA3)));
                                });
                            });
                    });
                });
        });

        // Open App Windows
        let open_list = self.open_windows.clone();
        for id in open_list {
            open_app_window(self, ctx, id);
        }

        // Start Menu
        if self.start_open {
            egui::Window::new(format!("Пуск · KarrentaOS {VERSION}"))
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::LEFT_BOTTOM, [10.0, -56.0])
                .show(ctx, |ui| {
                    ui.label(RichText::new("RUST MY SOUL · 100% NATIVE RUST").small().color(accent));
                    ui.separator();
                    egui::Grid::new("start_grid").num_columns(3).spacing([8.0, 8.0]).show(ui, |ui| {
                        for (i, &id) in ALL_APPS.iter().enumerate() {
                            if ui.add_sized([116.0, 44.0], egui::Button::new(format!("{}\n{}", id.glyph(), self.app_title(id)))).clicked() {
                                self.open_app(id);
                            }
                            if (i + 1) % 3 == 0 {
                                ui.end_row();
                            }
                        }
                    });
                });
        }

        // Spotlight (Ctrl+Space)
        if self.spotlight_open {
            egui::Window::new("Поиск KarrentaOS (Ctrl+Space)")
                .collapsible(false)
                .resizable(false)
                .anchor(egui::Align2::CENTER_TOP, [0.0, 72.0])
                .show(ctx, |ui| {
                    ui.text_edit_singleline(&mut self.spotlight_query);
                    let q = self.spotlight_query.to_lowercase();
                    for &id in ALL_APPS {
                        let title = self.app_title(id);
                        if q.is_empty() || title.to_lowercase().contains(&q) || id.key().contains(&q) {
                            if ui.button(format!("[{}] {title}", id.glyph())).clicked() {
                                self.open_app(id);
                            }
                        }
                    }
                });
        }

        // Toast Notification
        if let Some((msg, at)) = self.toast.clone() {
            if at.elapsed() < Duration::from_secs(5) {
                egui::Area::new(egui::Id::new("kos_toast"))
                    .anchor(egui::Align2::CENTER_TOP, [0.0, 14.0])
                    .show(ctx, |ui| {
                        egui::Frame::NONE
                            .fill(Color32::from_rgb(0x0A, 0x0A, 0x0A))
                            .stroke(Stroke::new(2.0, accent))
                            .inner_margin(egui::Margin::symmetric(14, 8))
                            .show(ui, |ui| {
                                ui.label(RichText::new(msg).color(Color32::WHITE));
                            });
                    });
            } else {
                self.toast = None;
            }
        }
    }
}
