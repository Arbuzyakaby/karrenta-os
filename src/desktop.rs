//! KarrentaOS 8.0 «Weißlaternenstraße» — Native Rust Desktop Shell (Mosaic 8.0).

use crate::calc::{evaluate, AngleMode, CalcMode};
use crate::games::{Game2048, SnakeGame};
use crate::i18n::tr;
use crate::knfs::{FileKind, WorkspaceData};
use crate::packages::{Catalog, Store};
use crate::soul::{SoulEngine, CODENAME, VERSION};
use crate::theme::{
    apply_mosaic_theme, install_karrenta_fonts, load_embedded_textures, EmbeddedTextures, ACCENTS,
};
use crate::windows::Pane;
use serde::{Deserialize, Serialize};

use eframe::egui::{self, Color32, Pos2, Rect, Stroke, Vec2};
use std::time::Instant;
use sysinfo::System;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug, Serialize, Deserialize)]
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
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct View {
    pub tabs: Vec<String>,
    pub tab: usize,
    pub preview: bool,
    pub rename: String,
    pub history: bool,
    pub favorites: bool,
    pub linked: Option<String>,
    pub task_target: String,
    pub gallery_id: String,
    pub playing: bool,
    #[serde(skip)]
    pub confirm: bool,
    #[serde(skip)]
    pub last_edit: Option<String>,
    #[serde(skip)]
    pub note_remove: Option<String>,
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

    pub games_tab: usize,
    pub snake: SnakeGame,
    pub g2048: Game2048,
}
impl Default for View {
    fn default() -> Self {
        Self {
            tabs: vec!["home".into()],
            tab: 0,
            preview: false,
            rename: String::new(),
            history: false,
            favorites: false,
            linked: None,
            task_target: String::new(),
            gallery_id: String::new(),
            playing: false,
            confirm: false,
            last_edit: None,
            note_remove: None,
            files_folder: "home".into(),
            files_selected: None,
            files_new_name: String::new(),

            notes_selected: String::new(),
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

            games_tab: 0,
            snake: SnakeGame::new(),
            g2048: Game2048::new(),
        }
    }
}
pub struct KarrentaApp {
    pub store: Store,
    pub data: WorkspaceData,
    pub soul: SoulEngine,
    pub textures: EmbeddedTextures,
    pub panes: Vec<Pane>,
    pub serial: u64,
    pub view: View,
    pub active: bool,
    pub selection: usize,
    pub frog_open: bool,
    pub switch_keyboard: bool,
    pub switch: Option<usize>,
    pub preview_cache: std::collections::HashMap<String, egui::TextureHandle>,
    pub last_tick: Instant,
    pub last_snake: Instant,
    pub last_save: Instant,
    pub error: Option<String>,
    pub locked: bool,
    pub pending: Vec<(AppId, View)>,
    pub restore: Option<WorkspaceData>,
    pub last_session: Vec<u8>,
    pub cpu: Vec<f32>,
    pub jump: f64,
    pub start_open: bool,
    pub luch_open: bool,
    pub luch_query: String,
    pub toast: Option<(String, Instant)>,

    pub sys: System,
    pub last_sys_refresh: Instant,
}

