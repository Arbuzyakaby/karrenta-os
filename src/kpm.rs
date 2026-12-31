//! KarrentaOS 8.2 «I Kissed Lstick» — Karrenta Package Manager (KPM 1.0).
//! Unified manager for native `.kosapp` system applications AND KPM registry packages.

use crate::desktop::{AppId, KarrentaApp, ALL_APPS};
use crate::packages::optional;
use crate::theme::{accent_ink, on_accent, ACCENTS};
use eframe::egui::{self, Color32, RichText, Stroke, Vec2};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct KpmInstalled {
    pub name: String,
    pub version: String,
    pub category: String,
    pub description: String,
    pub installed_at: i64,
    #[serde(default)]
    pub deps: Vec<String>,
    #[serde(default)]
    pub custom: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct KpmState {
    pub installed: BTreeMap<String, KpmInstalled>,
    pub last_update: i64,
    pub mirror_url: String,
}

#[derive(Clone, Copy, Debug)]
pub struct KpmCatalogEntry {
    pub name: &'static str,
    pub version: &'static str,
    pub category: &'static str,
    pub size_kb: u32,
    pub deps: &'static [&'static str],
    pub description: &'static str,
}

pub const KPM_REGISTRY: &[KpmCatalogEntry] = &[
    KpmCatalogEntry {
        name: "krsh-core",
        version: "4.0.0",
        category: "system",
        size_kb: 184,
        deps: &[],
        description: "Расширенный командный интерпретатор krsh 4.0, автодополнение и TTY-режим.",
    },
    KpmCatalogEntry {
        name: "neubrutal-kit",
        version: "8.2.0",
        category: "theme",
        size_kb: 96,
        deps: &[],
        description: "Пакет оформления Neubrutalism 8.2: палитра #FFEB3B / #FF5252 / #2196F3 и жёсткие тени.",
    },
    KpmCatalogEntry {
        name: "agent-spark",
        version: "8.2.0",
        category: "agent",
        size_kb: 240,
        deps: &["krsh-core"],
        description: "Локальный синхронизируемый агент «Искра» для Десктопа, Блокнота, Настроек, Кода и Терминала.",
    },
    KpmCatalogEntry {
        name: "rust-templates",
        version: "1.4.2",
        category: "dev",
        size_kb: 128,
        deps: &[],
        description: "Шаблоны Rust (CLI, lib, egui, тесты) для быстрого старта в приложении «Код».",
    },
    KpmCatalogEntry {
        name: "knfs-tools",
        version: "3.1.0",
        category: "system",
        size_kb: 112,
        deps: &["krsh-core"],
        description: "Утилиты анализа дерева KNFS, пакетного резервного копирования и проверки целостности.",
    },
    KpmCatalogEntry {
        name: "agent-coder-skill",
        version: "1.2.0",
        category: "agent",
        size_kb: 64,
        deps: &["agent-spark", "rust-templates"],
        description: "Навык рефакторинга и генерации сниппетов Rust/JSON/TOML внутри редактора «Код».",
    },
    KpmCatalogEntry {
        name: "agent-writer-skill",
        version: "1.1.0",
        category: "agent",
        size_kb: 52,
        deps: &["agent-spark"],
        description: "Навык структурирования заметок, конспектов и чеклистов в «Блокноте».",
    },
    KpmCatalogEntry {
        name: "minsk-wallpapers",
        version: "8.2.0",
        category: "media",
        size_kb: 310,
        deps: &[],
        description: "Коллекция векторных обоев Karrenta Nova Studios: I Kissed Lstick и Weißlaternenstraße.",
    },
    KpmCatalogEntry {
        name: "frog-ascii-pack",
        version: "2.1.0",
        category: "fun",
        size_kb: 24,
        deps: &["krsh-core"],
        description: "Терминальная Лягушка-мастер в ASCII-графике для минимальной и TTY-установки.",
    },
    KpmCatalogEntry {
        name: "json-fmt",
        version: "1.0.5",
        category: "dev",
        size_kb: 48,
        deps: &[],
        description: "Форматирование и валидация JSON-документов в Коде и Терминале.",
    },
];

