//! Controls scoped to app contents. Window chrome and the desktop use the shell style.
use crate::{canvas::pigment, desktop::AppId, theme::icon};
use eframe::egui::*;

pub fn display(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name("Karrenta Display".into()))
}

pub fn style(ui: &mut Ui, id: AppId) {
    let tint = pigment(id);
    let dark = ui.visuals().dark_mode;
    let style = ui.style_mut();
    style.text_styles.insert(TextStyle::Heading, display(23.));
    let v = &mut style.visuals;
    let ink = v.text_color();
    let base = if dark {
        Color32::from_rgb(28, 26, 34)
    } else {
        Color32::from_rgb(245, 242, 231)
    };
    v.panel_fill = base;
    v.extreme_bg_color = base;
    v.faint_bg_color = base;
    let line = base.lerp_to_gamma(ink, 0.12);
    v.widgets.noninteractive.bg_stroke = Stroke::new(1_f32, line);
    v.widgets.inactive.weak_bg_fill = base.lerp_to_gamma(ink, 0.06);
    v.widgets.inactive.bg_fill = base.lerp_to_gamma(ink, 0.1);
    v.widgets.inactive.bg_stroke = Stroke::new(1.2_f32, base.lerp_to_gamma(ink, 0.34));
    v.widgets.hovered.bg_stroke = Stroke::new(1_f32, tint);
    v.widgets.hovered.weak_bg_fill = base.lerp_to_gamma(tint, 0.18);
    v.widgets.hovered.bg_fill = v.widgets.hovered.weak_bg_fill;
    v.widgets.active.bg_fill = base.lerp_to_gamma(tint, 0.3);
    v.widgets.active.weak_bg_fill = v.widgets.active.bg_fill;
    v.widgets.active.fg_stroke = Stroke::new(1.5_f32, ink);
    v.widgets.active.bg_stroke = Stroke::NONE;
    v.selection.bg_fill = base.lerp_to_gamma(tint, if dark { 0.25 } else { 0.36 });
    v.selection.stroke = Stroke::new(1_f32, ink);
}

pub fn tile(ui: &Ui, r: Rect, id: AppId) {
    let fill = pigment(id);
    ui.painter().rect_filled(r, 0., fill);
    ui.painter().rect_stroke(
        r,
        0.,
        Stroke::new(1.5_f32, Color32::from_rgb(0x11, 0x11, 0x11)),
        StrokeKind::Inside,
    );
    let dot = if fill == Color32::from_rgb(0xED, 0x23, 0x58) {
        Color32::WHITE
    } else {
        Color32::from_rgb(0xED, 0x23, 0x58)
    };
    icon(
        ui.painter(),
        r.shrink(r.width() * 0.21),
        id.key(),
        Color32::from_rgb(0x11, 0x11, 0x11),
        dot,
    );
}

pub fn nav(ui: &mut Ui, id: AppId, title: &str, subtitle: &str, active: bool) -> Response {
    let height = if subtitle.is_empty() { 41. } else { 58. };
    let (r, resp) = ui.allocate_exact_size(vec2(ui.available_width(), height), Sense::click());
    let p = ui.painter();
    if active || resp.hovered() || resp.has_focus() {
        p.rect_filled(
            r,
            0.,
            if active {
                ui.visuals().selection.bg_fill
            } else {
                ui.visuals().widgets.hovered.bg_fill
            },
        );
    }
    if active {
        p.rect_filled(
            Rect::from_min_size(r.min, vec2(4., height)),
            0.,
            pigment(id),
        );
    }
    let center = r.left_center() + vec2(24., 0.);
    tile(ui, Rect::from_center_size(center, Vec2::splat(25.)), id);
    for (label, offset, size, color) in [
        (
            title,
            if subtitle.is_empty() { 0. } else { -10. },
            15.,
            ui.visuals().text_color(),
        ),
        (
            subtitle,
            11.,
            12.,
            ui.visuals()
                .text_color()
                .lerp_to_gamma(ui.visuals().panel_fill, 0.32),
        ),
    ] {
        if label.is_empty() {
            continue;
        }
        let mut job =
            text::LayoutJob::simple_singleline(label.into(), FontId::proportional(size), color);
        job.wrap.max_width = (r.width() - 52.).max(20.);
        job.wrap.max_rows = 1;
        job.wrap.break_anywhere = true;
        let g = p.layout_job(job);
        p.galley(
            r.left_center() + vec2(46., offset - g.size().y / 2.),
            g,
            color,
        );
    }
    resp.on_hover_cursor(CursorIcon::PointingHand)
        .on_hover_text(title)
}

pub fn meter(ui: &mut Ui, progress: f32, label: &str, id: AppId, diameter: f32) {
    let (r, _) = ui.allocate_exact_size(Vec2::splat(diameter), Sense::hover());
    let radius = diameter * 0.43;
    let p = ui.painter();
    let color = pigment(id);
    let width = diameter * 0.065;
    p.circle_stroke(
        r.center(),
        radius,
        Stroke::new(width, ui.visuals().widgets.inactive.bg_fill),
    );
    let n = (progress.clamp(0., 1.) * 120.).round() as usize;
    if n > 0 {
        let points = (0..=n)
            .map(|i| {
                r.center() + Vec2::angled(std::f32::consts::TAU * (i as f32 / 120. - 0.25)) * radius
            })
            .collect();
        p.line(points, Stroke::new(width, color));
    }
    p.text(
        r.center(),
        Align2::CENTER_CENTER,
        label,
        display(diameter * 0.21),
        ui.visuals().text_color(),
    );
}
