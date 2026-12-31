//! Positions are fractions of the usable desktop, independent of DPI.
use crate::{
    desktop::{AppId, KarrentaApp},
    theme::icon,
};
use eframe::egui::*;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const INK: Color32 = Color32::from_rgb(0x11, 0x11, 0x11);
const PAPER_DARK: Color32 = Color32::from_rgb(0x13, 0x12, 0x17);
const MILK: Color32 = Color32::from_rgb(0xFF, 0xFD, 0xF5);
const COLORS: [Color32; 5] = [
    Color32::from_rgb(0xED, 0x23, 0x58), // Poster crimson
    Color32::from_rgb(0xDA, 0xFA, 0x69), // Poster acid lime
    Color32::from_rgb(0x9E, 0x8C, 0xFF), // Poster lavender
    Color32::from_rgb(0xFF, 0xFD, 0xF5), // Warm editorial paper
    Color32::from_rgb(0x5F, 0xD0, 0xF8), // Sky accent
];
pub fn paper(dark: bool) -> Color32 {
    if dark {
        PAPER_DARK
    } else {
        MILK
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Sticker {
    pub pos: [f32; 2],
    pub kind: usize,
    pub color: usize,
    pub size: f32,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Canvas {
    pub icons: BTreeMap<String, [f32; 2]>,
    pub shapes: Vec<Sticker>,
    pub snap: bool,
    #[serde(default)]
    pub aligned: bool,
    #[serde(skip)]
    pub editing: bool,
}
impl Canvas {
    pub fn add(&mut self) -> bool {
        if self.shapes.len() >= 64 {
            return false;
        }
        self.shapes.push(Sticker {
            pos: [
                rand::random_range(0.18..0.83),
                rand::random_range(0.16..0.77),
            ],
            kind: rand::random_range(0..4),
            color: rand::random_range(0..5),
            size: rand::random_range(0.09..0.27),
        });
        true
    }
}
fn place(s: Rect, xy: [f32; 2], size: Vec2) -> Rect {
    let pad = size * 0.5 + Vec2::splat(5.);
    let center = (s.min + s.size() * vec2(xy[0], xy[1])).clamp(s.min + pad, s.max - pad);
    Rect::from_center_size(center, size)
}
fn moved(s: Rect, r: Rect, resp: &Response, snap: bool) -> [f32; 2] {
    let mut v = r.center() - s.min + resp.drag_delta();
    if snap && resp.drag_stopped() {
        v = (v / 24.).round() * 24.;
    }
    let v = v / s.size();
    [v.x.clamp(0., 1.), v.y.clamp(0., 1.)]
}
fn draw(p: &Painter, r: Rect, k: usize, c: Color32) {
    let a = r.center();
    let d = r.width() / 2.;
    let border = Stroke::new(2.5_f32, INK);
    match k % 4 {
        0 => {
            p.circle(a, d, c, border);
        }
        1 => {
            p.add(Shape::convex_polygon(
                vec![r.center_top(), r.right_bottom(), r.left_bottom()],
                c,
                border,
            ));
        }
        2 => {
            for i in 0..8 {
                let v = Vec2::angled(i as f32 * std::f32::consts::PI / 8.) * d;
                p.line_segment([a - v, a + v], Stroke::new(d * 0.21, c));
            }
        }
        _ => {
            // Lipstick print, built from strips following the two lip contours.
            let point = |x: f32, y: f32| a + vec2(x + y * 0.24, y - x * 0.24) * d * 0.94;
            let contour = |x: f32| {
                let w = 1. - x * x;
                let top = -w * (0.39 + 0.21 * (x.abs() * 5.).sin());
                let seam = 0.07 * (x * 4.).cos() * w;
                [
                    point(x, top),
                    point(x, seam - 0.045 * w),
                    point(x, seam + 0.06 * w),
                    point(x, w * 0.48),
                ]
            };
            let mut mesh = Mesh::default();
            for i in 0..=64u32 {
                let x = i as f32 / 32. - 1.;
                for pt in contour(x) {
                    mesh.colored_vertex(pt, c);
                }
                if i > 0 {
                    for j in [0, 2] {
                        let k = 4 * (i - 1) + j;
                        mesh.add_triangle(k, k + 1, k + 4);
                        mesh.add_triangle(k + 1, k + 5, k + 4);
                    }
                }
            }
            p.add(Shape::mesh(mesh));
            p.line(
                vec![point(-0.49, 0.22), point(-0.3, 0.30), point(-0.12, 0.34)],
                Stroke::new(d * 0.05, MILK),
            );
        }
    }
}
pub fn pigment(id: AppId) -> Color32 {
    use AppId::*;
    COLORS[match id {
        Files | Code | Tasks => 2,
        Notes | Packages | Focus => 1,
        Calculator | Settings | Games => 0,
        Terminal | Telemetry | Trash | About | Gallery => 3,
    }]
}

pub fn sticker_button(ui: &mut Ui, label: &str, id: AppId, _angle: f32) -> Response {
    let fill = pigment(id);
    let fg = crate::theme::on_accent(fill);
    let galley = ui
        .painter()
        .layout_no_wrap(label.into(), FontId::proportional(14.), fg);
    let (r, resp) = ui.allocate_exact_size(galley.size() + vec2(22., 14.), Sense::click());
    let p = ui.painter();
    let strip = r.shrink2(vec2(1., 2.));
    let border = if ui.visuals().dark_mode {
        Color32::from_rgb(0xFA, 0xF8, 0xF0)
    } else {
        INK
    };
    p.rect_filled(strip.translate(vec2(3., 3.)), 0., INK);
    let active_fill = if resp.hovered() || resp.has_focus() {
        COLORS[1]
    } else {
        fill
    };
    let active_fg = crate::theme::on_accent(active_fill);
    p.rect_filled(strip, 0., active_fill);
    p.rect_stroke(strip, 0., Stroke::new(2.0_f32, border), StrokeKind::Inside);
    let galley = p.layout_no_wrap(label.into(), FontId::proportional(14.), active_fg);
    p.galley(strip.center() - galley.size() * 0.5, galley, active_fg);
    resp.on_hover_cursor(CursorIcon::PointingHand)
}

fn shortcut(p: &Painter, id: AppId, r: Rect, fill: Color32, hovered: bool) {
    let offset = if hovered { vec2(2., 2.) } else { vec2(4., 4.) };
    let box_r = if hovered {
        r.translate(vec2(-1., -1.))
    } else {
        r
    };
    p.rect_filled(box_r.translate(offset), 0., INK);
    p.rect_filled(box_r, 0., fill);
    p.rect_stroke(box_r, 0., Stroke::new(2.2_f32, INK), StrokeKind::Inside);
    let fg = INK;
    let dot = if fill == COLORS[0] {
        MILK
    } else if fill == COLORS[1] {
        COLORS[0]
    } else {
        COLORS[1]
    };
    icon(p, box_r.shrink(box_r.width() * 0.24), id.key(), fg, dot);
}

fn layout(i: usize, aligned: bool) -> [f32; 2] {
    let col = i % 5;
    let row = i / 5;
    let x = 0.09 + col as f32 * 0.122;
    let y = 0.408 + row as f32 * 0.173;
    if aligned {
        return [x, y];
    }
    [
        x + [0., 0.012, -0.006][row % 3],
        y + [0.005, -0.008, 0.004, 0.006, -0.005][col],
    ]
}

pub fn desktop(app: &mut KarrentaApp, ui: &mut Ui, s: Rect) {
    let p = ui.painter().clone();
    let ids = app.store.visible();
    let mut launch = None;
    let mut changed = false;
    let mut file = None;
    let recent: Vec<_> = app
        .data
        .files
        .iter()
        .rev()
        .filter(|f| app.data.live(&f.id))
        .take(2)
        .collect();
    let canvas = &mut app.data.settings.canvas;
    let edit = canvas.editing;
    let mut remove = None;
    for (i, item) in canvas.shapes.iter_mut().take(64).enumerate() {
        let r = place(
            s,
            item.pos,
            Vec2::splat(item.size.clamp(0.06, 0.42) * s.height().min(s.width())),
        );
        draw(&p, r, item.kind, COLORS[item.color % 5]);
        if edit {
            let resp = ui
                .interact(r, Id::new(("shape", i)), Sense::click_and_drag())
                .on_hover_cursor(CursorIcon::Grab);
            if resp.hovered() {
                p.rect_stroke(
                    r,
                    3.,
                    Stroke::new(1_f32, Color32::GRAY),
                    StrokeKind::Outside,
                );
                let dy = ui.input(|i| i.smooth_scroll_delta.y);
                if dy != 0. {
                    item.size = (item.size + dy * 0.001).clamp(0.06, 0.42);
                    changed = true;
                }
            }
            if resp.dragged() || resp.drag_stopped() {
                item.pos = moved(s, r, &resp, canvas.snap);
                changed = true;
            }
            if resp.clicked() {
                item.color = (item.color % 5 + 1) % 5;
                changed = true;
            }
            if resp.secondary_clicked() {
                remove = Some(i);
            }
        }
    }
    if let Some(i) = remove {
        canvas.shapes.remove(i);
        changed = true;
    }
    let dark = app.data.settings.dark;
    let light_wall = app.data.settings.wallpaper == "editorial"
        || (app.data.settings.wallpaper == "lipstick"
            || app.data.settings.wallpaper == "grid"
            || app.data.settings.wallpaper == "neubrutal")
            && !dark;
    let label_fg = if light_wall { INK } else { MILK };
    let scale = (s.width() / 1100.).min(s.height() / 680.).clamp(0.77, 1.24);
    for (i, id) in ids.iter().copied().enumerate() {
        let xy = canvas
            .icons
            .get(id.key())
            .copied()
            .unwrap_or_else(|| layout(i, canvas.aligned));
        let r = place(s, xy, vec2(114., 88.) * scale);
        let resp = ui
            .interact(r, Id::new(("shortcut", id)), Sense::click_and_drag())
            .on_hover_cursor(CursorIcon::PointingHand);
        if resp.dragged() || resp.drag_stopped() {
            canvas
                .icons
                .insert(id.key().into(), moved(s, r, &resp, canvas.snap));
            changed = true;
        }
        if resp.clicked() {
            launch = Some(id);
        }
        let a = r.center() - vec2(0., 13. * scale);
        let tile = Rect::from_center_size(a, Vec2::splat(52. * scale));
        shortcut(
            &p,
            id,
            tile,
            if resp.hovered() { COLORS[1] } else { pigment(id) },
            resp.hovered(),
        );
        let name = crate::i18n::tr(&app.data.settings.language, id.key());
        let font = FontId::proportional((13. * scale).max(11.));
        let galley = p.layout_no_wrap(name.into(), font, label_fg);
        let cap = Rect::from_center_size(
            r.center_bottom() - vec2(0., 9. * scale),
            galley.size() + vec2(8., 2.),
        );
        if !light_wall {
            p.rect_filled(cap, 0., Color32::from_rgba_unmultiplied(0x11, 0x11, 0x11, 185));
        }
        p.galley(cap.center() - galley.size() * 0.5, galley, label_fg);
    }
    let panel = Rect::from_min_size(
        s.min + vec2(s.width() * 0.688, 0.077 * s.height()),
        vec2(s.width() * 0.276, 188. * scale),
    );
    p.rect_filled(panel.translate(Vec2::splat(5.)), 0., INK);
    p.rect(panel, 0., MILK, Stroke::new(2.2_f32, INK), StrokeKind::Inside);
    let row = |i: usize, title: &str, head: bool| {
        let r = Rect::from_min_size(
            panel.min + vec2(12., (6. + 29. * i as f32) * scale),
            vec2(panel.width() - 24., 28. * scale),
        );
        let resp = ui
            .interact(r, Id::new(("quick", i)), Sense::click())
            .on_hover_cursor(CursorIcon::PointingHand);
        if resp.hovered() || head {
            p.rect_filled(
                r,
                0.,
                if resp.hovered() {
                    COLORS[0]
                } else {
                    COLORS[1]
                },
            );
        }
        let fg = if resp.hovered() { MILK } else { INK };
        let font = FontId::proportional(if head { 15.5 * scale } else { 14. * scale });
        let mut job = eframe::egui::text::LayoutJob::simple_singleline(
            title.replace(['\r', '\n'], " "),
            font,
            fg,
        );
        job.wrap.max_width = r.width() - 12.;
        job.wrap.max_rows = 1;
        job.wrap.break_anywhere = true;
        let galley = p.layout_job(job);
        let clipped = galley.elided;
        p.galley(
            r.left_center() + vec2(6., -galley.size().y / 2.),
            galley,
            fg,
        );
        if head {
            let at = r.right_center() - vec2(10., 0.);
            p.line(
                vec![at - vec2(4., 4.), at, at + vec2(-4., 4.)],
                Stroke::new(1.5_f32, fg),
            );
        }
        let resp = if clipped {
            resp.on_hover_text(title)
        } else {
            resp
        };
        resp.clicked()
    };
    if row(0, "Мои планы", true) {
        launch = Some(AppId::Tasks);
    }
    for (i, t) in app
        .data
        .tasks
        .iter_mut()
        .filter(|t| !t.done)
        .take(2)
        .enumerate()
    {
        if row(i + 1, &format!("□   {}", t.text), false) {
            t.done = true;
            changed = true;
        }
    }
    if app.data.tasks.iter().all(|t| t.done) && row(1, "+   Добавить задачу", false) {
        launch = Some(AppId::Tasks);
    }
    if row(3, "Файлы", true) {
        launch = Some(AppId::Files);
    }
    for (i, f) in recent.iter().enumerate() {
        if row(i + 4, &f.name, false) {
            file = Some(f.id.clone());
        }
    }
    let tools = Rect::from_min_size(
        s.left_bottom() + vec2(20., -50.),
        vec2(s.width() - 145., 42.),
    );
    ui.scope_builder(UiBuilder::new().max_rect(tools), |ui| {
        ui.horizontal(|ui| {
            let main_fill = if edit { COLORS[0] } else { COLORS[1] };
            let main_fg = crate::theme::on_accent(main_fill);
            let main_btn = Button::new(
                RichText::new(if edit {
                    "Готово"
                } else {
                    "Оформить стол"
                })
                .strong()
                .color(main_fg),
            )
            .fill(main_fill)
            .stroke(Stroke::new(2.0_f32, INK))
            .corner_radius(CornerRadius::same(14));
            if ui.add(main_btn).clicked() {
                canvas.editing = !edit;
            }
            if edit {
                if ui
                    .add_enabled(canvas.shapes.len() < 64, Button::new("+ Фигура"))
                    .clicked()
                {
                    changed |= canvas.add();
                }
                changed |= ui.toggle_value(&mut canvas.snap, "Привязка").changed();
                if ui
                    .button(if canvas.aligned {
                        "Сломать сетку"
                    } else {
                        "Выровнять"
                    })
                    .clicked()
                {
                    canvas.aligned = !canvas.aligned;
                    canvas.icons.clear();
                    changed = true;
                }
                if ui
                    .button("Перемешать")
                    .on_hover_text("Случайно переставить ярлыки")
                    .clicked()
                {
                    use rand::seq::SliceRandom;
                    let mut slots: Vec<_> = (0..ids.len()).map(|i| layout(i, false)).collect();
                    slots.shuffle(&mut rand::rng());
                    canvas.aligned = false;
                    canvas.icons = ids
                        .iter()
                        .zip(slots)
                        .map(|(id, xy)| (id.key().into(), xy))
                        .collect();
                    changed = true;
                }
                if ui.button("Без фигур").clicked() {
                    canvas.shapes.clear();
                    changed = true;
                }
            }
        });
    });
    if edit {
        p.text(
            tools.left_top() - vec2(0., 1.),
            Align2::LEFT_BOTTOM,
            "Щелчок — цвет     Колесо — размер     ПКМ — удалить",
            FontId::proportional(13.),
            label_fg,
        );
    }
    if changed {
        app.data.save();
    }
    if let Some(id) = launch {
        app.open_app(id);
    }
    if let Some(id) = file {
        crate::files::open(app, &id, AppId::Files);
    }
}