impl KpmState {
    pub fn ensure_defaults(&mut self) {
        if self.mirror_url.is_empty() {
            self.mirror_url = format!(
                "https://github.com/Arbuzyakaby/karrenta-os/releases/download/v{}",
                env!("CARGO_PKG_VERSION")
            );
        }
        if self.installed.is_empty() {
            let now = chrono::Local::now().timestamp();
            for name in ["krsh-core", "neubrutal-kit", "agent-spark", "frog-ascii-pack"] {
                if let Some(spec) = KPM_REGISTRY.iter().find(|e| e.name == name) {
                    self.installed.insert(
                        spec.name.to_string(),
                        KpmInstalled {
                            name: spec.name.to_string(),
                            version: spec.version.to_string(),
                            category: spec.category.to_string(),
                            description: spec.description.to_string(),
                            installed_at: now,
                            deps: spec.deps.iter().map(|s| (*s).to_string()).collect(),
                            custom: false,
                        },
                    );
                }
            }
            self.last_update = now;
        }
    }

    pub fn is_installed(&self, name: &str) -> bool {
        self.installed.contains_key(name)
    }

    pub fn install_registry_pkg(&mut self, name: &str) -> Result<Vec<String>, String> {
        let key = name.trim().to_ascii_lowercase();
        let Some(spec) = KPM_REGISTRY.iter().find(|e| e.name == key) else {
            return Err(format!("Пакет «{name}» не найден в реестре KPM"));
        };
        let mut added = Vec::new();
        for dep in spec.deps {
            if !self.installed.contains_key(*dep) {
                let sub = self.install_registry_pkg(dep)?;
                added.extend(sub);
            }
        }
        let now = chrono::Local::now().timestamp();
        self.installed.insert(
            spec.name.to_string(),
            KpmInstalled {
                name: spec.name.to_string(),
                version: spec.version.to_string(),
                category: spec.category.to_string(),
                description: spec.description.to_string(),
                installed_at: now,
                deps: spec.deps.iter().map(|s| (*s).to_string()).collect(),
                custom: false,
            },
        );
        added.push(format!("{}@{}", spec.name, spec.version));
        Ok(added)
    }

    pub fn remove_registry_pkg(&mut self, name: &str) -> Result<String, String> {
        let key = name.trim().to_ascii_lowercase();
        if key == "krsh-core" {
            return Err("Пакет krsh-core является базовым компонентом ядра".into());
        }
        let dependents: Vec<String> = self
            .installed
            .values()
            .filter(|p| p.deps.iter().any(|d| d == &key))
            .map(|p| p.name.clone())
            .collect();
        if !dependents.is_empty() {
            return Err(format!(
                "Нельзя удалить «{key}»: требуется для {}",
                dependents.join(", ")
            ));
        }
        self.installed
            .remove(&key)
            .map(|p| format!("Удалён пакет {}@{}", p.name, p.version))
            .ok_or_else(|| format!("Пакет «{name}» не установлен"))
    }

    pub fn create_custom_pkg(&mut self, name: &str, desc: &str) -> Result<String, String> {
        let key = name.trim().to_ascii_lowercase();
        if key.is_empty()
            || key.len() > 32
            || !key
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err("Имя пакета: латиница, цифры, '-' или '_' (до 32 симв.)".into());
        }
        let now = chrono::Local::now().timestamp();
        self.installed.insert(
            key.clone(),
            KpmInstalled {
                name: key.clone(),
                version: "0.1.0-local".into(),
                category: "local".into(),
                description: if desc.trim().is_empty() {
                    "Локальный пользовательский пакет KPM".into()
                } else {
                    desc.trim().to_string()
                },
                installed_at: now,
                deps: vec![],
                custom: true,
            },
        );
        Ok(format!("Создан и зарегистрирован локальный пакет {key}@0.1.0-local"))
    }
}