impl KarrentaApp {
    pub fn from_ctx(ctx: &egui::Context) -> Self {
        Self::with_catalog(ctx, Catalog::default())
    }
    pub fn with_catalog(ctx: &egui::Context, catalog: Catalog) -> Self {
        let path = WorkspaceData::storage_path().expect("profile");
        Self::with_store(ctx, Store::open(&path, catalog))
    }
    #[doc(hidden)]
    pub fn inspection(ctx: &egui::Context) -> Self {
        let path = WorkspaceData::storage_path().expect("profile");
        let mut store = Store::open(&path, Catalog::default());
        store.skip();
        for id in crate::packages::optional() {
            store.fixture(id, |app, ui, id| {
                crate::apps::render(app, ui, id);
                false
            });
        }
        Self::with_store(ctx, store)
    }
    fn with_store(ctx: &egui::Context, store: Store) -> Self {
        install_karrenta_fonts(ctx);
        let path = WorkspaceData::storage_path().expect("profile");
        let (data, error) = match WorkspaceData::migrate(&path) {
            Ok(ws) => (ws, None),
            Err(e) => (
                WorkspaceData::default(),
                Some(format!("Ошибка KNFS · только чтение · {e}")),
            ),
        };
        let mut panes: Vec<Pane> = if data.settings.no_restore || error.is_some() {
            vec![]
        } else {
            std::fs::read(path.with_file_name("session-8.json"))
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or_default()
        };
        let mut ids = std::collections::HashSet::new();
        panes.retain(|p| {
            (store.has(p.kind) || store.pending(p.kind))
                && p.id > 0
                && p.id < u64::MAX / 2
                && ids.insert(p.id)
                && p.bounds.iter().all(|v| v.is_finite())
                && p.view.conv_cat < 4
                && p.view.conv_from < 5
                && p.view.conv_to < 5
                && match p.mode {
                    crate::windows::Layout::Grid(i, n) => i < n && n <= 10000,
                    _ => true,
                }
        });
        data.save();
        apply_mosaic_theme(ctx, data.settings.dark, data.settings.accent_idx);
        let textures = load_embedded_textures(ctx);
        let soul = SoulEngine {
            frog_pets: data.journal.pets,
            love_count: data.journal.love,
            cursor: 0,
        };
        let mut sys = System::new();
        sys.refresh_cpu_all();
        sys.refresh_memory();

        Self {
            store,
            data,
            soul,
            textures,
            serial: panes.iter().map(|w| w.id).max().unwrap_or(0),
            panes,
            view: View::default(),
            active: false,
            selection: 0,
            frog_open: false,
            switch_keyboard: false,
            switch: None,
            preview_cache: Default::default(),
            last_tick: Instant::now(),
            last_snake: Instant::now(),
            last_save: Instant::now(),
            locked: error.is_some(),
            error,
            pending: vec![],
            restore: None,
            last_session: vec![],
            cpu: vec![],
            jump: -1.,
            start_open: false,
            luch_open: false,
            luch_query: String::new(),
            toast: None,

            sys,
            last_sys_refresh: Instant::now(),
        }
    }

