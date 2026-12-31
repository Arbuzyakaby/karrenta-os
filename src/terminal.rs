//! KarrentaOS 8.2 «I Kissed Lstick» — krsh 4.0 Extended System Shell & Pure TTY Mode.

use crate::agent::{ask_agent, AgentSource};
use crate::calc::{evaluate, AngleMode};
use crate::desktop::{KarrentaApp, ALL_APPS};
use crate::i18n::LANGUAGES;
use crate::knfs::{FileKind, TaskItem};
use crate::kpm::{app_by_name, run_kpm_cli};
use crate::notes::Note;
use crate::soul::{SoulEngine, CODENAME, VERSION};
use crate::theme::{ACCENTS, WALLPAPERS};
use crate::windows::Layout;
use eframe::egui::{self, Color32, RichText, Stroke};

const FROG_ASCII: &str = "\
      @..@        Лягушка-мастер 2.1 (TTY)\n\
     (----)       KarrentaOS 8.2 «I Kissed Lstick»\n\
    ( >__< )      100% Native Rust · 0% Web\n\
    ^^ ~~ ^^";

pub const COMMANDS: &[&str] = &[
    "help", "clear", "ls", "cd", "pwd", "cat", "mkdir", "touch", "rm", "mv", "cp", "write",
    "append", "find", "tree", "stat", "trash", "backup", "kpm", "gui", "tty", "theme", "accent",
    "wallpaper", "lang", "name", "lamps", "frog", "motion", "ps", "windows", "open", "close",
    "min", "max", "tile", "snap", "notes", "tasks", "focus", "agent", "ask", "calc", "date",
    "whoami", "neofetch", "sysinfo", "uptime", "env", "history", "rust", "love", "soul", "never",
    "reboot",
];

pub fn execute_and_capture(app: &mut KarrentaApp, raw: &str) -> String {
    dispatch(app, raw, true)
}

pub fn run_command(app: &mut KarrentaApp, raw: &str) {
    dispatch(app, raw, false);
}