pub fn app_by_name(raw: &str) -> Option<AppId> {
    let q = raw.trim().to_ascii_lowercase();
    let q = q.strip_prefix("kos-").unwrap_or(&q);
    ALL_APPS
        .iter()
        .copied()
        .find(|id| id.key() == q)
        .or(match q {
            "проводник" => Some(AppId::Files),
            "блокнот" => Some(AppId::Notes),
            "калькулятор" | "calc" => Some(AppId::Calculator),
            "терминал" | "term" | "krsh" => Some(AppId::Terminal),
            "задачи" | "планы" => Some(AppId::Tasks),
            "фокус" => Some(AppId::Focus),
            "игры" => Some(AppId::Games),
            "галерея" => Some(AppId::Gallery),
            "телеметрия" | "top" => Some(AppId::Telemetry),
            "настройки" => Some(AppId::Settings),
            "корзина" => Some(AppId::Trash),
            "о системе" => Some(AppId::About),
            "код" | "ide" | "editor" => Some(AppId::Code),
            "пакеты" | "kpm" | "pkg" => Some(AppId::Packages),
            _ => None,
        })
}

pub fn run_kpm_cli(app: &mut KarrentaApp, args: &[&str]) -> String {
    app.data.kpm.ensure_defaults();
    let sub = args.first().copied().unwrap_or("help").to_ascii_lowercase();
    match sub.as_str() {
        "help" | "-h" | "--help" => {
            "KPM 1.0 — Karrenta Package Manager\n\
             Использование: kpm <команда> [аргументы]\n\
               list | ls            — список всех пакетов и .kosapp модулей\n\
               installed            — только установленные пакеты и приложения\n\
               search <запрос>      — поиск по реестру и .kosapp\n\
               info <имя>           — подробности, зависимости, SHA-256\n\
               install <имя|all>    — установить пакет KPM или .kosapp приложение\n\
               remove <имя>         — удалить пакет KPM или .kosapp приложение\n\
               update               — обновить индекс реестра KPM\n\
               upgrade              — обновить все пакеты реестра до актуальных версий\n\
               verify               — проверить SHA-256 всех установленных .kosapp\n\
               doctor               — диагностика хранилища пакетов и KNFS\n\
               create <имя> [опис.] — создать локальный пакет в реестре"
                .into()
        }
        "list" | "ls" => {
            let mut out = vec!["=== Системные модули (.kosapp) ===".to_string()];
            for &id in ALL_APPS {
                let st = if id == AppId::Settings {
                    "встроен"
                } else if app.store.has(id) {
                    "установлен"
                } else if app.store.pending(id) {
                    "загрузка…"
                } else {
                    "доступен"
                };
                out.push(format!(
                    "  kos-{:<12} [{:<10}]  {}",
                    id.key(),
                    st,
                    app.app_title(id)
                ));
            }
            out.push(String::new());
            out.push("=== Реестр пакетов KPM ===".to_string());
            for spec in KPM_REGISTRY {
                let st = if app.data.kpm.is_installed(spec.name) {
                    "установлен"
                } else {
                    "доступен"
                };
                out.push(format!(
                    "  {:<18} {:<8} [{:<10}]  {}",
                    spec.name, spec.version, st, spec.description
                ));
            }
            for custom in app.data.kpm.installed.values().filter(|p| p.custom) {
                out.push(format!(
                    "  {:<18} {:<8} [локальный ]  {}",
                    custom.name, custom.version, custom.description
                ));
            }
            out.join("\n")
        }
        "installed" => {
            let mut out = vec!["Установленные .kosapp:".to_string()];
            for id in app.store.visible() {
                out.push(format!("  kos-{} ({})", id.key(), app.app_title(id)));
            }
            out.push("Установленные пакеты KPM:".to_string());
            for pkg in app.data.kpm.installed.values() {
                out.push(format!(
                    "  {}@{} [{}] — {}",
                    pkg.name, pkg.version, pkg.category, pkg.description
                ));
            }
            out.join("\n")
        }
        "search" => {
            let q = args.get(1..).unwrap_or(&[]).join(" ").to_lowercase();
            if q.is_empty() {
                return "Укажите запрос: kpm search <слово>".into();
            }
            let mut hits = Vec::new();
            for &id in ALL_APPS {
                if id.key().contains(&q) || app.app_title(id).to_lowercase().contains(&q) {
                    hits.push(format!(
                        "[kosapp] kos-{} — {} ({})",
                        id.key(),
                        app.app_title(id),
                        if app.store.has(id) { "установлен" } else { "доступен" }
                    ));
                }
            }
            for spec in KPM_REGISTRY {
                if spec.name.contains(&q)
                    || spec.category.contains(&q)
                    || spec.description.to_lowercase().contains(&q)
                {
                    hits.push(format!(
                        "[kpm]    {}@{} ({}) — {}",
                        spec.name, spec.version, spec.category, spec.description
                    ));
                }
            }
            if hits.is_empty() {
                format!("По запросу «{q}» ничего не найдено.")
            } else {
                hits.join("\n")
            }
        }
        "info" => {
            let Some(target) = args.get(1).copied() else {
                return "Укажите имя пакета: kpm info <имя>".into();
            };
            if let Some(id) = app_by_name(target) {
                let sha = app.store.sha256(id).unwrap_or("builtin / fixture");
                let size = app.store.size(id);
                return format!(
                    "Модуль: kos-{}\nНазвание: {}\nСтатус: {}\nРазмер: {} Б\nSHA-256: {}",
                    id.key(),
                    app.app_title(id),
                    if app.store.has(id) { "установлен" } else { "не установлен" },
                    size,
                    sha
                );
            }
            if let Some(spec) = KPM_REGISTRY.iter().find(|e| e.name == target) {
                return format!(
                    "Пакет: {}@{}\nКатегория: {}\nРазмер: {} КБ\nЗависимости: {}\nСтатус: {}\nОписание: {}",
                    spec.name,
                    spec.version,
                    spec.category,
                    spec.size_kb,
                    if spec.deps.is_empty() { "нет".into() } else { spec.deps.join(", ") },
                    if app.data.kpm.is_installed(spec.name) { "установлен" } else { "не установлен" },
                    spec.description
                );
            }
            if let Some(local) = app.data.kpm.installed.get(target) {
                return format!(
                    "Локальный пакет: {}@{}\nКатегория: {}\nОписание: {}",
                    local.name, local.version, local.category, local.description
                );
            }
            format!("Пакет «{target}» не найден.")
        }
        "install" | "add" | "i" => {
            let Some(target) = args.get(1).copied() else {
                return "Укажите пакет: kpm install <имя|all>".into();
            };
            if target.eq_ignore_ascii_case("all") {
                let mut lines = Vec::new();
                match app.store.install_all() {
                    Ok(0) => lines.push("Все системные модули .kosapp уже установлены.".into()),
                    Ok(n) => lines.push(format!("Запущена установка {n} модулей .kosapp…")),
                    Err(e) => lines.push(format!("Ошибка .kosapp: {e}")),
                }
                let mut added_kpm = 0usize;
                for spec in KPM_REGISTRY {
                    if !app.data.kpm.is_installed(spec.name)
                        && app.data.kpm.install_registry_pkg(spec.name).is_ok()
                    {
                        added_kpm += 1;
                    }
                }
                if added_kpm > 0 {
                    app.data.save();
                }
                lines.push(format!("Установлено пакетов реестра KPM: {added_kpm}."));
                return lines.join("\n");
            }
            if let Some(id) = app_by_name(target) {
                return match app.store.install_one(id) {
                    Ok(()) => format!(
                        "Установка модуля kos-{} ({}) запущена.",
                        id.key(),
                        app.app_title(id)
                    ),
                    Err(e) => format!("Ошибка: {e}"),
                };
            }
            match app.data.kpm.install_registry_pkg(target) {
                Ok(added) => {
                    app.data.save();
                    format!("Установлено: {}", added.join(", "))
                }
                Err(e) => format!("Ошибка: {e}"),
            }
        }
        "remove" | "uninstall" | "rm" => {
            let Some(target) = args.get(1).copied() else {
                return "Укажите пакет: kpm remove <имя>".into();
            };
            if let Some(id) = app_by_name(target) {
                return match app.store.uninstall(id) {
                    Ok(()) => {
                        app.panes.retain(|p| p.kind != id);
                        format!("Модуль kos-{} ({}) удалён.", id.key(), app.app_title(id))
                    }
                    Err(e) => format!("Ошибка: {e}"),
                };
            }
            match app.data.kpm.remove_registry_pkg(target) {
                Ok(msg) => {
                    app.data.save();
                    msg
                }
                Err(e) => format!("Ошибка: {e}"),
            }
        }
        "update" => {
            app.data.kpm.last_update = chrono::Local::now().timestamp();
            app.data.save();
            format!(
                "Индекс KPM обновлён ({} системных модулей, {} пакетов реестра).\nЗеркало: {}",
                ALL_APPS.len(),
                KPM_REGISTRY.len(),
                app.data.kpm.mirror_url
            )
        }
        "upgrade" => {
            let mut upgraded = Vec::new();
            for spec in KPM_REGISTRY {
                if let Some(inst) = app.data.kpm.installed.get_mut(spec.name) {
                    if inst.version != spec.version {
                        inst.version = spec.version.to_string();
                        inst.description = spec.description.to_string();
                        upgraded.push(format!("{} -> {}", spec.name, spec.version));
                    }
                }
            }
            app.data.kpm.last_update = chrono::Local::now().timestamp();
            app.data.save();
            if upgraded.is_empty() {
                "Все установленные пакеты KPM актуальны.".into()
            } else {
                format!("Обновлено: {}", upgraded.join(", "))
            }
        }
        "verify" => {
            let checks = app.store.verify_installed();
            if checks.is_empty() {
                return "Нет установленных внешних .kosapp модулей.".into();
            }
            let mut out = vec!["Проверка целостности SHA-256:".to_string()];
            for (id, res) in checks {
                match res {
                    Ok(sig) => out.push(format!("  [OK]  kos-{:<12} ({sig})", id.key())),
                    Err(e) => out.push(format!("  [ERR] kos-{:<12} — {e}", id.key())),
                }
            }
            out.join("\n")
        }
        "doctor" => {
            let apps_ok = app.store.visible().len();
            let kpm_ok = app.data.kpm.installed.len();
            let fails = app.store.failures.len();
            format!(
                "KPM Doctor · KarrentaOS {}\n\
                 - Ядро и Настройки: OK\n\
                 - Активных модулей .kosapp: {} / {}\n\
                 - Пакетов реестра KPM: {}\n\
                 - Ошибок загрузки: {}\n\
                 - Режим интерфейса: {}\n\
                 - KNFS объектов: {}",
                env!("CARGO_PKG_VERSION"),
                apps_ok,
                ALL_APPS.len(),
                kpm_ok,
                fails,
                if app.data.settings.terminal_only { "TTY (только терминал)" } else { "Мозаика 8.2 GUI" },
                app.data.files.len()
            )
        }
        "create" => {
            let Some(name) = args.get(1).copied() else {
                return "Использование: kpm create <имя> [описание]".into();
            };
            let desc = args.get(2..).unwrap_or(&[]).join(" ");
            match app.data.kpm.create_custom_pkg(name, &desc) {
                Ok(msg) => {
                    app.data.save();
                    msg
                }
                Err(e) => format!("Ошибка: {e}"),
            }
        }
        _ => format!("Неизвестная команда kpm: {sub}. Введите «kpm help»."),
    }
}

