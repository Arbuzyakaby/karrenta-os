use crate::{
    desktop::{AppId, KarrentaApp, View},
    theme::{icon, ACCENTS},
};
use eframe::egui::*;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub enum Layout {
    Free,
    Full,
    Left,
    Right,
    Grid(usize, usize),
}
#[derive(Serialize, Deserialize)]
pub struct Pane {
    pub id: u64,
    pub kind: AppId,
    pub view: View,
    pub bounds: [f32; 4],
    pub mode: Layout,
    pub minimized: bool,
    #[serde(skip)]
    pub thumb: Vec<epaint::ClippedShape>,
    #[serde(skip)]
    pub source: Option<Rect>,
}
impl Pane {
    pub fn new(id: u64, kind: AppId, view: View, screen: Rect) -> Self {
        let [w, h] = match kind {
            AppId::Files => [806., 506.],
            AppId::Notes => [820., 504.],
            AppId::Code => [880., 540.],
            AppId::Packages => [740., 510.],
            AppId::Games => [408., 475.],
            AppId::Calculator => [466., 493.],
            AppId::Gallery => [676., 488.],
            AppId::Terminal => [720., 440.],
            AppId::Settings => [740., 560.],
            AppId::About => [640., 558.],
            AppId::Focus => [436., 285.],
            AppId::Telemetry => [500., 338.],
            _ => [498., 382.],
        };
        let d = ((id - 1) % 5) as f32 * 22.;
        Self {
            id,
            kind,
            view,
            bounds: [
                (screen.width() - w) * 0.5 + d,
                (screen.height() - h) * 0.43 + d,
                w,
                h,
            ],
            mode: Layout::Free,
            minimized: false,
            thumb: vec![],
            source: None,
        }
    }
    pub fn layer(&self) -> LayerId {
        LayerId::new(Order::Middle, Id::new(("pane", self.id)))
    }
    pub fn rect(&self, s: Rect) -> Rect {
        let [x, y, w, h] = self.bounds;
        match self.mode {
            Layout::Free => {
                let size = vec2(w.max(344.).min(s.width()), h.max(180.).min(s.height()));
                Rect::from_min_size(
                    pos2(
                        x.clamp(s.left(), (s.right() - size.x).max(s.left())),
                        y.clamp(s.top(), (s.bottom() - size.y).max(s.top())),
                    ),
                    size,
                )
            }
            Layout::Full => s,
            Layout::Left => Rect::from_min_max(s.min, pos2(s.center().x - 1., s.bottom())),
            Layout::Right => Rect::from_min_max(pos2(s.center().x + 1., s.top()), s.max),
            Layout::Grid(i, n) => {
                let cols = if n <= 1 {
                    1
                } else {
                    ((n as f32).sqrt().ceil() as usize)
                        .min((s.width() / 350.) as usize)
                        .max(1)
                };
                let rows = n.div_ceil(cols).max(1);
                let across = cols.min(n - i / cols * cols).max(1);
                let size = vec2(s.width() / across as f32, s.height() / rows as f32);
                Rect::from_min_size(
                    s.min + vec2((i % cols) as f32 * size.x, (i / cols) as f32 * size.y),
                    size,
                )
                .shrink(1.)
            }
        }
    }
}
fn edge(p: Pos2, s: Rect) -> Option<Layout> {
    if p.y <= s.top() + 10. {
        Some(Layout::Full)
    } else if p.x <= s.left() + 12. {
        Some(Layout::Left)
    } else if p.x >= s.right() - 12. {
        Some(Layout::Right)
    } else {
        None
    }
}
pub fn affordance(ui: &mut Ui, r: Rect, key: &str, label: &str, ink: Color32) -> Response {
    let resp = ui
        .interact(r, ui.id().with(key), Sense::click())
        .on_hover_cursor(CursorIcon::PointingHand)
        .on_hover_text(label);
    let p = ui.painter();
    let hovered_close = resp.hovered() && key == "close";
    if resp.hovered() {
        p.rect_filled(
            r,
            0.,
            if key == "close" {
                ACCENTS[0].1
            } else {
                Color32::from_rgba_unmultiplied(ink.r(), ink.g(), ink.b(), 36)
            },
        );
    }
    let c = r.center();
    let st = Stroke::new(
        1.7_f32,
        if hovered_close {
            crate::theme::on_accent(ACCENTS[0].1)
        } else {
            ink
        },
    );
    let line = |x, y, w, h| {
        p.line_segment([c + vec2(x, y), c + vec2(w, h)], st);
    };
    match key {
        "close" => {
            line(-5., -5., 5., 5.);
            line(5., -5., -5., 5.)
        }
        "min" => line(-6., 4., 6., 4.),
        "plus" => {
            line(-6., 0., 6., 0.);
            line(0., -6., 0., 6.)
        }
        "restore" => {
            p.rect_stroke(
                Rect::from_center_size(c + vec2(-1., 1.), Vec2::splat(10.)),
                0.,
                st,
                StrokeKind::Middle,
            );
            line(-3., -7., 7., -7.);
            line(7., -7., 7., 3.)
        }
        _ => {
            p.rect_stroke(
                Rect::from_center_size(c, Vec2::splat(12.)),
                0.,
                st,
                StrokeKind::Middle,
            );
        }
    }
    resp
}
impl KarrentaApp {
    pub fn raise(&mut self, i: usize, ctx: &Context) {
        if i >= self.panes.len() {
            return;
        }
        let mut w = self.panes.remove(i);
        w.minimized = false;
        ctx.move_to_top(w.layer());
        self.panes.push(w);
        ctx.request_repaint()
    }
    pub fn tile(&mut self) {
        let n = self.panes.iter().filter(|w| !w.minimized).count();
        let reset = self
            .panes
            .iter()
            .all(|w| w.minimized || matches!(w.mode,Layout::Grid(_,m) if m==n));
        for (i, w) in self.panes.iter_mut().filter(|w| !w.minimized).enumerate() {
            w.mode = if reset {
                Layout::Free
            } else {
                Layout::Grid(i, n)
            }
        }
    }
    pub fn windows(&mut self, ctx: &Context, s: Rect) {
        for (kind, view) in std::mem::take(&mut self.pending) {
            self.serial += 1;
            self.panes.push(Pane::new(self.serial, kind, view, s));
            self.raise(self.panes.len() - 1, ctx)
        }
        let pointer = ctx.pointer_interact_pos();
        if ctx.input(|i| i.pointer.any_pressed()) {
            if let Some(layer) = pointer.and_then(|p| ctx.layer_id_at(p)) {
                if let Some(i) = self
                    .panes
                    .iter()
                    .position(|w| w.layer() == layer && !w.minimized)
                {
                    self.raise(i, ctx)
                }
            }
        }
        let top_id = self.panes.iter().rev().find(|w| !w.minimized).map(|w| w.id);
        let order: Vec<u64> = self.panes.iter().map(|w| w.id).collect();
        let mut close_id = None;
        let a = ACCENTS[self.data.settings.accent_idx % ACCENTS.len()].1;
        for pane_id in order {
            let Some(i) = self.panes.iter().position(|w| w.id == pane_id) else {
                continue;
            };
            if self.panes[i].minimized {
                continue;
            }
            let active = Some(pane_id) == top_id;
            self.active = active
                && !self.start_open
                && !self.luch_open
                && !self.frog_open
                && !self.agent_open
                && self.switch.is_none();
            let kind = self.panes[i].kind;
            let r = self.panes[i].rect(s);
            let layer = self.panes[i].layer();
            let old_mode = self.panes[i].mode;
            let old_bounds = self.panes[i].bounds;
            let old_min = self.panes[i].minimized;
            let mut mode = old_mode;
            let mut bounds = old_bounds;
            let mut minimize = old_min;
            std::mem::swap(&mut self.panes[i].view, &mut self.view);
            Area::new(layer.id)
                .fixed_pos(r.min)
                .constrain(false)
                .default_size(r.size())
                .fade_in(!self.data.settings.still)
                .show(ctx, |ui| {
                    ui.set_min_size(r.size());
                    ui.set_max_size(r.size());
                    ui.set_clip_rect(r);
                    let p = ui.painter().clone();
                    let ink = ui.visuals().text_color();
                    let bg = ui.visuals().window_fill;
                    let surface = ui.visuals().panel_fill;
                    let bar = Rect::from_min_size(r.min, vec2(r.width(), 40.));
                    if mode == Layout::Free {
                        // Editorial Poster hard 5px solid black offset shadow
                        let shadow = r.translate(vec2(5., 5.));
                        let painter = ui.ctx().layer_painter(layer);
                        painter.rect_filled(shadow, 0., Color32::from_rgb(0x11, 0x11, 0x11));
                    }
                    let bar_fill = if active {
                        let tint = crate::canvas::pigment(kind);
                        if tint == Color32::from_rgb(0xFF, 0xFD, 0xF5) {
                            Color32::from_rgb(0xDA, 0xFA, 0x69)
                        } else {
                            tint
                        }
                    } else {
                        surface
                    };
                    p.rect_filled(r, 0., bg);
                    p.rect_filled(bar, 0., bar_fill);
                    let crimson = Color32::from_rgb(0xED, 0x23, 0x58);
                    let lime = Color32::from_rgb(0xDA, 0xFA, 0x69);
                    let stripe_col = if bar_fill == crimson { lime } else { crimson };
                    if active {
                        // Left poster registration stripe on active window header
                        p.rect_filled(
                            Rect::from_min_size(bar.min + vec2(2., 2.), vec2(8., 36.)),
                            0.,
                            stripe_col,
                        );
                    }
                    let border_col = if self.data.settings.dark {
                        if active {
                            Color32::from_rgb(0xFA, 0xF8, 0xF0)
                        } else {
                            Color32::from_gray(88)
                        }
                    } else if active {
                        Color32::from_rgb(0x11, 0x11, 0x11)
                    } else {
                        Color32::from_gray(110)
                    };
                    p.hline(r.x_range(), bar.bottom(), Stroke::new(2.0_f32, border_col));
                    p.rect_stroke(
                        r,
                        0.,
                        Stroke::new(2.5_f32, border_col),
                        StrokeKind::Inside,
                    );
                    let drag = Rect::from_min_max(bar.min, pos2(bar.right() - 150., bar.bottom()));
                    let label = self.app_title(kind);
                    let title_color = if active {
                        crate::theme::on_accent(bar_fill)
                    } else {
                        ink
                    };
                    let font = FontId::proportional(16.5);
                    icon(
                        &p,
                        Rect::from_center_size(r.min + vec2(28., 21.), Vec2::splat(20.)),
                        kind.key(),
                        title_color,
                        if active { stripe_col } else { a },
                    );
                    p.with_clip_rect(drag).text(
                        r.min + vec2(48., 21.),
                        Align2::LEFT_CENTER,
                        label,
                        font,
                        title_color,
                    );
                    let handle = ui.interact(drag, ui.id().with("drag"), Sense::click_and_drag());
                    let control = |i: f32| {
                        Rect::from_min_size(
                            pos2(bar.right() - 2. - 37. * i, r.top() + 2.),
                            vec2(37., 36.),
                        )
                    };
                    let ctrl_ink = title_color;
                    if affordance(ui, control(1.), "close", "Закрыть", ctrl_ink).clicked() {
                        close_id = Some(pane_id)
                    }
                    let full = mode == Layout::Full;
                    if affordance(
                        ui,
                        control(2.),
                        if full { "restore" } else { "max" },
                        if full {
                            "Восстановить"
                        } else {
                            "Развернуть"
                        },
                        ctrl_ink,
                    )
                    .clicked()
                        || handle.double_clicked()
                    {
                        mode = if full { Layout::Free } else { Layout::Full };
                    }
                    if affordance(ui, control(3.), "min", "Свернуть", ctrl_ink).clicked() {
                        minimize = true;
                    }
                    if affordance(ui, control(4.), "plus", "Новое окно", ctrl_ink).clicked() {
                        self.open_app(kind)
                    }
                    if let Some(pos) = pointer {
                        if handle.dragged() {
                            if mode != Layout::Free {
                                bounds[0] = pos.x - bounds[2] * 0.5;
                                bounds[1] = pos.y - 18.;
                                mode = Layout::Free;
                            } else {
                                bounds[0] = r.left() + handle.drag_delta().x;
                                bounds[1] = r.top() + handle.drag_delta().y;
                            }
                            if let Some(snap) = edge(pos, s) {
                                let mut target = s;
                                match snap {
                                    Layout::Left => target.max.x = s.center().x,
                                    Layout::Right => target.min.x = s.center().x,
                                    _ => {}
                                }
                                p.with_clip_rect(s).rect_stroke(
                                    target.shrink(3.),
                                    0.,
                                    Stroke::new(4_f32, a),
                                    StrokeKind::Inside,
                                );
                            }
                        }
                        if handle.drag_stopped() {
                            if let Some(snap) = edge(pos, s) {
                                mode = snap
                            }
                        }
                    }
                    if mode == Layout::Free {
                        let grip = Rect::from_min_max(r.max - Vec2::splat(18.), r.max);
                        let resize = ui
                            .interact(grip, ui.id().with("resize"), Sense::drag())
                            .on_hover_cursor(CursorIcon::ResizeNwSe);
                        for k in [6., 10., 14.] {
                            p.line_segment(
                                [r.max - vec2(k, 3.), r.max - vec2(3., k)],
                                Stroke::new(1_f32, ink),
                            );
                        }
                        if resize.dragged() {
                            let size = r.size() + resize.drag_delta();
                            bounds = [
                                r.left(),
                                r.top(),
                                size.x.max(344.).min(s.right() - r.left()),
                                size.y.max(180.).min(s.bottom() - r.top()),
                            ]
                        }
                    }
                    let body = Rect::from_min_max(r.min + vec2(15., 54.), r.max - vec2(15., 16.));
                    if body.is_positive() {
                        let mut child = ui.new_child(UiBuilder::new().max_rect(body));
                        child.set_clip_rect(body);
                        ScrollArea::both()
                            .id_salt("body")
                            .auto_shrink([false, false])
                            .show(&mut child, |ui| {
                                ui.set_width(body.width().max(310.));
                                crate::packages::Store::render(self, ui, kind)
                            });
                        if kind != AppId::Files {
                            let zone = ui.interact(body, ui.id().with("drop"), Sense::hover());
                            crate::files::drop_target(self, &zone, kind, None);
                        }
                    }
                });
            if let Some(pane) = self.panes.iter_mut().find(|w| w.id == pane_id) {
                std::mem::swap(&mut pane.view, &mut self.view);
                if mode != old_mode {
                    pane.mode = mode;
                }
                if bounds != old_bounds {
                    pane.bounds = bounds;
                }
                if minimize != old_min {
                    pane.minimized = minimize;
                }
                if self.switch.is_some()
                    || pane.minimized
                    || pane.thumb.is_empty()
                    || ctx.input(|i| i.pointer.any_pressed())
                {
                    pane.source = Some(r);
                    pane.thumb = ctx.graphics(|g| {
                        g.get(layer)
                            .map(|p| p.all_entries().cloned().collect())
                            .unwrap_or_default()
                    });
                }
            } else {
                self.view = View::default();
            }
        }
        if let Some(id) = close_id {
            self.panes.retain(|p| p.id != id);
        }
        if let Some(sw) = self.switch {
            if self.panes.is_empty() {
                self.switch = None;
            } else if sw >= self.panes.len() {
                self.switch = Some(self.panes.len() - 1);
            }
        }
    }
}
