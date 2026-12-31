use crate::{
    calc::{evaluate, AngleMode},
    desktop::{AppId, KarrentaApp, View},
    notes::Note,
    theme::{icon, ACCENTS},
};
use eframe::egui::*;

#[derive(Clone, Debug, PartialEq)]
pub enum Action {
    App(AppId),
    Theme(bool),
    Copy(String),
    Timer(u32),
    New(String),
    Run(String),
    File(String),
    Note(String),
    Task(String),
    Frog,
    Agent,
    Color(Color32, String),
    Setting,
}
impl Action {
    fn available(&self, app: &KarrentaApp) -> bool {
        use Action::*;
        app.store.has(match self {
            App(id) => *id,
            Run(_) => AppId::Terminal,
            Timer(_) => AppId::Focus,
            Note(_) | New(_) => AppId::Notes,
            File(_) => AppId::Files,
            Task(_) => AppId::Tasks,
            _ => return true,
        })
    }
}
pub fn parse(input: &str) -> Option<Action> {
    let raw = input.trim();
    let q = raw.to_lowercase();
    if let Some(cmd) = raw.strip_prefix('>') {
        return (!cmd.trim().is_empty()).then(|| Action::Run(cmd.trim().into()));
    }
    if let Some((verb, text)) = raw.split_once(' ') {
        if matches!(verb.to_lowercase().as_str(), "заметка" | "note") {
            return Some(Action::New(text.trim().into()));
        }
    }
    if let Some(hex) = q
        .strip_prefix('#')
        .filter(|s| s.len() == 6 && s.bytes().all(|b| b.is_ascii_hexdigit()))
    {
        let n = u32::from_str_radix(hex, 16).ok()?;
        return Some(Action::Color(
            Color32::from_rgb((n >> 16) as u8, (n >> 8) as u8, n as u8),
            raw.to_uppercase(),
        ));
    }
    match q.as_str() {
        "тёмная тема" | "темная тема" | "dark" => {
            return Some(Action::Theme(true))
        }
        "светлая тема" | "light" => return Some(Action::Theme(false)),
        "лягушка" | "frog" => return Some(Action::Frog),
        "агент" | "искра" | "agent" => return Some(Action::Agent),
        _ => {}
    }
    let n = q.trim_start_matches(|c: char| c.is_ascii_digit()).trim();
    if matches!(n, "мин" | "минут" | "минута" | "минуты" | "min" | "m") {
        let mins = q
            .split(|c: char| !c.is_ascii_digit())
            .next()?
            .parse::<u32>()
            .ok()?;
        return (1..=1440).contains(&mins).then_some(Action::Timer(mins));
    }
    if !q.is_empty()
        && q.len() <= 256
        && (q.contains(|c: char| c.is_ascii_digit()) || q == "pi" || q == "π")
    {
        return evaluate(&q, AngleMode::Deg, 0.).ok().map(Action::Copy);
    }
    None
}
impl KarrentaApp {
    pub fn search(&mut self) {
        let open = !self.luch_open;
        self.dismiss();
        self.luch_open = open;
        self.luch_query.clear();
        self.selection = 0;
    }
    fn results(&self) -> Vec<(String, &'static str, Action)> {
        use Action::*;
        let q = self.luch_query.trim().to_lowercase();
        let mut list = vec![];
        if let Some(act) = parse(&self.luch_query) {
            let title = match &act {
                Copy(s) => format!("= {s}    ·    Скопировать"),
                Color(c, h) => format!(
                    "{h}    ·    RGB  {}  {}  {}    ·    Скопировать",
                    c.r(),
                    c.g(),
                    c.b()
                ),
                New(s) => format!("Создать заметку «{s}»"),
                Timer(m) => format!("Запустить фокус на {m} мин"),
                Run(cmd) => format!("krsh   ›   {cmd}"),
                Theme(on) => if *on {
                    "Тёмная тема"
                } else {
                    "Светлая тема"
                }
                .into(),
                Frog => "Дневник Лягушки-мастера".into(),
                Agent => "Агент «Искра» (синхронизировано)".into(),
                _ => String::new(),
            };
            list.push((title, "Действие", act));
        }
        let q_norm = q.replace('ё', "е");
        for id in self.store.visible() {
            let name = self.app_title(id);
            if name.to_lowercase().replace('ё', "е").contains(&q_norm) || id.key().contains(&q_norm)
            {
                list.push((name.into(), "Приложение", App(id)))
            }
        }
        if !q.is_empty() {
            for name in [
                "Обои и фонари",
                "Язык",
                "Цвет акцента",
                "Профиль",
                "Движение",
                "Окна",
            ] {
                if name.to_lowercase().replace('ё', "е").contains(&q_norm) {
                    list.push((name.into(), "Настройки", Setting))
                }
            }
            for (name, act) in [
                ("Тёмная тема", Theme(true)),
                ("Светлая тема", Theme(false)),
                ("Лягушка-мастер", Frog),
                ("Агент «Искра»", Agent),
            ] {
                if name.to_lowercase().replace('ё', "е").contains(&q_norm)
                    && !list.iter().any(|(_, _, a)| a == &act)
                {
                    list.push((name.into(), "Действие", act))
                }
            }
            for f in &self.data.files {
                if self.data.live(&f.id)
                    && (f.name.to_lowercase().replace('ё', "е").contains(&q_norm)
                        || f.kind == crate::knfs::FileKind::Text
                            && f.content.to_lowercase().replace('ё', "е").contains(&q_norm))
                {
                    list.push((f.name.clone(), "KNFS", File(f.id.clone())))
                }
            }
            for n in &self.data.notes {
                if n.title.to_lowercase().replace('ё', "е").contains(&q_norm)
                    || n.body.to_lowercase().replace('ё', "е").contains(&q_norm)
                {
                    list.push((n.title.clone(), "Блокнот", Note(n.id.clone())))
                }
            }
            for t in &self.data.tasks {
                if t.text.to_lowercase().replace('ё', "е").contains(&q_norm) {
                    list.push((t.text.clone(), "Мои планы", Task(t.id.clone())))
                }
            }
        }
        list.retain(|(_, _, act)| act.available(self));
        list
    }
    pub fn perform(&mut self, ctx: &Context, act: Action) {
        if !act.available(self) {
            return;
        }
        self.dismiss();
        let mut v = View::default();
        match act {
            Action::App(id) => self.open_app(id),
            Action::Setting => self.open_app(AppId::Settings),
            Action::Theme(dark) => {
                self.data.settings.dark = dark;
                self.data.save()
            }
            Action::Copy(s) | Action::Color(_, s) => {
                ctx.copy_text(s);
                self.push_toast("Скопировано".into())
            }
            Action::Timer(m) => {
                v.focus_remaining = m * 60;
                v.focus_total = m * 60;
                v.focus_running = true;
                self.launch(AppId::Focus, v)
            }
            Action::New(title) => {
                let now = chrono::Local::now();
                let id = format!("n{}", now.timestamp_nanos_opt().unwrap_or_default());
                self.data.notes.insert(
                    0,
                    Note {
                        id: id.clone(),
                        title,
                        body: String::new(),
                        updated_at: now.timestamp(),
                        pinned: false,
                    },
                );
                self.data.save();
                v.notes_selected = id;
                self.launch(AppId::Notes, v)
            }
            Action::Note(id) => {
                v.notes_selected = id;
                self.launch(AppId::Notes, v)
            }
            Action::Task(id) => {
                v.task_target = id;
                self.launch(AppId::Tasks, v)
            }
            Action::File(id) => crate::files::open(self, &id, AppId::Files),
            Action::Run(cmd) => {
                self.run_terminal_command(&cmd);
                let term = std::mem::take(&mut self.view);
                if !self.data.settings.terminal_only {
                    self.launch(AppId::Terminal, term)
                }
            }
            Action::Frog => {
                self.frog_open = true;
                self.discover("Нашли меня через «Луч»")
            }
            Action::Agent => {
                self.agent_open = true;
            }
        }
    }
    pub fn luch(&mut self, ui: &mut Ui) {
        let a = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        let ctx = ui.ctx().clone();
        let (up, down, enter) = ctx.input_mut(|i| {
            (
                i.consume_key(Modifiers::NONE, Key::ArrowUp),
                i.consume_key(Modifiers::NONE, Key::ArrowDown),
                i.consume_key(Modifiers::NONE, Key::Enter),
            )
        });
        ui.horizontal(|ui| {
            let (r, _) = ui.allocate_exact_size(Vec2::splat(27.), Sense::hover());
            icon(ui.painter(), r, "search", ui.visuals().text_color(), a);
            let field = ui.add(
                TextEdit::singleline(&mut self.luch_query)
                    .frame(false)
                    .desired_width(ui.available_width() - 94.)
                    .font(FontId::proportional(22.))
                    .hint_text("Найти или выполнить…"),
            );
            field.request_focus();
            if field.changed() {
                self.selection = 0
            }
            ui.small("Луч 2.0");
        });
        let items = self.results();
        let count = items.len();
        ui.separator();
        if count == 0 {
            ui.label("Ничего не найдено. Попробуйте часть названия или текста.");
        }
        if up {
            self.selection = self
                .selection
                .checked_sub(1)
                .unwrap_or(count.saturating_sub(1))
        }
        if down {
            self.selection = (self.selection + 1) % count.max(1)
        }
        let mut action = None;
        ScrollArea::vertical().max_height(280.).show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 0.;
            for (idx, (title, kind, act)) in items.into_iter().enumerate() {
                let (r, resp) =
                    ui.allocate_exact_size(vec2(ui.available_width(), 40.), Sense::click());
                let on = idx == self.selection;
                if on || resp.hovered() {
                    ui.painter()
                        .rect_filled(r, 0., ui.visuals().widgets.hovered.bg_fill);
                }
                if on {
                    ui.painter().rect_filled(
                        Rect::from_min_size(r.min, vec2(4., r.height())),
                        0.,
                        a,
                    );
                    if up
                        || down
                        || ui.input(|i| i.events.iter().any(|e| matches!(e, Event::Text(_))))
                    {
                        resp.scroll_to_me(None)
                    }
                }
                let img = Rect::from_center_size(r.left_center() + vec2(25., 0.), Vec2::splat(21.));
                let ink = ui.visuals().text_color();
                match &act {
                    Action::Color(c, _) => {
                        ui.painter().rect_filled(img, 0., *c);
                    }
                    _ => icon(
                        ui.painter(),
                        img,
                        match &act {
                            Action::App(id) => id.key(),
                            Action::File(_) => "files",
                            Action::Note(_) | Action::New(_) => "notes",
                            Action::Task(_) => "tasks",
                            Action::Timer(_) => "focus",
                            Action::Run(_) => "terminal",
                            Action::Copy(_) => "calculator",
                            Action::Agent => "agent",
                            _ => "settings",
                        },
                        ink,
                        a,
                    ),
                }
                ui.painter()
                    .with_clip_rect(
                        ui.clip_rect().intersect(
                            r.shrink2(vec2(110., 0.))
                                .union(Rect::from_min_size(r.min, Vec2::ZERO)),
                        ),
                    )
                    .text(
                        r.left_center() + vec2(47., 0.),
                        Align2::LEFT_CENTER,
                        title,
                        FontId::proportional(16.),
                        ink,
                    );
                ui.painter().text(
                    r.right_center() - vec2(9., 0.),
                    Align2::RIGHT_CENTER,
                    kind,
                    FontId::proportional(13.),
                    ui.visuals().weak_text_color(),
                );
                if resp.on_hover_cursor(CursorIcon::PointingHand).clicked() || on && enter {
                    action = Some(act)
                }
            }
        });
        ui.separator();
        let mut hints = vec!["125 * 48"];
        for (id, hint) in [
            (AppId::Focus, "25 мин"),
            (AppId::Notes, "заметка Идея"),
            (AppId::Terminal, "> help"),
        ] {
            if self.store.has(id) {
                hints.push(hint);
            }
        }
        if hints.len() == 1 {
            hints.extend(["тёмная тема", "лягушка"]);
        }
        hints.push("#EF4444");
        ui.small(hints.join("      /      "));
        if let Some(act) = action {
            self.perform(&ctx, act)
        }
    }
}