pub fn render_packages(app: &mut KarrentaApp, ui: &mut egui::Ui) {
    app.data.kpm.ensure_defaults();
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let dark = app.data.settings.dark;
    let ink = ui.visuals().text_color();

    ui.horizontal_wrapped(|ui| {
        ui.heading(RichText::new("Библиотека").strong());
        ui.label(
            RichText::new(format!(
                "Модули: {}/{} · Пакеты: {}",
                app.store.visible().len(),
                ALL_APPS.len(),
                app.data.kpm.installed.len()
            ))
            .monospace()
            .small(),
        );
        if ui.button("Обновить индекс").clicked() {
            let msg = run_kpm_cli(app, &["update"]);
            app.push_toast(msg.lines().next().unwrap_or("Обновлено").into());
        }
        if ui.button("Проверить SHA-256").clicked() {
            let checks = app.store.verify_installed();
            let bad = checks.iter().filter(|(_, r)| r.is_err()).count();
            app.push_toast(if bad == 0 {
                format!("Все {} модулей прошли проверку SHA-256", checks.len())
            } else {
                format!("Обнаружено ошибок целостности: {bad}")
            });
        }
        if optional().any(|id| !app.store.has(id)) && ui.button("Установить все .kosapp").clicked()
        {
            if let Ok(n) = app.store.install_all() {
                app.push_toast(format!("Запущена установка {n} модулей…"));
            }
        }
    });

    ui.add_space(4.0);
    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut app.view.kpm_tab, 0, "Приложения");
        ui.selectable_value(&mut app.view.kpm_tab, 1, "Реестр KPM");
        ui.selectable_value(&mut app.view.kpm_tab, 2, "Установленные");
        ui.add(
            egui::TextEdit::singleline(&mut app.view.kpm_query)
                .hint_text("Поиск пакета…")
                .desired_width(180.0),
        );
    });
    ui.separator();

    let q = app.view.kpm_query.trim().to_lowercase();
    egui::ScrollArea::vertical().show(ui, |ui| {
        if app.view.kpm_tab == 0 || app.view.kpm_tab == 2 {
            ui.label(
                RichText::new("Приложения")
                    .small()
                    .strong()
                    .color(accent_ink(accent, dark)),
            );
            ui.add_space(4.0);
            for &id in ALL_APPS {
                let installed = app.store.has(id);
                if app.view.kpm_tab == 2 && !installed {
                    continue;
                }
                let title = app.app_title(id);
                if !q.is_empty()
                    && !id.key().contains(&q)
                    && !title.to_lowercase().contains(&q)
                {
                    continue;
                }
                let pending = app.store.pending(id);
                let frame_bg = if dark {
                    Color32::from_rgb(0x16, 0x16, 0x16)
                } else {
                    Color32::WHITE
                };
                egui::Frame::NONE
                    .fill(frame_bg)
                    .stroke(Stroke::new(1.0_f32, ink.gamma_multiply(0.12)))
                    .inner_margin(8.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            let (r, _) =
                                ui.allocate_exact_size(Vec2::splat(38.0), egui::Sense::hover());
                            crate::panels::tile(ui,r,id);
                            ui.vertical(|ui| {
                                ui.horizontal(|ui| {
                                    ui.label(RichText::new(title).strong());
                                    ui.label(
                                        RichText::new(format!("kos-{}", id.key()))
                                            .monospace()
                                            .small(),
                                    );
                                });
                                let size = app.store.size(id);
                                let info = if id == AppId::Settings {
                                    "Встроен в ядро KarrentaOS".to_string()
                                } else if size > 0 {
                                    format!("{:.1} МБ · SHA-256 проверен", size as f64 / 1e6)
                                } else {
                                    "Локальный системный модуль".to_string()
                                };
                                ui.label(RichText::new(info).small());
                            });
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if id == AppId::Settings {
                                        ui.label(RichText::new("Встроено").small());
                                    } else if pending {
                                        ui.label("Загрузка…");
                                    } else if installed {
                                        if ui.button("Удалить").clicked() {
                                            match app.store.uninstall(id) {
                                                Ok(()) => {
                                                    app.panes.retain(|p| p.kind != id);
                                                    app.push_toast(format!("Удалено: {title}"));
                                                }
                                                Err(e) => app.push_toast(e),
                                            }
                                        }
                                        if ui.button("Открыть").clicked() {
                                            app.open_app(id);
                                        }
                                    } else {
                                        let btn = egui::Button::new(
                                            RichText::new("Установить")
                                                .strong()
                                                .color(on_accent(accent)),
                                        )
                                        .fill(accent);
                                        if ui.add(btn).clicked() {
                                            match app.store.install_one(id) {
                                                Ok(()) => {
                                                    app.push_toast(format!("Установка {title}…"))
                                                }
                                                Err(e) => app.push_toast(e),
                                            }
                                        }
                                    }
                                },
                            );
                        });
                    });
                ui.add_space(4.0);
            }
        }

        if app.view.kpm_tab == 1 || app.view.kpm_tab == 2 {
            ui.add_space(6.0);
            ui.label(
                RichText::new("РЕЕСТР ПАКЕТОВ KPM")
                    .small()
                    .strong()
                    .color(accent_ink(accent, dark)),
            );
            ui.add_space(4.0);
            for spec in KPM_REGISTRY {
                let installed = app.data.kpm.is_installed(spec.name);
                if app.view.kpm_tab == 2 && !installed {
                    continue;
                }
                if !q.is_empty()
                    && !spec.name.contains(&q)
                    && !spec.category.contains(&q)
                    && !spec.description.to_lowercase().contains(&q)
                {
                    continue;
                }
                let frame_bg = if dark {
                    Color32::from_rgb(0x16, 0x16, 0x16)
                } else {
                    Color32::WHITE
                };
                egui::Frame::NONE
                    .fill(frame_bg)
                    .stroke(Stroke::new(1.0_f32, ink.gamma_multiply(0.12)))
                    .inner_margin(8.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.horizontal_wrapped(|ui| {
                                    ui.label(RichText::new(spec.name).monospace().strong());
                                    ui.label(
                                        RichText::new(format!(
                                            "v{} · {} · {} КБ",
                                            spec.version, spec.category, spec.size_kb
                                        ))
                                        .monospace()
                                        .small(),
                                    );
                                });
                                ui.label(RichText::new(spec.description).small());
                                if !spec.deps.is_empty() {
                                    ui.label(
                                        RichText::new(format!(
                                            "Зависимости: {}",
                                            spec.deps.join(", ")
                                        ))
                                        .small()
                                        .monospace(),
                                    );
                                }
                            });
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if installed {
                                        if spec.name == "krsh-core" {
                                            ui.label(RichText::new("БАЗОВЫЙ").monospace().small());
                                        } else if ui.button("Удалить").clicked() {
                                            match app.data.kpm.remove_registry_pkg(spec.name) {
                                                Ok(msg) => {
                                                    app.data.save();
                                                    app.push_toast(msg);
                                                }
                                                Err(e) => app.push_toast(e),
                                            }
                                        }
                                    } else {
                                        let btn = egui::Button::new(
                                            RichText::new("Установить")
                                                .strong()
                                                .color(on_accent(accent)),
                                        )
                                        .fill(accent);
                                        if ui.add(btn).clicked() {
                                            match app.data.kpm.install_registry_pkg(spec.name) {
                                                Ok(added) => {
                                                    app.data.save();
                                                    app.push_toast(format!(
                                                        "Установлено: {}",
                                                        added.join(", ")
                                                    ));
                                                }
                                                Err(e) => app.push_toast(e),
                                            }
                                        }
                                    }
                                },
                            );
                        });
                    });
                ui.add_space(4.0);
            }
            let customs: Vec<_> = app
                .data
                .kpm
                .installed
                .values()
                .filter(|p| {
                    p.custom
                        && (q.is_empty()
                            || p.name.contains(&q)
                            || p.description.to_lowercase().contains(&q))
                })
                .cloned()
                .collect();
            for custom in customs {
                let frame_bg = if dark {
                    Color32::from_rgb(0x16, 0x16, 0x16)
                } else {
                    Color32::WHITE
                };
                egui::Frame::NONE
                    .fill(frame_bg)
                    .stroke(Stroke::new(1.0_f32, ink.gamma_multiply(0.12)))
                    .inner_margin(8.0)
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.horizontal_wrapped(|ui| {
                                    ui.label(RichText::new(&custom.name).monospace().strong());
                                    ui.label(
                                        RichText::new(format!(
                                            "v{} · локальный",
                                            custom.version
                                        ))
                                        .monospace()
                                        .small(),
                                    );
                                });
                                ui.label(RichText::new(&custom.description).small());
                            });
                            ui.with_layout(
                                egui::Layout::right_to_left(egui::Align::Center),
                                |ui| {
                                    if ui.button("Удалить").clicked() {
                                        match app.data.kpm.remove_registry_pkg(&custom.name) {
                                            Ok(msg) => {
                                                app.data.save();
                                                app.push_toast(msg);
                                            }
                                            Err(e) => app.push_toast(e),
                                        }
                                    }
                                },
                            );
                        });
                    });
                ui.add_space(4.0);
            }
        }
    });
}