    pub fn app_title(&self, id: AppId) -> &'static str {
        tr(&self.data.settings.language, id.key())
    }

    pub fn open_app(&mut self, id: AppId) {
        self.launch(id, View::default());
    }
    pub fn launch(&mut self, id: AppId, view: View) {
        if !self.store.has(id) {
            self.push_toast(format!("Установите «{}» в Настройках", self.app_title(id)));
            return;
        }
        self.pending.push((id, view));
        self.dismiss();
    }
    pub fn dismiss(&mut self) {
        self.start_open = false;
        self.luch_open = false;
        self.frog_open = false;
        self.switch = None;
        self.switch_keyboard = false;
    }
    pub fn discover(&mut self, event: &str) {
        if !self.data.journal.finds.iter().any(|e| e == event) {
            self.data.journal.finds.push(event.into());
            self.data.save()
        }
    }
    pub fn pet(&mut self) {
        let (quote, _, n) = self.soul.pet_frog();
        let quote = if self.data.settings.lamps == 255 {
            "В темноте лучше видно звёзды."
        } else if self.panes.iter().any(|w| w.view.focus_running) {
            "Таймер идёт. Я пока посижу тихонько."
        } else if self.panes.len() >= 8 {
            "Столько окон! Кажется, я нашёл свой дом."
        } else {
            quote
        };
        self.discover("Первое знакомство");
        if n == 8 {
            self.discover("Восемь поглаживаний")
        }
        if self.panes.len() >= 8 {
            self.discover("Дом с восемью окнами")
        }
        self.push_toast(quote.into());
    }
    pub fn push_toast(&mut self, msg: String) {
        self.toast = Some((msg, Instant::now()));
    }

    pub fn run_terminal_command(&mut self, raw: &str) {
        self.view
            .term_lines
            .push(format!("rust@karrenta:/{}$ {raw}", self.view.term_cwd));
        let mut parts = raw.split_whitespace();
        let cmd = parts.next().unwrap_or("").to_ascii_lowercase();
        let rest: String = parts.collect::<Vec<_>>().join(" ");

        if !self.data.live(&self.view.term_cwd) {
            self.view.term_cwd = "home".into()
        }
        if matches!(cmd.as_str(), "mkdir" | "touch") {
            if let Err(msg) = self.data.check(&self.view.term_cwd, &rest, "") {
                self.view.term_lines.push(msg);
                return;
            }
        }
        let out = match cmd.as_str() {
            "help" => "Команды: help, ls, cd <dir>, pwd, cat <file>, mkdir <name>, touch <name>, calc <expr>, date, whoami, neofetch, sysinfo, rust, love, frog, soul, clear".into(),
            "clear" => {
                self.view.term_lines.clear();
                return;
            }
            "pwd" => format!("/{}", self.view.term_cwd),
            "whoami" => format!("{} (KarrentaOS 8.0 Pure Rust)", self.data.settings.name),
            "date" => chrono::Local::now().format("%d.%m.%Y %H:%M:%S").to_string(),
            "ls" => {
                let items: Vec<String> = self.data.list_folder(&self.view.term_cwd).iter().map(|f| f.name.clone()).collect();
                if items.is_empty() { "(пусто)".into() } else { items.join("   ") }
            }
            "cd" => {
                if rest==".." {self.view.term_cwd=self.data.entry(&self.view.term_cwd).map(|f|f.parent.clone()).unwrap_or("home".into());format!("/{}", self.view.term_cwd)}
                else if rest.is_empty() || rest == "~" || rest == "/" {
                    self.view.term_cwd = "home".into();
                    "/home".into()
                } else if let Some(f) = self.data.files.iter().find(|f| self.data.live(&f.id) && f.kind == FileKind::Folder && (f.id == rest || f.name.to_lowercase()==rest.to_lowercase())) {
                    self.view.term_cwd = f.id.clone();
                    format!("/{}", self.view.term_cwd)
                } else {
                    format!("Папка не найдена: {rest}")
                }
            }
            "cat" => {
                if let Some(f) = self.data.files.iter().find(|f| !f.deleted && f.parent == self.view.term_cwd && f.name.to_lowercase()==rest.to_lowercase()) {
                    if f.kind==FileKind::Text{f.content.clone()}else{"Это не текстовый файл".into()}
                } else {
                    format!("Файл не найден: {rest}")
                }
            }
            "mkdir" if !rest.is_empty() => {
                let cwd = self.view.term_cwd.clone();
                self.data.create_entry(&cwd, &rest, FileKind::Folder, "");
                self.data.save();
                format!("Создана папка: {rest}")
            }
            "touch" if !rest.is_empty() => {
                let cwd = self.view.term_cwd.clone();
                self.data.create_entry(&cwd, &rest, FileKind::Text, "");
                self.data.save();
                format!("Создан файл: {rest}")
            }
            "calc" => evaluate(&rest, AngleMode::Deg, 0.0).unwrap_or_else(|e| format!("Ошибка: {e}")),
            "neofetch" => format!(
                "  ╔════════════╗   OS     : KarrentaOS {VERSION} ({CODENAME})\n  ║  ██  ███   ║   Core   : 100% Native Rust (0% Web / 0% JS)\n  ║  ██ ██     ║   GUI    : Mosaic 8.0 (eframe / egui / resvg)\n  ║  ████      ║   Studio : Karrenta Nova Studios (Минск)\n  ║  ██ ██  ●  ║   Files  : {} объектов KNFS\n  ╚════════════╝   Soul   : {} тёплых фраз",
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
                format!("Лягушка-мастер (поглаживаний: {pets} · {rank}): «{q}»")
            }
            "soul" => format!("♥ {}", self.soul.next_phrase("desktop")),
            _ => format!("Неизвестная команда: {cmd}. Введите help."),
        };
        for l in out.lines() {
            self.view.term_lines.push(l.to_string());
        }
        if self.view.term_lines.len() > 160 {
            let drain = self.view.term_lines.len() - 160;
            self.view.term_lines.drain(0..drain);
        }
    }

    pub fn draw_wallpaper(&self, ui: &egui::Ui, rect: Rect) {
        let p = ui.painter();
        let accent = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        match self.data.settings.wallpaper.as_str() {
            "editorial" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0xFA, 0xFA, 0xFA));
                p.rect_filled(
                    Rect::from_min_size(rect.min, Vec2::new(rect.width(), 6.0)),
                    0.0,
                    accent,
                );
            }
            "grid" => {
                let bg = if self.data.settings.dark {
                    Color32::from_rgb(0x0D, 0x0D, 0x0D)
                } else {
                    Color32::from_rgb(0xF3, 0xF3, 0xF3)
                };
                let line = if self.data.settings.dark {
                    Color32::from_rgb(0x1E, 0x1E, 0x1E)
                } else {
                    Color32::from_rgb(0xDD, 0xDD, 0xDD)
                };
                p.rect_filled(rect, 0.0, bg);
                let step = 48.0;
                let mut x = rect.min.x;
                while x < rect.max.x {
                    p.line_segment(
                        [Pos2::new(x, rect.min.y), Pos2::new(x, rect.max.y)],
                        Stroke::new(1.0_f32, line),
                    );
                    x += step;
                }
                let mut y = rect.min.y;
                while y < rect.max.y {
                    p.line_segment(
                        [Pos2::new(rect.min.x, y), Pos2::new(rect.max.x, y)],
                        Stroke::new(1.0_f32, line),
                    );
                    y += step;
                }
            }
            "frog" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x11, 0x17, 0x23));
                if let Some(tex) = &self.textures.frog {
                    let side = rect.height().min(rect.width()) * 0.72;
                    let r = Rect::from_center_size(rect.center(), Vec2::splat(side));
                    p.image(
                        tex.id(),
                        r,
                        Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                        Color32::WHITE,
                    );
                }
            }
            "obsidian" => {
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x0A, 0x0A, 0x0A));
                p.rect_filled(
                    Rect::from_min_size(
                        Pos2::new(rect.max.x - 160.0, rect.min.y),
                        Vec2::new(12.0, rect.height()),
                    ),
                    0.0,
                    accent,
                );
            }
            _ => {
                // Retain the 7.9 Rust wallpaper as a selectable option.
                p.rect_filled(rect, 0.0, Color32::from_rgb(0x0A, 0x0A, 0x0A));
                let spine_x = rect.min.x + (rect.width() * 0.06).max(48.0);
                p.rect_filled(
                    Rect::from_min_max(
                        Pos2::new(spine_x, rect.min.y),
                        Pos2::new(spine_x + 8.0, rect.max.y),
                    ),
                    0.0,
                    accent,
                );
                p.rect_filled(
                    Rect::from_min_max(
                        Pos2::new(spine_x + 8.0, rect.min.y),
                        Pos2::new(spine_x + 12.0, rect.max.y),
                    ),
                    0.0,
                    Color32::from_rgb(0xEA, 0x58, 0x0C),
                );
                let step = 64.0;
                let line = Color32::from_rgb(0x18, 0x18, 0x18);
                let mut x = rect.min.x;
                while x < rect.max.x {
                    p.line_segment(
                        [Pos2::new(x, rect.min.y), Pos2::new(x, rect.max.y)],
                        Stroke::new(1.0_f32, line),
                    );
                    x += step;
                }
                let mut y = rect.min.y;
                while y < rect.max.y {
                    p.line_segment(
                        [Pos2::new(rect.min.x, y), Pos2::new(rect.max.x, y)],
                        Stroke::new(1.0_f32, line),
                    );
                    y += step;
                }
            }
        }
    }
}
