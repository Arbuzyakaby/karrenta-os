//! KarrentaOS 8.2 «I Kissed Lstick» — Synchronized Native Agent («Искра»).
//! One persistent conversation synchronized live across Desktop, Notes, Settings, Code, and Terminal.

use crate::calc::{evaluate, AngleMode};
use crate::code::{analyze_code, detect_language};
use crate::desktop::{AppId, KarrentaApp};
use crate::knfs::TaskItem;
use crate::kpm::run_kpm_cli;
use crate::notes::{analyze_note, Note};
use crate::soul::{CODENAME, VERSION};
use crate::theme::{accent_ink, on_accent, ACCENTS};
use eframe::egui::{self, Color32, RichText, Stroke};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum AgentSource {
    Desktop,
    Notes,
    Settings,
    Code,
    Terminal,
}

impl AgentSource {
    pub fn label(self) -> &'static str {
        match self {
            AgentSource::Desktop => "Десктоп",
            AgentSource::Notes => "Блокнот",
            AgentSource::Settings => "Настройки",
            AgentSource::Code => "Код",
            AgentSource::Terminal => "Терминал",
        }
    }

    pub fn badge_color(self) -> Color32 {
        match self {
            AgentSource::Desktop => Color32::from_rgb(0xFF, 0xEB, 0x3B),
            AgentSource::Notes => Color32::from_rgb(0xFF, 0x52, 0x52),
            AgentSource::Settings => Color32::from_rgb(0x21, 0x96, 0xF3),
            AgentSource::Code => Color32::from_rgb(0x16, 0xA3, 0x4A),
            AgentSource::Terminal => Color32::from_rgb(0xEA, 0x58, 0x0C),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum AgentRole {
    User,
    Agent,
    System,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AgentMessage {
    pub id: u64,
    pub role: AgentRole,
    pub source: AgentSource,
    pub text: String,
    pub at: i64,
    #[serde(default)]
    pub action: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct AgentState {
    pub messages: Vec<AgentMessage>,
    pub serial: u64,
    pub last_snippet: Option<String>,
}

impl Default for AgentState {
    fn default() -> Self {
        let now = chrono::Local::now().timestamp();
        Self {
            serial: 1,
            last_snippet: None,
            messages: vec![AgentMessage {
                id: 1,
                role: AgentRole::Agent,
                source: AgentSource::Desktop,
                text: format!(
                    "Привет! Я агент «Искра» в KarrentaOS {VERSION} «{CODENAME}». \
                     Этот диалог синхронизируется между Десктопом, Блокнотом, Настройками, Кодом и Терминалом. \
                     Спроси о системе, попроси поменять настройки, проанализировать заметку/код или выполнить команду."
                ),
                at: now,
                action: None,
            }],
        }
    }
}

impl AgentState {
    pub fn push(
        &mut self,
        role: AgentRole,
        source: AgentSource,
        text: String,
        action: Option<String>,
    ) {
        self.serial = self.serial.saturating_add(1);
        self.messages.push(AgentMessage {
            id: self.serial,
            role,
            source,
            text,
            at: chrono::Local::now().timestamp(),
            action,
        });
        if self.messages.len() > 120 {
            let drain = self.messages.len() - 120;
            self.messages.drain(0..drain);
        }
    }

    pub fn clear(&mut self) {
        self.messages.clear();
        self.last_snippet = None;
        self.push(
            AgentRole::System,
            AgentSource::Desktop,
            "История диалога очищена и синхронизирована со всеми приложениями.".into(),
            None,
        );
    }
}

pub fn ask_agent(app: &mut KarrentaApp, source: AgentSource, raw: &str) -> String {
    let prompt = raw.trim();
    if prompt.is_empty() {
        return String::new();
    }
    app.data
        .agent
        .push(AgentRole::User, source, prompt.to_string(), None);

    let lower = prompt.to_lowercase();
    let (reply, action, snippet) = process_prompt(app, source, prompt, &lower);
    if let Some(snip) = snippet {
        app.data.agent.last_snippet = Some(snip);
    }
    app.data
        .agent
        .push(AgentRole::Agent, source, reply.clone(), action);
    app.data.save();
    reply
}

fn strip_prefix_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    let mut s_chars = s.char_indices();
    for p_ch in prefix.chars() {
        let (_, s_ch) = s_chars.next()?;
        if !s_ch.to_lowercase().eq(p_ch.to_lowercase()) {
            return None;
        }
    }
    match s_chars.next() {
        Some((idx, _)) => Some(&s[idx..]),
        None => Some(""),
    }
}

fn process_prompt(
    app: &mut KarrentaApp,
    source: AgentSource,
    prompt: &str,
    lower: &str,
) -> (String, Option<String>, Option<String>) {
    if lower == "/clear" || lower == "очисти чат" || lower == "очистить историю" {
        app.data.agent.messages.clear();
        app.data.agent.last_snippet = None;
        return (
            "Диалог очищен. Можем начать с чистого листа!".into(),
            Some("agent.clear".into()),
            None,
        );
    }

    if lower == "/help" || lower == "помощь" || lower == "help" || lower.contains("что ты умеешь")
    {
        return (
            "Я синхронизируюсь с Десктопом, Блокнотом, Настройками, Кодом и Терминалом.\n\
             Что я умею:\n\
             • Настройки: «включи светлую/тёмную тему», «жёлтый/красный/синий акцент», «обои neubrutal/street», «отключи gui» / «включи gui»\n\
             • Блокнот: «разбери заметку», «добавь чеклист», «новая заметка <тема>»\n\
             • Код: «проверь код», «объясни файл», «сгенерируй шаблон rust/json»\n\
             • Терминал и KPM: «выполни <команда>», «kpm list», «установи <пакет>»\n\
             • Задачи и расчёты: «задача <текст>», «таймер 25», «посчитай 256 * 8»"
                .into(),
            None,
            None,
        );
    }

    // Direct terminal command execution via agent
    if let Some(cmd) = strip_prefix_ci(prompt, "/run ")
        .or_else(|| strip_prefix_ci(prompt, "выполни "))
        .or_else(|| strip_prefix_ci(prompt, "run "))
    {
        let out = crate::terminal::execute_and_capture(app, cmd.trim());
        return (
            format!("Выполнено `{}`:\n{out}", cmd.trim()),
            Some(format!("krsh: {}", cmd.trim())),
            None,
        );
    }

    // KPM commands directly
    if lower.starts_with("kpm ") {
        let parts: Vec<&str> = prompt.split_whitespace().collect();
        let out = run_kpm_cli(app, &parts[1..]);
        return (out, Some("kpm".into()), None);
    }
    if let Some(pkg) = strip_prefix_ci(prompt, "установи ").map(str::trim).filter(|s| !s.is_empty()) {
        let out = run_kpm_cli(app, &["install", pkg]);
        return (out, Some(format!("kpm install {pkg}")), None);
    }

    // Focus timer
    if let Some(rest) = strip_prefix_ci(prompt, "таймер ")
        .or_else(|| strip_prefix_ci(prompt, "timer "))
    {
        if let Some(mins) = rest
            .split_whitespace()
            .next()
            .and_then(|s| s.parse::<u32>().ok())
            .filter(|m| (1..=1440).contains(m))
        {
            if app.store.has(AppId::Focus) {
                let v = crate::desktop::View {
                    focus_total: mins * 60,
                    focus_remaining: mins * 60,
                    focus_running: true,
                    ..Default::default()
                };
                app.launch(AppId::Focus, v);
                return (
                    format!("Запустил таймер фокуса на {mins} мин."),
                    Some(format!("focus({mins}m)")),
                    None,
                );
            }
            return (
                "Приложение «Фокус» не установлено. Установите через `kpm install focus`.".into(),
                None,
                None,
            );
        }
    }

    // GUI / TTY toggle
    if lower.contains("отключи gui")
        || lower.contains("выключи gui")
        || lower.contains("только терминал")
        || lower == "/tty"
        || lower == "tty"
    {
        app.data.settings.terminal_only = true;
        app.data.save();
        return (
            "Графическая оболочка Мозаика отключена. Переключаюсь в режим чистого терминала (TTY0). Чтобы вернуться в GUI, введите `gui on`.".into(),
            Some("gui = off (TTY)".into()),
            None,
        );
    }
    if lower.contains("включи gui") || lower.contains("верни gui") || lower == "gui on" {
        app.data.settings.terminal_only = false;
        app.data.save();
        return (
            "Графическая оболочка Мозаика 8.2 снова активна!".into(),
            Some("gui = on".into()),
            None,
        );
    }

    // Theme & appearance changes
    if lower.contains("светл") && (lower.contains("тем") || lower.contains("light")) {
        app.data.settings.dark = false;
        app.data.save();
        return (
            "Включена светлая тема (Editorial Poster).".into(),
            Some("theme = light".into()),
            None,
        );
    }
    if (lower.contains("тёмн") || lower.contains("темн")) && lower.contains("тем")
        || lower == "dark"
    {
        app.data.settings.dark = true;
        app.data.save();
        return (
            "Включена тёмная тема (Editorial Dark).".into(),
            Some("theme = dark".into()),
            None,
        );
    }
    if lower.contains("лайм") || lower.contains("жёлт") || lower.contains("желт") || lower.contains("yellow") || lower.contains("lime") {
        app.data.settings.accent_idx = 0;
        app.data.save();
        return (
            "Акцент переключён на Постерный лайм (#DAFA69).".into(),
            Some("accent = #DAFA69".into()),
            None,
        );
    }
    if lower.contains("малин") || lower.contains("красн") || lower.contains("коралл") || lower.contains("red") {
        app.data.settings.accent_idx = 1;
        app.data.save();
        return (
            "Акцент переключён на Постерную малину (#ED2358).".into(),
            Some("accent = #ED2358".into()),
            None,
        );
    }
    if lower.contains("лаванд") || lower.contains("фиолет") || lower.contains("lavender") {
        app.data.settings.accent_idx = 2;
        app.data.save();
        return (
            "Акцент переключён на Постерную лаванду (#9E8CFF).".into(),
            Some("accent = #9E8CFF".into()),
            None,
        );
    }
    if lower.contains("синий") || lower.contains("син") && lower.contains("акцент")
        || lower.contains("blue")
    {
        app.data.settings.accent_idx = 3;
        app.data.save();
        return (
            "Акцент переключён на Электрик Синий (#2196F3).".into(),
            Some("accent = #2196F3".into()),
            None,
        );
    }
    if lower.contains("обои") || lower.contains("wallpaper") {
        let wall = if lower.contains("lipstick") || lower.contains("lstick") || lower.contains("помад") {
            "lipstick"
        } else if lower.contains("street") || lower.contains("улиц") || lower.contains("фонар") {
            "street"
        } else if lower.contains("frog") || lower.contains("лягуш") {
            "frog"
        } else if lower.contains("obsidian") || lower.contains("обсидиан") {
            "obsidian"
        } else if lower.contains("editorial") || lower.contains("бумаг") {
            "editorial"
        } else if lower.contains("grid") || lower.contains("сетк") {
            "grid"
        } else if lower.contains("rust") {
            "rust"
        } else {
            "neubrutal"
        };
        app.data.settings.wallpaper = wall.into();
        app.data.save();
        return (
            format!("Обои рабочего стола изменены на «{wall}»."),
            Some(format!("wallpaper = {wall}")),
            None,
        );
    }

    // Create note
    if let Some(title) = strip_prefix_ci(prompt, "новая заметка ")
        .or_else(|| strip_prefix_ci(prompt, "/note "))
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let id = format!(
            "note_{}",
            chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
        );
        app.data.notes.insert(
            0,
            Note {
                id: id.clone(),
                title: title.to_string(),
                body: format!("# {title}\n\n- [ ] Первый шаг\n- [ ] Проверить результат\n"),
                pinned: false,
                updated_at: chrono::Local::now().timestamp(),
            },
        );
        app.view.notes_selected = id;
        app.data.save();
        return (
            format!("Создал заметку «{title}» со стартовым чеклистом в Блокноте."),
            Some(format!("notes.new({title})")),
            None,
        );
    }

    // Create task
    if let Some(text) = strip_prefix_ci(prompt, "задача ")
        .or_else(|| strip_prefix_ci(prompt, "добавь задачу "))
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        app.data.tasks.push(TaskItem {
            id: format!(
                "t_{}",
                chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
            ),
            text: text.to_string(),
            done: false,
        });
        app.data.save();
        return (
            format!("Добавил задачу «{text}» в «Мои планы»."),
            Some(format!("tasks.add({text})")),
            None,
        );
    }

    // Context-aware Notes assistance
    if source == AgentSource::Notes
        || lower.contains("заметк")
        || lower.contains("чеклист")
        || lower.contains("конспект")
    {
        let active_note_id = if source == AgentSource::Desktop {
            app.panes
                .iter()
                .rev()
                .find(|p| p.kind == AppId::Notes && !p.view.notes_selected.is_empty())
                .map(|p| p.view.notes_selected.clone())
                .unwrap_or_else(|| app.view.notes_selected.clone())
        } else {
            app.view.notes_selected.clone()
        };
        if lower.contains("чеклист") || lower.contains("список") {
            let snip = "\n- [ ] Сформулировать цель\n- [ ] Разбить на 3 шага\n- [ ] Проверить итог\n";
            if let Some(n) = app
                .data
                .notes
                .iter_mut()
                .find(|n| n.id == active_note_id)
            {
                n.body.push_str(snip);
                n.updated_at = chrono::Local::now().timestamp();
                let title = n.title.clone();
                return (
                    format!("Добавил блок чеклиста в конец заметки «{title}»."),
                    Some("notes.append_checklist".into()),
                    Some(snip.to_string()),
                );
            }
            return (
                "Подготовил шаблон чеклиста — нажми «Вставить», чтобы добавить его в заметку."
                    .into(),
                None,
                Some(snip.to_string()),
            );
        }
        if let Some(n) = app.data.notes.iter().find(|n| n.id == active_note_id) {
            let m = analyze_note(&n.body);
            return (
                format!(
                    "Заметка «{}»: {} слов, {} строк, ~{} мин чтения, чекбоксы {}/{}. \
                     Напиши «добавь чеклист» или «новая заметка <название>» для быстрых правок.",
                    n.title, m.words, m.lines, m.read_min, m.checks_done, m.checks_total
                ),
                Some("notes.analyze".into()),
                None,
            );
        }
    }

    // Context-aware Code assistance
    if source == AgentSource::Code
        || lower.contains("код")
        || lower.contains("шаблон")
        || lower.contains("функц")
    {
        if lower.contains("шаблон") || lower.contains("snippet") || lower.contains("функц") {
            let snip = if lower.contains("json") {
                "{\n  \"name\": \"karrenta-app\",\n  \"version\": \"8.2.0\",\n  \"style\": \"neubrutalism\"\n}\n"
            } else {
                "\npub fn greet(user: &str) -> String {\n    format!(\"I Kissed Lstick, {user}!\")\n}\n"
            };
            return (
                format!("Сгенерировал фрагмент:\n```\n{}\n```\nНажми «Вставить в код», чтобы добавить его в открытый файл.", snip.trim()),
                Some("code.generate".into()),
                Some(snip.to_string()),
            );
        }
        let active_code_id = if source == AgentSource::Desktop {
            app.panes
                .iter()
                .rev()
                .find(|p| p.kind == AppId::Code && !p.view.code_file_id.is_empty())
                .map(|p| p.view.code_file_id.clone())
                .unwrap_or_else(|| app.view.code_file_id.clone())
        } else {
            app.view.code_file_id.clone()
        };
        if let Some(f) = app.data.entry(&active_code_id) {
            let lang = detect_language(&f.name);
            let report = analyze_code(&f.name, &f.content).join("\n");
            return (
                format!("Анализ открытого файла ({lang}):\n{report}"),
                Some(format!("code.analyze({})", f.name)),
                None,
            );
        }
    }

    // System telemetry / status
    if lower.contains("статус")
        || lower.contains("систем")
        || lower.contains("cpu")
        || lower.contains("ram")
        || lower == "/status"
    {
        return (
            format!(
                "KarrentaOS {VERSION} «{CODENAME}»:\n\
                 • CPU: {:.1}% ({} потоков)\n\
                 • RAM: {:.2}/{:.2} ГБ\n\
                 • Приложений .kosapp: {}/{}\n\
                 • Пакетов KPM: {}\n\
                 • Открыто окон: {} | Режим: {}",
                app.sys.global_cpu_usage(),
                app.sys.cpus().len(),
                app.sys.used_memory() as f64 / 1e9,
                app.sys.total_memory() as f64 / 1e9,
                app.store.visible().len(),
                crate::desktop::ALL_APPS.len(),
                app.data.kpm.installed.len(),
                app.panes.len(),
                if app.data.settings.terminal_only {
                    "TTY (только терминал)"
                } else {
                    "Мозаика 8.2 (Neubrutalism)"
                }
            ),
            Some("sys.status".into()),
            None,
        );
    }

    // Math calculation
    if let Some(expr) = lower
        .strip_prefix("посчитай ")
        .or_else(|| lower.strip_prefix("calc "))
    {
        let res = evaluate(expr, AngleMode::Deg, 0.0).unwrap_or_else(|e| format!("Ошибка: {e}"));
        return (format!("{expr} = {res}"), Some("calc".into()), None);
    }

    // Context-specific helpful response
    let context_hint = match source {
        AgentSource::Desktop => "Я на связи с Десктопа — все сообщения сразу видны в Блокноте, Настройках, Коде и Терминале.",
        AgentSource::Notes => "Я вижу твою открытую заметку. Могу посчитать метрики («разбери заметку») или добавить чеклист («добавь чеклист»).",
        AgentSource::Settings => "Я в Настройках — просто скажи, какую тему, акцент, обои или режим GUI/TTY включить.",
        AgentSource::Code => "Я в редакторе Код — напиши «проверь код» или «шаблон rust» для генерации и вставки кода.",
        AgentSource::Terminal => "Я в Терминале krsh 4.0 — напиши «выполни <команда>» или «kpm list».",
    };
    (
        format!(
            "Принял из [{}]: «{}».\n{context_hint}\nПодсказка: введи `/help` для списка действий.",
            source.label(),
            prompt
        ),
        None,
        None,
    )
}

pub fn render_agent_panel(
    app: &mut KarrentaApp,
    ui: &mut egui::Ui,
    source: AgentSource,
    compact: bool,
) {
    let accent = ACCENTS[app.data.settings.accent_idx % ACCENTS.len()].1;
    let dark = app.data.settings.dark;
    let ink = ui.visuals().text_color();

    ui.horizontal_wrapped(|ui| {
        ui.label(
            RichText::new("АГЕНТ «ИСКРА»")
                .strong()
                .monospace()
                .color(accent_ink(accent, dark)),
        );
        ui.label(
            RichText::new(format!("SYNC · {}", source.label()))
                .small()
                .monospace(),
        );
        if ui.small_button("Очистить").clicked() {
            app.data.agent.clear();
            app.data.save();
        }
    });

    // Quick context actions
    ui.horizontal_wrapped(|ui| match source {
        AgentSource::Notes => {
            if ui.small_button("Разбор заметки").clicked() {
                ask_agent(app, source, "разбери заметку");
            }
            if ui.small_button("+ Чеклист").clicked() {
                ask_agent(app, source, "добавь чеклист");
            }
        }
        AgentSource::Settings => {
            if ui.small_button("Светлая/Тёмная").clicked() {
                let q = if app.data.settings.dark {
                    "включи светлую тему"
                } else {
                    "включи тёмную тему"
                };
                ask_agent(app, source, q);
            }
            if ui.small_button("Только TTY").clicked() {
                ask_agent(app, source, "отключи gui");
            }
        }
        AgentSource::Code => {
            if ui.small_button("Проверить код").clicked() {
                ask_agent(app, source, "проверь код");
            }
            if ui.small_button("Шаблон Rust").clicked() {
                ask_agent(app, source, "сгенерируй шаблон rust");
            }
            if let Some(snip) = app.data.agent.last_snippet.clone() {
                if ui.small_button("Вставить в код").clicked() {
                    if let Some(f) = app
                        .data
                        .files
                        .iter_mut()
                        .find(|f| f.id == app.view.code_file_id)
                    {
                        let mut next = f.content.clone();
                        next.push_str(&snip);
                        f.edit(next, true);
                        app.data.save();
                        app.push_toast("Фрагмент вставлен в открытый файл".into());
                    }
                }
            }
        }
        AgentSource::Terminal => {
            if ui.small_button("Статус системы").clicked() {
                ask_agent(app, source, "/status");
            }
            if ui.small_button("kpm doctor").clicked() {
                ask_agent(app, source, "kpm doctor");
            }
        }
        AgentSource::Desktop => {
            if ui.small_button("Статус").clicked() {
                ask_agent(app, source, "/status");
            }
            if ui.small_button("Помощь").clicked() {
                ask_agent(app, source, "/help");
            }
            if app.store.has(AppId::Code) && ui.small_button("Открыть Код").clicked() {
                app.open_app(AppId::Code);
            }
        }
    });

    ui.separator();
    let max_h = if compact {
        (ui.available_height() - 48.0).clamp(140.0, 360.0)
    } else {
        300.0
    };
    egui::ScrollArea::vertical()
        .id_salt(("agent_feed", source))
        .stick_to_bottom(true)
        .max_height(max_h)
        .show(ui, |ui| {
            for msg in &app.data.agent.messages {
                let is_user = msg.role == AgentRole::User;
                let bg = if is_user {
                    if dark {
                        Color32::from_rgb(0x22, 0x22, 0x22)
                    } else {
                        Color32::from_rgb(0xFF, 0xFB, 0xDC)
                    }
                } else if dark {
                    Color32::from_rgb(0x14, 0x14, 0x14)
                } else {
                    Color32::WHITE
                };
                egui::Frame::NONE
                    .fill(bg)
                    .stroke(Stroke::new(
                        if is_user { 2.0_f32 } else { 1.5_f32 },
                        if is_user { accent } else { ink },
                    ))
                    .inner_margin(7.0)
                    .show(ui, |ui| {
                        ui.horizontal_wrapped(|ui| {
                            let badge = msg.source.badge_color();
                            egui::Frame::NONE
                                .fill(badge)
                                .inner_margin(egui::Margin::symmetric(4, 1))
                                .show(ui, |ui| {
                                    ui.label(
                                        RichText::new(msg.source.label())
                                            .small()
                                            .strong()
                                            .color(on_accent(badge)),
                                    );
                                });
                            ui.label(
                                RichText::new(match msg.role {
                                    AgentRole::User => "Вы",
                                    AgentRole::Agent => "Искра",
                                    AgentRole::System => "Система",
                                })
                                .small()
                                .strong(),
                            );
                            if let Some(act) = &msg.action {
                                ui.label(
                                    RichText::new(format!("[{act}]"))
                                        .small()
                                        .monospace()
                                        .color(accent_ink(accent, dark)),
                                );
                            }
                        });
                        ui.label(RichText::new(&msg.text).size(13.5));
                    });
                ui.add_space(4.0);
            }
        });

    ui.separator();
    ui.horizontal(|ui| {
        let resp = ui.add(
            egui::TextEdit::singleline(&mut app.agent_draft)
                .id_salt(("agent_input", source))
                .hint_text("Спроси агента (синхронизировано)…")
                .desired_width((ui.available_width() - 68.0).max(110.0)),
        );
        let send = (resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)))
            || ui
                .add(
                    egui::Button::new(RichText::new("Отпр.").strong().color(on_accent(accent)))
                        .fill(accent),
                )
                .clicked();
        if send {
            let text = std::mem::take(&mut app.agent_draft);
            if !text.trim().is_empty() {
                ask_agent(app, source, &text);
            }
            resp.request_focus();
        }
    });
}