fn dispatch(app: &mut KarrentaApp, raw: &str, capture: bool) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if !capture && app.view.term_history.last().map(|s| s.as_str()) != Some(trimmed) {
        app.view.term_history.push(trimmed.to_string());
        if app.view.term_history.len() > 100 {
            app.view.term_history.remove(0);
        }
    }
    if !capture {
        app.view.term_hist_pos = None;
        app.view.term_lines.push(format!("rust@karrenta:/{}$ {trimmed}", app.view.term_cwd));
    }

    let tokens: Vec<&str> = trimmed.split_whitespace().collect();
    let cmd = tokens.first().copied().unwrap_or("").to_ascii_lowercase();
    let args = if tokens.len() > 1 { &tokens[1..] } else { &[] };
    let rest = args.join(" ");

    if !app.data.live(&app.view.term_cwd) {
        app.view.term_cwd = "home".into();
    }

    let out: String = match cmd.as_str() {
        "help" => help_text(args.first().copied()),
        "clear" | "cls" => {
            app.view.term_lines.clear();
            return String::new();
        }
        "pwd" => format!("/{}", app.view.term_cwd),
        "whoami" => format!(
            "{} (KarrentaOS {VERSION} «{CODENAME}» · Pure Rust)",
            app.data.settings.name
        ),
        "date" => chrono::Local::now().format("%d.%m.%Y %H:%M:%S").to_string(),
        "uptime" => {
            let secs = app.started_at.elapsed().as_secs();
            format!(
                "up {:02}h {:02}m {:02}s · режим: {}",
                secs / 3600,
                (secs % 3600) / 60,
                secs % 60,
                if app.data.settings.terminal_only {
                    "TTY0 (без GUI)"
                } else {
                    "Мозаика 8.2"
                }
            )
        }
        "env" => format!(
            "KOS_VERSION={VERSION}\nKOS_CODENAME={CODENAME}\nKOS_USER={}\nKOS_LANG={}\nKOS_GUI={}\nKOS_THEME={}\nKOS_WALLPAPER={}\nKOS_CWD=/{}",
            app.data.settings.name,
            app.data.settings.language,
            if app.data.settings.terminal_only { "off" } else { "on" },
            if app.data.settings.dark { "dark" } else { "light" },
            app.data.settings.wallpaper,
            app.view.term_cwd
        ),
        "history" => app
            .view
            .term_history
            .iter()
            .enumerate()
            .map(|(i, h)| format!("{:>3}  {h}", i + 1))
            .collect::<Vec<_>>()
            .join("\n"),

        // --- Filesystem (KNFS 3.0) ---
        "ls" => {
            let long = args.contains(&"-l");
            let items = app.data.list_folder(&app.view.term_cwd);
            if items.is_empty() {
                "(пусто)".into()
            } else if long {
                items
                    .iter()
                    .map(|f| {
                        let k = match f.kind {
                            FileKind::Folder => "DIR ",
                            FileKind::Text => "TXT ",
                            FileKind::Image => "IMG ",
                            FileKind::Binary => "BIN ",
                        };
                        format!(
                            "{k} {:>7} Б  {}  {}",
                            f.content.len(),
                            if f.favorite { "★" } else { " " },
                            f.name
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            } else {
                items
                    .iter()
                    .map(|f| {
                        if f.kind == FileKind::Folder {
                            format!("{}/", f.name)
                        } else {
                            f.name.clone()
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("   ")
            }
        }
        "cd" => {
            if rest == ".." {
                app.view.term_cwd = app
                    .data
                    .entry(&app.view.term_cwd)
                    .map(|f| f.parent.clone())
                    .unwrap_or_else(|| "home".into());
                format!("/{}", app.view.term_cwd)
            } else if rest.is_empty() || rest == "~" || rest == "/" {
                app.view.term_cwd = "home".into();
                "/home".into()
            } else if let Some(f) = app
                .data
                .files
                .iter()
                .find(|f| {
                    app.data.live(&f.id)
                        && f.kind == FileKind::Folder
                        && f.parent == app.view.term_cwd
                        && (f.id == rest || f.name.eq_ignore_ascii_case(&rest))
                })
                .or_else(|| {
                    app.data.files.iter().find(|f| {
                        app.data.live(&f.id)
                            && f.kind == FileKind::Folder
                            && (f.id == rest || f.name.to_lowercase() == rest.to_lowercase())
                    })
                })
            {
                app.view.term_cwd = f.id.clone();
                format!("/{}", app.view.term_cwd)
            } else {
                format!("Папка не найдена: {rest}")
            }
        }
        "cat" => {
            if let Some(f) = app.data.files.iter().find(|f| {
                app.data.live(&f.id)
                    && f.parent == app.view.term_cwd
                    && f.name.to_lowercase() == rest.to_lowercase()
            }) {
                if f.kind == FileKind::Text {
                    f.content.clone()
                } else {
                    "Это не текстовый файл".into()
                }
            } else {
                format!("Файл не найден: {rest}")
            }
        }
        "mkdir" => {
            if rest.is_empty() {
                "Использование: mkdir <имя>".into()
            } else if let Err(e) = app.data.check(&app.view.term_cwd, &rest, "") {
                e
            } else {
                let cwd = app.view.term_cwd.clone();
                app.data.create_entry(&cwd, &rest, FileKind::Folder, "");
                app.data.save();
                format!("Создана папка: {rest}")
            }
        }
        "touch" => {
            if rest.is_empty() {
                "Использование: touch <имя>".into()
            } else if let Err(e) = app.data.check(&app.view.term_cwd, &rest, "") {
                e
            } else {
                let cwd = app.view.term_cwd.clone();
                app.data.create_entry(&cwd, &rest, FileKind::Text, "");
                app.data.save();
                format!("Создан файл: {rest}")
            }
        }
        "write" | "append" => {
            if args.len() < 2 {
                format!("Использование: {cmd} <файл> <текст>")
            } else {
                let target = args[0];
                let body = args[1..].join(" ");
                if let Some(f) = app.data.files.iter_mut().find(|f| {
                    !f.deleted
                        && f.parent == app.view.term_cwd
                        && f.name.to_lowercase() == target.to_lowercase()
                }) {
                    if f.kind != FileKind::Text {
                        "Файл не текстовый".into()
                    } else {
                        let next = if cmd == "append" && !f.content.is_empty() {
                            format!("{}\n{body}", f.content)
                        } else {
                            body
                        };
                        f.edit(next, true);
                        app.data.save();
                        format!("Обновлён файл: {}", target)
                    }
                } else {
                    let cwd = app.view.term_cwd.clone();
                    match app.data.check(&cwd, target, "") {
                        Ok(()) => {
                            app.data.create_entry(&cwd, target, FileKind::Text, &body);
                            app.data.save();
                            format!("Создан и записан файл: {target}")
                        }
                        Err(e) => e,
                    }
                }
            }
        }
        "rm" => {
            if rest.is_empty() {
                "Использование: rm <имя>".into()
            } else if let Some(id) = app
                .data
                .files
                .iter()
                .find(|f| {
                    app.data.live(&f.id)
                        && f.parent == app.view.term_cwd
                        && f.name.to_lowercase() == rest.to_lowercase()
                })
                .map(|f| f.id.clone())
            {
                app.data.soft_delete(&id);
                app.data.save();
                format!("Перемещено в корзину: {rest}")
            } else {
                format!("Объект не найден: {rest}")
            }
        }
        "mv" => {
            if args.len() < 2 {
                "Использование: mv <старое_имя> <новое_имя>".into()
            } else if let Some(id) = app
                .data
                .files
                .iter()
                .find(|f| {
                    app.data.live(&f.id)
                        && f.parent == app.view.term_cwd
                        && f.name.to_lowercase() == args[0].to_lowercase()
                })
                .map(|f| f.id.clone())
            {
                let cwd = app.view.term_cwd.clone();
                match app.data.relocate(&id, &cwd, args[1]) {
                    Ok(()) => {
                        app.data.save();
                        format!("Переименовано: {} -> {}", args[0], args[1])
                    }
                    Err(e) => e,
                }
            } else {
                format!("Объект не найден: {}", args[0])
            }
        }
        "cp" => {
            if args.len() < 2 {
                "Использование: cp <источник> <копия>".into()
            } else if let Some(src) = app
                .data
                .files
                .iter()
                .find(|f| {
                    app.data.live(&f.id)
                        && f.parent == app.view.term_cwd
                        && f.name.to_lowercase() == args[0].to_lowercase()
                })
                .cloned()
            {
                let cwd = app.view.term_cwd.clone();
                match app.data.check(&cwd, args[1], "") {
                    Ok(()) => {
                        let new_id =
                            app.data.create_entry(&cwd, args[1], src.kind, &src.content);
                        if let Some(dst) = app.data.files.iter_mut().find(|f| f.id == new_id) {
                            dst.asset_key = src.asset_key;
                        }
                        app.data.save();
                        format!("Скопировано: {} -> {}", args[0], args[1])
                    }
                    Err(e) => e,
                }
            } else {
                format!("Источник не найден: {}", args[0])
            }
        }
        "find" => {
            let q = rest.to_lowercase();
            if q.is_empty() {
                "Использование: find <запрос>".into()
            } else {
                let hits: Vec<String> = app
                    .data
                    .files
                    .iter()
                    .filter(|f| {
                        app.data.live(&f.id)
                            && (f.name.to_lowercase().contains(&q)
                                || f.kind == FileKind::Text
                                    && f.content.to_lowercase().contains(&q))
                    })
                    .map(|f| format!("/{}/{}", f.parent, f.name))
                    .collect();
                if hits.is_empty() {
                    "Ничего не найдено.".into()
                } else {
                    hits.join("\n")
                }
            }
        }
        "tree" => {
            let mut lines = vec![format!("/{}", app.view.term_cwd)];
            build_tree(app, &app.view.term_cwd, "", &mut lines, 0);
            lines.join("\n")
        }
        "stat" => {
            if let Some(f) = app.data.files.iter().find(|f| {
                app.data.live(&f.id)
                    && f.parent == app.view.term_cwd
                    && f.name.to_lowercase() == rest.to_lowercase()
            }) {
                format!(
                    "ID: {}\nИмя: {}\nТип: {:?}\nРазмер: {} Б\nРевизий: {}\nИзбранное: {}",
                    f.id,
                    f.name,
                    f.kind,
                    f.content.len(),
                    f.history.len(),
                    f.favorite
                )
            } else {
                format!("Файл не найден: {rest}")
            }
        }
        "trash" => match args.first().copied().unwrap_or("list") {
            "empty" | "clear" => {
                app.data.empty_trash();
                app.data.save();
                "Корзина очищена.".into()
            }
            "restore" => {
                let target = args.get(1..).unwrap_or(&[]).join(" ").to_lowercase();
                if let Some(id) = app
                    .data
                    .list_trash()
                    .iter()
                    .find(|f| f.name.to_lowercase() == target || f.id == target)
                    .map(|f| f.id.clone())
                {
                    app.data.restore(&id);
                    app.data.save();
                    "Объект восстановлен из корзины.".into()
                } else {
                    "Объект не найден в корзине.".into()
                }
            }
            _ => {
                let items: Vec<String> = app
                    .data
                    .list_trash()
                    .iter()
                    .map(|f| format!("  {} ({})", f.name, f.id))
                    .collect();
                if items.is_empty() {
                    "Корзина пуста.".into()
                } else {
                    items.join("\n")
                }
            }
        },
        "backup" => match app.data.backup() {
            Ok(p) => format!("Резервная копия KNFS сохранена: {}", p.display()),
            Err(e) => format!("Ошибка: {e}"),
        },

        // --- Package Manager (KPM) ---
        "kpm" => run_kpm_cli(app, args),

        // --- GUI / TTY control ---
        "gui" => match args.first().copied().unwrap_or("status") {
            "off" | "disable" | "0" => {
                app.data.settings.terminal_only = true;
                app.data.save();
                "GUI отключён. Активен режим TTY0 (только терминал). Для возврата введите: gui on"
                    .into()
            }
            "on" | "enable" | "1" => {
                app.data.settings.terminal_only = false;
                app.data.save();
                "GUI Мозаика 8.2 включён.".into()
            }
            _ => format!(
                "GUI сейчас: {} (используйте `gui on` или `gui off`)",
                if app.data.settings.terminal_only {
                    "OFF (TTY-only)"
                } else {
                    "ON (Мозаика 8.2)"
                }
            ),
        },
        "tty" | "headless" => {
            app.data.settings.terminal_only = !app.data.settings.terminal_only;
            app.data.save();
            if app.data.settings.terminal_only {
                "Переключено в режим TTY0 (GUI полностью отключён). Введите `gui on` для возврата."
                    .into()
            } else {
                "Возврат в графическую среду Мозаика 8.2.".into()
            }
        }

        // --- System Settings Control ---
        "theme" => match args.first().copied().unwrap_or("toggle") {
            "dark" | "obsidian" => {
                app.data.settings.dark = true;
                app.data.save();
                "Тема: Тёмная (Obsidian Brutal)".into()
            }
            "light" | "paper" => {
                app.data.settings.dark = false;
                app.data.save();
                "Тема: Светлая (Neubrutalism Paper)".into()
            }
            _ => {
                app.data.settings.dark = !app.data.settings.dark;
                app.data.save();
                format!(
                    "Тема переключена: {}",
                    if app.data.settings.dark { "Тёмная" } else { "Светлая" }
                )
            }
        },
        "accent" => {
            if let Some(arg) = args.first().copied() {
                let idx = arg.parse::<usize>().ok().or_else(|| {
                    let q = arg.to_lowercase();
                    ACCENTS
                        .iter()
                        .position(|(name, _)| name.to_lowercase().contains(&q))
                });
                if let Some(i) = idx.filter(|&i| i < ACCENTS.len()) {
                    app.data.settings.accent_idx = i;
                    app.data.save();
                    format!("Акцент: [{}] {}", i, ACCENTS[i].0)
                } else {
                    ACCENTS
                        .iter()
                        .enumerate()
                        .map(|(i, (n, _))| format!("  {i} — {n}"))
                        .collect::<Vec<_>>()
                        .join("\n")
                }
            } else {
                ACCENTS
                    .iter()
                    .enumerate()
                    .map(|(i, (n, _))| {
                        format!(
                            "  {} {i} — {n}",
                            if i == app.data.settings.accent_idx { "*" } else { " " }
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            }
        }
        "wallpaper" => {
            if let Some(arg) = args.first().copied() {
                if WALLPAPERS.iter().any(|(id, _)| *id == arg) {
                    app.data.settings.wallpaper = arg.to_string();
                    app.data.save();
                    format!("Обои изменены на: {arg}")
                } else {
                    format!(
                        "Доступные обои: {}",
                        WALLPAPERS.iter().map(|(id, _)| *id).collect::<Vec<_>>().join(", ")
                    )
                }
            } else {
                format!(
                    "Текущие обои: {}\nДоступны: {}",
                    app.data.settings.wallpaper,
                    WALLPAPERS.iter().map(|(id, _)| *id).collect::<Vec<_>>().join(", ")
                )
            }
        }
        "lang" => {
            if let Some(code) = args.first().copied() {
                if LANGUAGES.iter().any(|(c, _)| *c == code) {
                    app.data.settings.language = code.to_string();
                    app.data.save();
                    format!("Язык изменён на: {code}")
                } else {
                    format!(
                        "Доступные языки: {}",
                        LANGUAGES.iter().map(|(c, _)| *c).collect::<Vec<_>>().join(", ")
                    )
                }
            } else {
                format!("Текущий язык: {}", app.data.settings.language)
            }
        }
        "name" => {
            if rest.is_empty() {
                format!("Имя профиля: {}", app.data.settings.name)
            } else {
                app.data.settings.name = rest.clone();
                app.data.save();
                format!("Имя профиля обновлено: {rest}")
            }
        }
        "motion" => match args.first().copied().unwrap_or("status") {
            "off" => {
                app.data.settings.still = true;
                app.data.save();
                "Анимации отключены.".into()
            }
            "on" => {
                app.data.settings.still = false;
                app.data.save();
                "Анимации включены.".into()
            }
            _ => format!(
                "Анимации: {}",
                if app.data.settings.still { "OFF" } else { "ON" }
            ),
        },
        "lamps" => match args.first().copied().unwrap_or("status") {
            "off" => {
                app.data.settings.lamps = 255;
                app.data.save();
                app.discover("Погасли все восемь фонарей");
                "Все 8 фонарей погашены.".into()
            }
            "on" => {
                app.data.settings.lamps = 0;
                app.data.save();
                "Все 8 фонарей зажжены.".into()
            }
            n => {
                if let Ok(idx) = n.parse::<u8>() {
                    if idx < 8 {
                        app.data.settings.lamps ^= 1 << idx;
                        app.data.save();
                        format!("Фонарь #{idx} переключён.")
                    } else {
                        "Номер фонаря от 0 до 7.".into()
                    }
                } else {
                    let lit = (0..8).filter(|i| app.data.settings.lamps & (1 << i) == 0).count();
                    format!("Горит фонарей: {lit} / 8 (используйте lamps on | off | 0..7)")
                }
            }
        },

        // --- Window Management ---
        "ps" | "windows" => {
            if app.panes.is_empty() {
                "Открытых окон нет.".into()
            } else {
                app.panes
                    .iter()
                    .map(|p| {
                        format!(
                            "  #{:<3} {:<12} {:<16} {:?} {}",
                            p.id,
                            p.kind.key(),
                            app.app_title(p.kind),
                            p.mode,
                            if p.minimized { "[свёрнуто]" } else { "" }
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            }
        }
        "open" | "launch" => {
            if let Some(target) = args.first().copied() {
                if let Some(id) = app_by_name(target) {
                    if app.data.settings.terminal_only {
                        "GUI отключён. Введите `gui on`, чтобы открывать окна приложений.".into()
                    } else if app.store.has(id) {
                        app.open_app(id);
                        format!("Открыто приложение: {}", app.app_title(id))
                    } else {
                        format!(
                            "Приложение «{}» не установлено. Установите: kpm install {}",
                            app.app_title(id),
                            id.key()
                        )
                    }
                } else {
                    format!(
                        "Неизвестное приложение: {target}. Доступны: {}",
                        ALL_APPS.iter().map(|a| a.key()).collect::<Vec<_>>().join(", ")
                    )
                }
            } else {
                "Использование: open <приложение>".into()
            }
        }
        "close" => match args.first().copied() {
            Some("all") => {
                let n = app.panes.len();
                app.panes.clear();
                format!("Закрыто окон: {n}")
            }
            Some(num) => {
                if let Ok(id) = num.parse::<u64>() {
                    let before = app.panes.len();
                    app.panes.retain(|p| p.id != id);
                    if app.panes.len() < before {
                        format!("Окно #{id} закрыто.")
                    } else {
                        format!("Окно #{id} не найдено.")
                    }
                } else {
                    "Использование: close <id|all>".into()
                }
            }
            None => "Использование: close <id|all>".into(),
        },
        "min" | "max" => {
            if let Some(Ok(id)) = args.first().map(|s| s.parse::<u64>()) {
                if let Some(p) = app.panes.iter_mut().find(|p| p.id == id) {
                    if cmd == "min" {
                        p.minimized = true;
                        format!("Окно #{id} свёрнуто.")
                    } else {
                        p.minimized = false;
                        p.mode = Layout::Full;
                        format!("Окно #{id} развёрнуто.")
                    }
                } else {
                    format!("Окно #{id} не найдено.")
                }
            } else {
                format!("Использование: {cmd} <id>")
            }
        }
        "snap" => {
            if args.len() >= 2 {
                if let Ok(id) = args[0].parse::<u64>() {
                    let mode = match args[1] {
                        "left" => Some(Layout::Left),
                        "right" => Some(Layout::Right),
                        "full" => Some(Layout::Full),
                        "free" => Some(Layout::Free),
                        _ => None,
                    };
                    if let (Some(m), Some(p)) = (mode, app.panes.iter_mut().find(|p| p.id == id)) {
                        p.mode = m;
                        p.minimized = false;
                        format!("Окно #{id} -> {m:?}")
                    } else {
                        "Использование: snap <id> <left|right|full|free>".into()
                    }
                } else {
                    "Укажите числовой id окна".into()
                }
            } else {
                "Использование: snap <id> <left|right|full|free>".into()
            }
        }
        "tile" => {
            app.tile();
            "Окна разложены мозаикой.".into()
        }

        // --- Notes & Tasks CLI ---
        "notes" => match args.first().copied().unwrap_or("list") {
            "new" => {
                let title = args.get(1..).unwrap_or(&[]).join(" ");
                if title.is_empty() {
                    "Использование: notes new <заголовок>".into()
                } else {
                    app.data.notes.insert(
                        0,
                        Note {
                            id: format!(
                                "note_{}",
                                chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
                            ),
                            title: title.clone(),
                            body: String::new(),
                            pinned: false,
                            updated_at: chrono::Local::now().timestamp(),
                        },
                    );
                    app.data.save();
                    format!("Создана заметка: {title}")
                }
            }
            _ => app
                .data
                .notes
                .iter()
                .enumerate()
                .map(|(i, n)| format!("  [{}] {}{}", i + 1, if n.pinned { "★ " } else { "" }, n.title))
                .collect::<Vec<_>>()
                .join("\n"),
        },
        "tasks" => match args.first().copied().unwrap_or("list") {
            "add" => {
                let text = args.get(1..).unwrap_or(&[]).join(" ");
                if text.is_empty() {
                    "Использование: tasks add <текст>".into()
                } else {
                    app.data.tasks.push(TaskItem {
                        id: format!(
                            "t_{}",
                            chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
                        ),
                        text: text.clone(),
                        done: false,
                    });
                    app.data.save();
                    format!("Задача добавлена: {text}")
                }
            }
            "done" => {
                if let Some(Ok(idx)) = args.get(1).map(|s| s.parse::<usize>()) {
                    if idx >= 1 && idx <= app.data.tasks.len() {
                        app.data.tasks[idx - 1].done = !app.data.tasks[idx - 1].done;
                        app.data.save();
                        format!("Задача #{idx} обновлена.")
                    } else {
                        "Неверный номер задачи.".into()
                    }
                } else {
                    "Использование: tasks done <номер>".into()
                }
            }
            _ => app
                .data
                .tasks
                .iter()
                .enumerate()
                .map(|(i, t)| format!("  [{}] [{}] {}", i + 1, if t.done { "x" } else { " " }, t.text))
                .collect::<Vec<_>>()
                .join("\n"),
        },

        // --- Synced Agent CLI ---
        "agent" | "ask" | "ai" => {
            if rest.is_empty() {
                "Использование: agent <вопрос> (диалог синхронизируется с Десктопом)".into()
            } else {
                let reply = ask_agent(app, AgentSource::Terminal, &rest);
                format!("[Агент «Искра» · синхронизировано с Десктопом]\n{reply}")
            }
        }

        // --- System info & Soul ---
        "calc" => evaluate(&rest, AngleMode::Deg, 0.0).unwrap_or_else(|e| format!("Ошибка: {e}")),
        "neofetch" => format!(
            "  ╔════════════╗   OS     : KarrentaOS {VERSION} ({CODENAME})\n  \
             ║  ██  ███   ║   Core   : 100% Native Rust (0% Web / 0% JS)\n  \
             ║  ██ ██     ║   Style  : Neubrutalism · Mosaic 8.2\n  \
             ║  ████      ║   Shell  : krsh 4.0 ({})\n  \
             ║  ██ ██  ■  ║   KPM    : {} модулей .kosapp · {} пакетов\n  \
             ╚════════════╝   Soul   : {} фраз · Agent Sync ON",
            if app.data.settings.terminal_only { "TTY0" } else { "GUI" },
            app.store.visible().len(),
            app.data.kpm.installed.len(),
            SoulEngine::total_phrases()
        ),
        "sysinfo" => format!(
            "CPU: {:.1}% ({} потоков) | RAM: {:.2}/{:.2} ГБ | Окна: {} | KNFS: {}",
            app.sys.global_cpu_usage(),
            app.sys.cpus().len(),
            app.sys.used_memory() as f64 / 1e9,
            app.sys.total_memory() as f64 / 1e9,
            app.panes.len(),
            app.data.files.len()
        ),
        "rust" => "[T]RUST MY SOUL — 100% чистый Rust, 0 байт JS/HTML/CSS/WebView2. I Kissed Lstick!".into(),
        "never" => "I Kissed Lstick — KarrentaOS 8.2 · Neubrutalism, KPM, krsh 4.0 и синхронизированный агент.".into(),
        "love" => {
            let (cnt, msg) = app.soul.send_love();
            format!("♥ [{cnt}] {msg}")
        }
        "frog" => match args.first().copied() {
            Some("hide") => {
                app.data.settings.show_desktop_frog = false;
                app.data.save();
                "Лягушка-мастер скрыта с рабочего стола.".into()
            }
            Some("show") => {
                app.data.settings.show_desktop_frog = true;
                app.data.save();
                "Лягушка-мастер вернулась на рабочий стол.".into()
            }
            _ => {
                let (q, rank, pets) = app.soul.pet_frog();
                format!("{FROG_ASCII}\nПоглаживаний: {pets} · {rank}\n«{q}»")
            }
        },
        "soul" => format!("♥ {}", app.soul.next_phrase("desktop")),
        "reboot" => {
            app.panes.clear();
            app.dismiss();
            "Сеанс окон сброшен. Ядро KarrentaOS 8.2 работает штатно.".into()
        }
        _ => format!("Неизвестная команда: {cmd}. Введите help."),
    };

    if capture { return out; }
    for l in out.lines() {
        app.view.term_lines.push(l.to_string());
    }
    if app.view.term_lines.len() > 260 {
        let drain = app.view.term_lines.len() - 260;
        app.view.term_lines.drain(0..drain);
    }
    String::new()
}

fn build_tree(app: &KarrentaApp, parent: &str, prefix: &str, out: &mut Vec<String>, depth: usize) {
    if depth > 6 {
        return;
    }
    let items: Vec<(String, String, FileKind)> = app
        .data
        .list_folder(parent)
        .into_iter()
        .map(|f| (f.id.clone(), f.name.clone(), f.kind.clone()))
        .collect();
    let len = items.len();
    for (i, (id, name, kind)) in items.into_iter().enumerate() {
        let last = i + 1 == len;
        let branch = if last { "└── " } else { "├── " };
        let suffix = if kind == FileKind::Folder { "/" } else { "" };
        out.push(format!("{prefix}{branch}{name}{suffix}"));
        if kind == FileKind::Folder {
            let next_prefix = format!("{prefix}{}", if last { "    " } else { "│   " });
            build_tree(app, &id, &next_prefix, out, depth + 1);
        }
    }
}

fn help_text(topic: Option<&str>) -> String {
    match topic {
        Some("fs") => "Файлы KNFS: ls [-l], cd <dir>, pwd, cat <f>, mkdir <d>, touch <f>, write <f> <txt>, append <f> <txt>, rm <f>, mv <a> <b>, cp <a> <b>, find <q>, tree, stat <f>, trash [list|restore|empty], backup".into(),
        Some("sys") => "Система: gui <on|off|status>, tty, theme <dark|light|toggle>, accent [0-6], wallpaper [id], lang [code], name <str>, lamps <on|off|0..7>, motion <on|off>, frog [show|hide], sysinfo, neofetch, uptime, env, reboot".into(),
        Some("win") => "Окна: ps / windows, open <app>, close <id|all>, min <id>, max <id>, snap <id> <left|right|full|free>, tile".into(),
        Some("kpm") => "Менеджер пакетов KPM: kpm help | list | installed | search <q> | info <pkg> | install <pkg|all> | remove <pkg> | update | upgrade | verify | doctor | create <name>".into(),
        Some("agent") => "Агент «Искра»: agent <вопрос> | ask <вопрос> (диалог синхронизируется с Десктопом, Блокнотом, Настройками и Кодом)".into(),
        _ => "krsh 4.0 — Расширенное управление KarrentaOS 8.2\n\
              Разделы справки: help fs | help sys | help win | help kpm | help agent\n\
              Быстрые команды:\n\
                kpm list / kpm install <pkg>  — менеджер пакетов KPM\n\
                gui off / gui on / tty        — отключить/включить GUI (режим только терминал)\n\
                agent <запрос>                — синхронизируемый агент «Искра»\n\
                ls, cd, cat, tree, ps, open, theme, accent, wallpaper, notes, tasks, neofetch, frog, rust, clear".into(),
    }
}

pub fn autocomplete(app: &KarrentaApp, input: &str) -> Option<String> {
    let trimmed = input.trim_start();
    if trimmed.is_empty() {
        return None;
    }
    if !trimmed.contains(' ') {
        return COMMANDS
            .iter()
            .find(|c| c.starts_with(trimmed) && **c != trimmed)
            .map(|c| format!("{c} "));
    }
    let (head, tail) = trimmed.rsplit_once(' ')?;
    if tail.is_empty() {
        return None;
    }
    let low = tail.to_lowercase();
    if let Some(f) = app
        .data
        .list_folder(&app.view.term_cwd)
        .into_iter()
        .find(|f| f.name.to_lowercase().starts_with(&low))
    {
        return Some(format!("{head} {}", f.name));
    }
    if let Some(a) = ALL_APPS.iter().find(|a| a.key().starts_with(&low)) {
        return Some(format!("{head} {}", a.key()));
    }
    None
}

/// Full-screen pure terminal mode when GUI (`Мозаика`) is completely disabled.
pub fn render_tty_mode(app: &mut KarrentaApp, ctx: &egui::Context) {
    let accent = Color32::from_rgb(0xFF, 0xEB, 0x3B);
    let coral = Color32::from_rgb(0xFF, 0x52, 0x52);
    let bg = Color32::from_rgb(0x08, 0x08, 0x08);
    let fg = Color32::from_rgb(0xFA, 0xFA, 0xFA);

    if app.tty_lines.is_empty() {
        app.tty_lines = vec![
            format!("KARRENTA OS {VERSION} «{CODENAME}» — TTY0 (GUI DISABLED)"),
            "Ядро Карренты · krsh 4.0 · KNFS 3.0 · KPM 1.0 · Агент «Искра» (SYNC)".into(),
            String::new(),
            FROG_ASCII.into(),
            String::new(),
            "Введите `help`, `kpm list`, `agent <вопрос>` или `gui on` для запуска Мозаики.".into(),
        ];
    }

    // Swap TTY buffer into app.view temporarily to reuse run_command seamlessly
    std::mem::swap(&mut app.tty_lines, &mut app.view.term_lines);
    std::mem::swap(&mut app.tty_cwd, &mut app.view.term_cwd);
    std::mem::swap(&mut app.tty_history, &mut app.view.term_history);
    std::mem::swap(&mut app.tty_hist_pos, &mut app.view.term_hist_pos);

    egui::TopBottomPanel::top("tty_header")
        .frame(
            egui::Frame::NONE
                .fill(accent)
                .inner_margin(egui::Margin::symmetric(12, 6))
                .stroke(Stroke::new(2.0_f32, Color32::BLACK)),
        )
        .show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.label(
                    RichText::new(format!("KARRENTA TTY0 · {VERSION} «{CODENAME}»"))
                        .monospace()
                        .strong()
                        .color(Color32::BLACK),
                );
                ui.separator();
                ui.label(
                    RichText::new(format!(
                        "CPU {:.0}% · RAM {:.1}/{:.1} ГБ · KPM {}",
                        app.sys.global_cpu_usage(),
                        app.sys.used_memory() as f64 / 1e9,
                        app.sys.total_memory() as f64 / 1e9,
                        app.data.kpm.installed.len()
                    ))
                    .monospace()
                    .color(Color32::BLACK),
                );
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let btn = egui::Button::new(
                        RichText::new("ВКЛЮЧИТЬ GUI (gui on)")
                            .monospace()
                            .strong()
                            .color(Color32::WHITE),
                    )
                    .fill(Color32::BLACK)
                    .stroke(Stroke::new(2.0_f32, coral));
                    if ui.add(btn).clicked() {
                        app.data.settings.terminal_only = false;
                        app.data.save();
                    }
                });
            });
        });

    egui::CentralPanel::default()
        .frame(egui::Frame::NONE.fill(bg).inner_margin(14.0))
        .show(ctx, |ui| {
            let feed_h = (ui.available_height() - 48.0).max(120.0);
            egui::ScrollArea::vertical()
                .id_salt("tty_scroll")
                .stick_to_bottom(true)
                .max_height(feed_h)
                .show(ui, |ui| {
                    for line in &app.view.term_lines {
                        let col = if line.starts_with("rust@karrenta:") {
                            accent
                        } else if line.starts_with("[Агент") {
                            Color32::from_rgb(0x21, 0x96, 0xF3)
                        } else if line.starts_with("Ошибка") || line.starts_with("  [ERR]") {
                            coral
                        } else {
                            fg
                        };
                        ui.label(RichText::new(line).monospace().size(14.5).color(col));
                    }
                });

            ui.add_space(6.0);
            ui.painter().hline(
                ui.max_rect().x_range(),
                ui.cursor().top(),
                Stroke::new(2.0_f32, accent),
            );
            ui.add_space(6.0);

            ui.horizontal(|ui| {
                ui.label(
                    RichText::new(format!(
                        "tty0:/{} $",
                        app.data.folder_name(&app.view.term_cwd)
                    ))
                    .monospace()
                    .strong()
                    .size(15.0)
                    .color(accent),
                );
                let resp = ui.add(
                    egui::TextEdit::singleline(&mut app.tty_input)
                        .id_salt("tty_prompt")
                        .font(egui::TextStyle::Monospace)
                        .text_color(fg)
                        .desired_width((ui.available_width() - 90.0).max(160.0)),
                );
                if !resp.has_focus() {
                    resp.request_focus();
                }
                if ui.input(|i| i.key_pressed(egui::Key::ArrowUp)) && !app.view.term_history.is_empty()
                {
                    let next = match app.view.term_hist_pos {
                        None => app.view.term_history.len() - 1,
                        Some(p) => p.saturating_sub(1),
                    };
                    app.view.term_hist_pos = Some(next);
                    app.tty_input = app.view.term_history[next].clone();
                }
                if ui.input(|i| i.key_pressed(egui::Key::ArrowDown)) {
                    if let Some(p) = app.view.term_hist_pos {
                        if p + 1 < app.view.term_history.len() {
                            app.view.term_hist_pos = Some(p + 1);
                            app.tty_input = app.view.term_history[p + 1].clone();
                        } else {
                            app.view.term_hist_pos = None;
                            app.tty_input.clear();
                        }
                    }
                }
                if ui.input_mut(|i| i.consume_key(egui::Modifiers::NONE, egui::Key::Tab)) {
                    if let Some(done) = autocomplete(app, &app.tty_input) {
                        app.tty_input = done;
                    }
                }
                let run = ui.input(|i| i.key_pressed(egui::Key::Enter))
                    || ui
                        .add(
                            egui::Button::new(
                                RichText::new("ВВОД")
                                    .monospace()
                                    .strong()
                                    .color(Color32::BLACK),
                            )
                            .fill(accent),
                        )
                        .clicked();
                if run {
                    let cmd = app.tty_input.trim().to_string();
                    app.tty_input.clear();
                    if !cmd.is_empty() {
                        run_command(app, &cmd);
                    }
                    resp.request_focus();
                }
            });
        });

    std::mem::swap(&mut app.tty_lines, &mut app.view.term_lines);
    std::mem::swap(&mut app.tty_cwd, &mut app.view.term_cwd);
    std::mem::swap(&mut app.tty_history, &mut app.view.term_history);
    std::mem::swap(&mut app.tty_hist_pos, &mut app.view.term_hist_pos);
}
