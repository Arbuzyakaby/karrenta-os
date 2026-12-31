use crate::{
    desktop::{AppId, KarrentaApp},
    knfs::{atomic, WorkspaceData, DIRTY},
    soul::SoulEngine,
    theme::{apply_mosaic_theme, icon, ACCENTS},
};
use chrono::{Datelike, Timelike};
use eframe::egui::*;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

impl KarrentaApp {
    fn overlays(&mut self, ctx: &Context, s: Rect, a: Color32) {
        let restore = self.restore.is_some();
        if self.switch.is_some() && self.panes.is_empty() {
            self.switch = None
        }
        if restore
            || self.start_open
            || self.luch_open
            || self.frog_open
            || self.agent_open
            || self.switch.is_some()
        {
            let (key, anchor, offset, w) = if restore {
                ("restore", Align2::CENTER_CENTER, vec2(0., 0.), 430.)
            } else if self.luch_open {
                ("luch", Align2::CENTER_TOP, vec2(0., s.height() * 0.1), 592.)
            } else if self.agent_open {
                ("agent", Align2::RIGHT_BOTTOM, vec2(-12., -68.), 440.)
            } else if self.frog_open {
                ("journal", Align2::RIGHT_BOTTOM, vec2(-10., -66.), 360.)
            } else if self.start_open {
                ("launcher", Align2::LEFT_BOTTOM, vec2(10., -66.), 506.)
            } else {
                (
                    "overview",
                    Align2::CENTER_CENTER,
                    vec2(0., -26.),
                    (230. * self.panes.len().min(3) as f32 - 8.).max(330.),
                )
            };
            if restore {
                Area::new(Id::new("backdrop"))
                    .order(Order::Foreground)
                    .fixed_pos(Pos2::ZERO)
                    .show(ctx, |ui| {
                        let (r, _) =
                            ui.allocate_exact_size(ctx.screen_rect().size(), Sense::click());
                        ui.painter()
                            .rect_filled(r, 0., Color32::from_black_alpha(140));
                    });
            }
            let res=Area::new(Id::new(key)).order(Order::Foreground).anchor(anchor,offset).fade_in(!self.data.settings.still).show(ctx,|ui|{
            let frame_res = Frame::NONE.fill(ui.visuals().window_fill).stroke(Stroke::new(3_f32,if self.data.settings.dark { Color32::WHITE } else { Color32::BLACK })).inner_margin(16).show(ui,|ui|{
                ui.set_width(w);
                match key{
                    "luch"=>self.luch(ui),
                    "agent"=>crate::agent::render_agent_panel(self, ui, crate::agent::AgentSource::Desktop, false),
                    "restore"=>{
                        ui.heading("Заменить данные профиля?");
                        let ws=self.restore.as_ref().unwrap();
                        ui.label(format!("В копии {} объектов, {} заметок и {} задач. Открытые окна закроются. Текущие данные сначала сохранятся отдельной копией.",ws.files.len(),ws.notes.len(),ws.tasks.len()));
                        ui.horizontal(|ui|{
                            if ui.button("Отмена").clicked(){self.restore=None}
                            else if ui.button("Восстановить").clicked(){
                                self.flush();
                                match self.data.backup(){
                                    Ok(_)=>{
                                        if self.locked{
                                            if let Some(path)=WorkspaceData::storage_path().filter(|p|p.exists()){
                                                let copy=path.with_file_name(format!("damaged-{}.json",chrono::Local::now().timestamp_nanos_opt().unwrap_or_default()));
                                                if let Err(e)=std::fs::copy(path,copy){self.push_toast(e.to_string());return}
                                            }
                                        }
                                        self.data=self.restore.take().unwrap();self.panes.clear();self.pending.clear();self.preview_cache.clear();
                                        self.soul=SoulEngine{frog_pets:self.data.journal.pets,love_count:self.data.journal.love,cursor:0};
                                        self.locked=false;self.data.save();self.flush();self.dismiss();
                                        if self.error.is_none(){self.push_toast("Профиль восстановлен".into())}
                                    }
                                    Err(e)=>self.push_toast(e)
                                }
                            }
                        });
                    }
                    "journal"=>{
                        ui.horizontal(|ui|{
                            crate::apps::draw_frog_button(self,ui,62.);
                            ui.vertical(|ui|{ui.heading("Лягушка-мастер 2.0");ui.label(SoulEngine::frog_rank(self.soul.frog_pets));ui.small(format!("С {}  ·  Поглаживаний {}",self.data.journal.first,self.soul.frog_pets));});
                        });
                        ui.separator();ui.label(self.soul.phrase_for("frog"));
                        if ui.button("Ещё одна история").clicked(){self.soul.next_phrase("frog");}
                        ui.separator();ui.heading("Дневник");
                        if self.data.journal.finds.is_empty(){ui.label("Попробуйте погладить меня или погасить все фонари.");}
                        for e in &self.data.journal.finds{ui.label(format!("+  {e}"));}
                    }
                    "launcher"=>{
                        ui.horizontal_wrapped(|ui|{ui.heading("KarrentaOS");ui.monospace(crate::soul::VERSION);ui.separator();if ui.button("Луч  Ctrl+Space").clicked(){self.search()}
                            if ui.button("Агент  Ctrl+J").clicked(){self.dismiss();self.agent_open=true;}
                            if crate::packages::optional().any(|id|!self.store.has(id)) && ui.button("Установить приложения…").clicked(){
                                self.dismiss();self.store.manual=true;
                            }});
                        ui.separator();
                        ScrollArea::vertical()
                            .id_salt("launcher_apps")
                            .max_height((s.height() - 148.).max(180.))
                            .show(ui, |ui| {
                                for row in self.store.visible().chunks(3) {
                                    ui.horizontal(|ui| {
                                        for &id in row {
                                            let (r, resp) = ui
                                                .allocate_exact_size(vec2(156., 72.), Sense::click());
                                            let p = ui.painter();
                                            let ink = ui.visuals().text_color();
                                            p.rect_filled(
                                                r,
                                                0.,
                                                if resp.hovered() {
                                                    ui.visuals().widgets.hovered.bg_fill
                                                } else {
                                                    ui.visuals().panel_fill
                                                },
                                            );
                                            icon(
                                                p,
                                                Rect::from_center_size(
                                                    r.min + vec2(26., 24.),
                                                    Vec2::splat(25.),
                                                ),
                                                id.key(),
                                                ink,
                                                a,
                                            );
                                            p.text(
                                                r.left_bottom() + vec2(12., -10.),
                                                Align2::LEFT_BOTTOM,
                                                self.app_title(id),
                                                FontId::proportional(15.),
                                                ink,
                                            );
                                            if resp
                                                .on_hover_cursor(CursorIcon::PointingHand)
                                                .clicked()
                                            {
                                                self.open_app(id)
                                            }
                                        }
                                    });
                                }
                            });
                    }
                    _=>{
                        ui.horizontal(|ui|{ui.heading("Окна");if ui.button("Разложить мозаикой").clicked(){self.tile();self.dismiss()}});
                        let mut pick=None;
                        ScrollArea::vertical().max_height(s.height()-125.).show(ui,|ui|{
                            ui.horizontal_wrapped(|ui|{
                                for (i,pane) in self.panes.iter().enumerate(){
                                    let (r,resp)=ui.allocate_exact_size(vec2(222.,146.),Sense::click());
                                    let p=ui.painter();
                                    p.rect_filled(r,0.,ui.visuals().panel_fill);
                                    if let Some(src)=pane.source{
                                        let k=(210./src.width()).min(101./src.height());
                                        let ts=emath::TSTransform::new(r.center().to_vec2()-vec2(0.,14.)-src.center().to_vec2()*k,k);
                                        for entry in &pane.thumb{let mut shape=entry.shape.clone();shape.transform(ts);p.with_clip_rect(ts*entry.clip_rect.intersect(src)).add(shape);}
                                    }
                                    let title=format!("{}  ·  {}",self.app_title(pane.kind),pane.id);
                                    p.text(r.center_bottom()-vec2(0.,16.),Align2::CENTER_CENTER,title,FontId::proportional(14.),ui.visuals().text_color());
                                    if self.switch==Some(i)||resp.hovered(){p.rect_stroke(r,0.,Stroke::new(2_f32,a),StrokeKind::Inside);}
                                    if resp.clicked(){pick=Some(i)}
                                }
                            });
                        });
                        if let Some(i)=pick{self.raise(i,ctx);self.dismiss()}
                    }
                }
            });
            // Hard Neubrutalist offset shadow along bottom & right edges
            let r = frame_res.response.rect;
            let p = ui.painter();
            p.rect_filled(Rect::from_min_max(pos2(r.right(), r.top() + 5.), pos2(r.right() + 5., r.bottom() + 5.)), 0., Color32::BLACK);
            p.rect_filled(Rect::from_min_max(pos2(r.left() + 5., r.bottom()), pos2(r.right() + 5., r.bottom() + 5.)), 0., Color32::BLACK);
        }).response;
            if !restore
                && ctx.input(|i| {
                    i.pointer.any_pressed()
                        && i.pointer
                            .interact_pos()
                            .is_some_and(|p| s.contains(p) && !res.rect.contains(p))
                })
            {
                self.dismiss()
            }
        }
        if let Some(msg) = self
            .toast
            .as_ref()
            .filter(|(_, at)| at.elapsed().as_secs() < 4)
            .map(|(s, _)| s.clone())
            .or_else(|| self.error.clone())
        {
            Area::new("notice".into())
                .interactable(false)
                .order(Order::Tooltip)
                .anchor(Align2::CENTER_BOTTOM, vec2(0., -72.))
                .show(ctx, |ui| {
                    Frame::NONE
                        .fill(Color32::from_gray(10))
                        .stroke(Stroke::new(2_f32, a))
                        .inner_margin(12)
                        .show(ui, |ui| {
                            ui.set_max_width(580.);
                            ui.colored_label(Color32::WHITE, msg);
                        });
                });
        }
    }
}
impl KarrentaApp {
    pub fn frame_ui(&mut self, ctx: &Context) {
        crate::mcp::poll(self,ctx);
        apply_mosaic_theme(ctx, self.data.settings.dark, self.data.settings.accent_idx);
        let a = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        if self.store.busy() {
            self.store.poll();
            ctx.request_repaint_after(std::time::Duration::from_millis(80));
            if !self.store.busy() {
                self.panes.retain(|p| self.store.has(p.kind));
                self.switch = None;
                if self.store.failures.is_empty() {
                    self.store.manual = false;
                    self.push_toast(format!("Установлено приложений · {}", self.store.total));
                } else {
                    self.push_toast(
                        "Часть приложений не установлена. Повторите в Настройках".into(),
                    )
                }
            }
        }
        if (self.store.first || self.store.manual)
            && ctx.input_mut(|i| i.consume_key(Modifiers::NONE, Key::Escape))
        {
            self.store.skip();
        }
        if self.store.first || self.store.manual {
            self.ticks(ctx);
            self.setup(ctx);
            return;
        }
        if self.data.settings.terminal_only {
            self.ticks(ctx);
            crate::terminal::render_tty_mode(self, ctx);
            return;
        }
        if self.restore.is_none() && ctx.input_mut(|i| i.consume_key(Modifiers::CTRL, Key::Space)) {
            self.search()
        }
        if self.restore.is_none() && ctx.input_mut(|i| i.consume_key(Modifiers::CTRL, Key::J)) {
            let open = !self.agent_open;
            self.dismiss();
            self.agent_open = open;
        }
        if ctx.input_mut(|i| i.consume_key(Modifiers::CTRL | Modifiers::SHIFT, Key::M)) {
            self.tile()
        }
        if ctx.input(|i| i.key_pressed(Key::Escape)) {
            self.dismiss();
            self.restore = None
        }
        if !self.panes.is_empty()
            && ctx.input_mut(|i| {
                i.consume_key(Modifiers::CTRL, Key::Tab) || i.consume_key(Modifiers::ALT, Key::Tab)
            })
        {
            let n = self.panes.len();
            let i = self.switch.unwrap_or(n - 1);
            self.dismiss();
            self.switch = Some((i + n - 1) % n);
            self.switch_keyboard = true;
        }
        if let Some(i) = self.switch {
            if ctx.input(|i| {
                i.key_pressed(Key::Enter)
                    || self.switch_keyboard && !i.modifiers.ctrl && !i.modifiers.alt
            }) {
                self.raise(i, ctx);
                self.dismiss()
            }
        }
        self.ticks(ctx);
        TopBottomPanel::bottom("dock")
            .frame(Frame::NONE.fill(Color32::from_rgb(0x11, 0x11, 0x11)))
            .exact_height(56.)
            .show(ctx, |ui| self.dock(ui, a));
        let s = CentralPanel::default()
            .frame(Frame::NONE)
            .show(ctx, |ui| {
                self.surface(ui);
                ui.max_rect()
            })
            .inner;
        for file in ctx.input(|i| i.raw.dropped_files.clone()) {
            if !self.store.has(AppId::Files) {
                self.push_toast("Для импорта установите Проводник в Настройках".into());
                break;
            }
            if let Some(path) = file.path {
                let folder = self
                    .panes
                    .iter()
                    .rev()
                    .find(|w| !w.minimized && w.kind == AppId::Files)
                    .map(|p| p.view.files_folder.clone())
                    .unwrap_or("home".into());
                match self.data.import(&path, &folder) {
                    Ok(id) => crate::files::open(self, &id, AppId::Files),
                    Err(e) => self.push_toast(e),
                }
            }
        }
        self.windows(ctx, s);
        self.overlays(ctx, s, a)
    }
}
impl eframe::App for KarrentaApp {
    fn update(&mut self, ctx: &Context, _: &mut eframe::Frame) {
        self.frame_ui(ctx)
    }
    fn on_exit(&mut self, _: Option<&eframe::glow::Context>) {
        self.flush()
    }
}
fn tool(ui: &mut Ui, r: Rect, key: &str, hint: &str, active: bool, a: Color32) -> Response {
    let res = ui
        .interact(r, ui.id().with(key), Sense::click())
        .on_hover_cursor(CursorIcon::PointingHand)
        .on_hover_text(hint);
    let p = ui.painter();
    if active || res.hovered() {
        p.rect_filled(r.shrink(2.), 0., Color32::from_rgb(0x26, 0x26, 0x2C));
    }
    icon(
        p,
        Rect::from_center_size(r.center(), Vec2::splat(22.)),
        key,
        Color32::from_rgb(0xFA, 0xF8, 0xF0),
        a,
    );
    res
}
impl KarrentaApp {
    fn flush(&mut self) {
        self.last_save = Instant::now();
        if self.locked {
            return;
        }
        let Some(path) = WorkspaceData::storage_path() else {
            return;
        };
        if self.data.journal.pets != self.soul.frog_pets
            || self.data.journal.love != self.soul.love_count
        {
            self.data.journal.pets = self.soul.frog_pets;
            self.data.journal.love = self.soul.love_count;
            self.data.save()
        }
        if DIRTY.swap(false, Ordering::Relaxed) {
            match self.data.write_to(&path) {
                Ok(()) => self.error = None,
                Err(e) => {
                    self.error = Some(format!("KNFS · сохранить не удалось · {e}"));
                    self.data.save()
                }
            }
        }
        let bytes = if self.data.settings.no_restore {
            b"[]".to_vec()
        } else {
            serde_json::to_vec(&self.panes).unwrap_or_default()
        };
        if bytes != self.last_session && !bytes.is_empty() {
            match atomic(&path.with_file_name("session-8.json"), &bytes) {
                Ok(()) => self.last_session = bytes,
                Err(e) => self.error = Some(format!("Сеанс · {e}")),
            }
        }
    }
    fn ticks(&mut self, ctx: &Context) {
        let elapsed = self.last_tick.elapsed().as_secs();
        if elapsed > 0 {
            self.last_tick += Duration::from_secs(elapsed);
            let mut finished = false;
            for pane in &mut self.panes {
                let v = &mut pane.view;
                if v.focus_running {
                    v.focus_remaining = v.focus_remaining.saturating_sub(elapsed as u32);
                    if v.focus_remaining == 0 {
                        v.focus_running = false;
                        finished = true
                    }
                }
            }
            if finished {
                self.push_toast("Фокус завершён. Время на перерыв!".into());
                self.discover("Первый сеанс фокуса")
            }
        }
        if self.last_sys_refresh.elapsed() >= Duration::from_secs(2) {
            self.last_sys_refresh = Instant::now();
            self.sys.refresh_cpu_usage();
            self.sys.refresh_memory();
            self.cpu.push(self.sys.global_cpu_usage());
            if self.cpu.len() > 60 {
                self.cpu.remove(0);
            }
        }
        if let Some(w) = self.panes.iter_mut().rev().find(|w| !w.minimized) {
            let v = &mut w.view;
            if w.kind == AppId::Games
                && v.games_tab == 0
                && v.playing
                && !v.snake.over
                && !self.luch_open
                && !self.start_open
                && !self.frog_open
                && !self.agent_open
                && self.restore.is_none()
                && self.switch.is_none()
            {
                if self.last_snake.elapsed() >= Duration::from_millis(160) {
                    self.last_snake = Instant::now();
                    v.snake.step();
                    if v.snake.score > self.data.snake_best {
                        self.data.snake_best = v.snake.score;
                        self.data.save()
                    }
                }
                ctx.request_repaint_after(Duration::from_millis(20))
            }
        }
        if self.last_save.elapsed() >= Duration::from_millis(600) {
            self.flush()
        }
        ctx.request_repaint_after(Duration::from_millis(300))
    }
    fn dock(&mut self, ui: &mut Ui, a: Color32) {
        let s = ui.max_rect();
        let y = s.center().y;
        let p = ui.painter().clone();
        let ink = Color32::from_rgb(0xFA, 0xF8, 0xF0);
        let lime = Color32::from_rgb(0xDA, 0xFA, 0x69);
        p.hline(
            s.x_range(),
            s.top() + 1.,
            Stroke::new(2_f32, Color32::from_rgb(0x2A, 0x28, 0x32)),
        );
        let rect = |x, w| Rect::from_center_size(pos2(x, y), vec2(w, 46.));
        let start = rect(34., 52.);
        let r = ui
            .interact(start, Id::new("start"), Sense::click())
            .on_hover_cursor(CursorIcon::PointingHand)
            .on_hover_text("Пуск");
        let active_start = r.hovered() || self.start_open;
        let start_box = start.shrink(4.);
        p.rect_filled(
            start_box,
            0.,
            if active_start {
                lime
            } else {
                Color32::from_rgb(0x11, 0x11, 0x11)
            },
        );
        p.rect_stroke(
            start_box,
            0.,
            Stroke::new(2.0_f32, lime),
            StrokeKind::Inside,
        );
        let start_fg = if active_start {
            Color32::from_rgb(0x11, 0x11, 0x11)
        } else {
            ink
        };
        icon(
            &p,
            Rect::from_center_size(start.center(), Vec2::splat(24.)),
            "about",
            start_fg,
            if active_start {
                Color32::from_rgb(0xED, 0x23, 0x58)
            } else {
                lime
            },
        );
        if r.clicked() {
            let open = !self.start_open;
            self.dismiss();
            self.start_open = open
        }
        if tool(
            ui,
            rect(87., 44.),
            "search",
            "Луч   Ctrl + Space",
            self.luch_open,
            a,
        )
        .clicked()
        {
            self.search()
        }
        if tool(
            ui,
            rect(131., 44.),
            "tile",
            "Мозаика   Ctrl + Shift + M",
            false,
            a,
        )
        .clicked()
        {
            self.tile()
        }
        let count = self.panes.len();
        let overview = rect(175., 42.);
        let resp = ui
            .interact(overview, Id::new("overview_button"), Sense::click())
            .on_hover_cursor(CursorIcon::PointingHand)
            .on_hover_text("Обзор окон   Ctrl + Tab");
        p.rect_stroke(
            overview.shrink2(vec2(9., 13.)),
            0.,
            Stroke::new(1.6_f32, if resp.hovered() { a } else { ink }),
            StrokeKind::Inside,
        );
        p.text(
            overview.center(),
            Align2::CENTER_CENTER,
            count,
            FontId::monospace(13.),
            ink,
        );
        if resp.clicked() {
            if count > 0 {
                let open = self.switch.is_none();
                self.dismiss();
                if open {
                    self.switch = Some(count - 1)
                }
            } else {
                self.push_toast("Открытых окон пока нет".into())
            }
        }
        let visible = self.store.visible();
        let center_avail = (s.width() - 424.).max(26.);
        let width = (center_avail / visible.len().max(1) as f32).clamp(24., 50.);
        let strip_w = width * visible.len() as f32;
        let origin = ((s.width() - strip_w) * 0.5)
            .min(s.right() - 216. - strip_w)
            .max(198.);
        for (i, &id) in visible.iter().enumerate() {
            let x = origin + (i as f32 + 0.5) * width;
            let found = self
                .panes
                .iter()
                .rposition(|w| w.kind == id && !w.minimized)
                .or_else(|| self.panes.iter().rposition(|w| w.kind == id));
            let top = self.panes.iter().rposition(|w| !w.minimized);
            let active = found.is_some() && top == found;
            let raw_tint = crate::canvas::pigment(id);
            let tint = if raw_tint == Color32::from_rgb(0xFF, 0xFD, 0xF5) {
                lime
            } else {
                raw_tint
            };
            let resp = tool(ui, rect(x, width), id.key(), self.app_title(id), active, tint);
            if let Some(j) = found {
                let n = self.panes.iter().filter(|w| w.kind == id).count().min(4);
                for k in 0..n {
                    let l = x + (k as f32 - (n as f32 - 1.) * 0.5) * 9. - 3.5;
                    p.line_segment(
                        [pos2(l, y + 20.), pos2(l + 7., y + 20.)],
                        Stroke::new(3_f32, if self.panes[j].minimized { ink } else { tint }),
                    );
                }
            }
            if resp.middle_clicked() || resp.clicked() && ui.input(|i| i.modifiers.shift) {
                self.open_app(id)
            } else if resp.clicked() {
                self.dismiss();
                if let Some(j) = found {
                    if active {
                        self.panes[j].minimized = true
                    } else {
                        self.raise(j, ui.ctx())
                    }
                } else {
                    self.open_app(id)
                }
            }
            resp.context_menu(|ui| {
                if ui.button("Новое окно").clicked() {
                    self.open_app(id);
                    ui.close_menu()
                }
                for j in (0..count).rev() {
                    if self.panes[j].kind == id
                        && ui
                            .button(format!("{}  ·  {}", self.app_title(id), self.panes[j].id))
                            .clicked()
                    {
                        self.raise(j, ui.ctx());
                        ui.close_menu();
                        break;
                    }
                }
            });
        }
        let right = s.right();
        if tool(
            ui,
            rect(right - 188., 40.),
            "agent",
            "Агент «Искра» (SYNC)   Ctrl + J",
            self.agent_open,
            a,
        )
        .clicked()
        {
            let open = !self.agent_open;
            self.dismiss();
            self.agent_open = open;
        }
        if tool(
            ui,
            rect(right - 148., 40.),
            "theme",
            "Сменить тему",
            false,
            a,
        )
        .clicked()
        {
            self.data.settings.dark = !self.data.settings.dark;
            self.data.save()
        }
        if let Some(tex) = &self.textures.frog {
            let r = rect(right - 105., 38.);
            p.image(
                tex.id(),
                Rect::from_center_size(r.center(), Vec2::splat(32.)),
                Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                Color32::WHITE,
            );
            if ui
                .interact(r, Id::new("frog_tray"), Sense::click())
                .on_hover_cursor(CursorIcon::PointingHand)
                .on_hover_text("Дневник Лягушки")
                .clicked()
            {
                let open = !self.frog_open;
                self.dismiss();
                self.frog_open = open
            }
        }
        let now = chrono::Local::now();
        for (dy, pattern, size) in [(-9., "%H:%M", 16.), (10., "%d.%m.%y", 12.)] {
            p.text(
                pos2(right - 17., y + dy),
                Align2::RIGHT_CENTER,
                now.format(pattern),
                FontId::monospace(size),
                ink,
            );
        }
    }
    fn surface(&mut self, ui: &mut Ui) {
        let s = ui.max_rect();
        let p = ui.painter().clone();
        let street = self.data.settings.wallpaper == "street";
        if street {
            crate::street::street(self, ui, s)
        } else {
            self.draw_wallpaper(ui, s)
        }
        let full = self.data.settings.install_mode == "full";
        if full { crate::canvas::desktop(self,ui,s); }
        let light = self.data.settings.wallpaper == "editorial"
            || (self.data.settings.wallpaper == "lipstick" || self.data.settings.wallpaper == "grid" || self.data.settings.wallpaper == "neubrutal")
                && !self.data.settings.dark;
        let c = if light {
            Color32::BLACK
        } else {
            Color32::from_gray(250)
        };
        let now = chrono::Local::now();
        let x = s.width() * 0.047;
        let y = s.height() * 0.071;
        let scale = (s.width() / 1280.).min(s.height() / 735.).clamp(0.65, 1.42);
        let a = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        let day = [
            "Понедельник",
            "Вторник",
            "Среда",
            "Четверг",
            "Пятница",
            "Суббота",
            "Воскресенье",
        ][now.weekday().num_days_from_monday() as usize];
        let month = [
            "января",
            "февраля",
            "марта",
            "апреля",
            "мая",
            "июня",
            "июля",
            "августа",
            "сентября",
            "октября",
            "ноября",
            "декабря",
        ][now.month0() as usize];
        p.rect_filled(
            Rect::from_min_size(pos2(x, y + 5.), Vec2::splat(13. * scale)),
            0.,
            a,
        );
        p.text(
            pos2(x + 25. * scale, y),
            Align2::LEFT_TOP,
            format!("{day}, {} {month}", now.day()),
            FontId::proportional(20. * scale),
            c,
        );
        if full {
            let at = |u,v| pos2(x+u*scale,y+v*scale);
            p.line(vec![at(-6.,138.),at(88.,131.),at(188.,134.),at(267.,126.),at(178.,139.)],
                Stroke::new(5.*scale,Color32::from_rgb(237,35,88)));
        }
        p.text(
            pos2(x - 6. * scale, y + 17. * scale),
            Align2::LEFT_TOP,
            now.format("%H:%M"),
            FontId::proportional(104. * scale),
            c,
        );
        let (salute, phrase) = self
            .soul
            .greeting_for_hour(now.hour(), &self.data.settings.name);
        let label = p.text(
            pos2(x, y + 146. * scale),
            Align2::LEFT_TOP,
            salute.chars().take(31).collect::<String>(),
            FontId::proportional(18. * scale),
            c,
        );
        if ui
            .interact(label, Id::new("greeting"), Sense::click())
            .on_hover_cursor(CursorIcon::PointingHand)
            .clicked()
        {
            self.push_toast(phrase.into());
            self.soul.next_phrase("desktop");
        }
        if self.data.settings.show_desktop_frog {
            let t = ui.input(|i| i.time);
            let d = (t - self.jump) as f32;
            let offset = if self.data.settings.still {
                0.
            } else if d < 0.44 {
                ui.ctx().request_repaint();
                (d / 0.44 * std::f32::consts::PI).sin() * 39.
            } else {
                (t as f32 * 1.6).sin() * 2.
            };
            let center = pos2(s.right() - 75. * scale, s.bottom() - 62. * scale - offset);
            let r = Rect::from_center_size(center, Vec2::splat(86. * scale));
            if street {
                let foot = pos2(center.x, s.bottom() - 26. * scale);
                for dx in [-42., 42.] {
                    p.line_segment(
                        [
                            foot + vec2(dx * scale, 0.),
                            foot + vec2(dx * scale, 26. * scale),
                        ],
                        Stroke::new(6. * scale, Color32::BLACK),
                    );
                }
                p.rect_filled(Rect::from_center_size(foot, vec2(119., 7.) * scale), 0., a);
            }
            if let Some(tex) = &self.textures.frog {
                p.image(
                    tex.id(),
                    r,
                    Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                    Color32::WHITE,
                );
            }
            if !self.data.settings.still && t % 5.3 < 0.15 {
                for x in [84., 174.] {
                    let eye = r.min + vec2(x, 85.) * r.width() / 256.;
                    p.circle_filled(
                        eye,
                        24. * r.width() / 256.,
                        Color32::from_rgb(115, 219, 104),
                    );
                    p.line_segment(
                        [eye - vec2(6. * scale, 0.), eye + vec2(6. * scale, 0.)],
                        Stroke::new(2.0_f32, Color32::BLACK),
                    );
                }
            }
            let frog = ui
                .interact(r, Id::new("frog"), Sense::click())
                .on_hover_cursor(CursorIcon::PointingHand)
                .on_hover_text("Погладить   ·   ПКМ — дневник");
            if frog.clicked() {
                self.jump = t;
                self.pet()
            }
            if frog.secondary_clicked() {
                self.dismiss();
                self.frog_open = true
            }
        }
    }
}
