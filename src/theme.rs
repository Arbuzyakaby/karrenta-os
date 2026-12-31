//! KarrentaOS 8.2 «I Kissed Lstick» — Neubrutalism + Mosaic 8.2 Native Theme, Karrenta TTF Fonts & SVG Rasterizer (resvg).

use eframe::egui::{
    self, Color32, ColorImage, CornerRadius, FontData, FontDefinitions, FontFamily, Stroke,
    TextureHandle, TextureOptions, Visuals,
};
use std::sync::Arc;

pub const ACCENTS: &[(&str, Color32)] = &[
    ("Постерный лайм", Color32::from_rgb(0xDA, 0xFA, 0x69)),
    ("Постерная малина", Color32::from_rgb(0xED, 0x23, 0x58)),
    ("Электрик Синий", Color32::from_rgb(0x21, 0x96, 0xF3)),
    ("Ржавый Rust", Color32::from_rgb(0xEA, 0x58, 0x0C)),
    ("Изумруд Лягушки", Color32::from_rgb(0x16, 0xA3, 0x4A)),
    ("Постерная лаванда", Color32::from_rgb(0x9E, 0x8C, 0xFF)),
    ("Монохром", Color32::from_rgb(0xFA, 0xFA, 0xFA)),
];

pub const WALLPAPERS: &[(&str, &str)] = &[
    ("neubrutal", "Never Say Karrenta"),
    ("lipstick", "I Kissed Lstick"),
    ("street", "Weißlaternenstraße"),
    ("rust", "Rust my Soul 7.9"),
    ("frog", "Лягушка-мастер"),
    ("obsidian", "Zune Обсидиан"),
    ("grid", "Швейцарская сетка"),
    ("editorial", "Бумажный лист"),
];

pub const FROG_SVG: &[u8] = include_bytes!("../assets/frog.svg");
pub const BANNER_SVG: &[u8] = include_bytes!("../assets/banner-8.2.svg");

const FONT_SANS_LATIN: &[u8] = include_bytes!("../assets/fonts/karrenta-sans-latin.ttf");
const FONT_SANS_CYR: &[u8] = include_bytes!("../assets/fonts/karrenta-sans-cyrillic.ttf");
const FONT_MONO_LATIN: &[u8] = include_bytes!("../assets/fonts/karrenta-mono-latin.ttf");
const FONT_MONO_CYR: &[u8] = include_bytes!("../assets/fonts/karrenta-mono-cyrillic.ttf");

pub struct EmbeddedTextures {
    pub frog: Option<TextureHandle>,
    pub banner: Option<TextureHandle>,
}

pub fn install_karrenta_fonts(ctx: &egui::Context) {
    let mut fonts = FontDefinitions::default();
    fonts.font_data.insert(
        "karrenta_sans_lat".into(),
        Arc::new(FontData::from_static(FONT_SANS_LATIN)),
    );
    fonts.font_data.insert(
        "karrenta_sans_cyr".into(),
        Arc::new(FontData::from_static(FONT_SANS_CYR)),
    );
    fonts.font_data.insert(
        "karrenta_mono_lat".into(),
        Arc::new(FontData::from_static(FONT_MONO_LATIN)),
    );
    fonts.font_data.insert(
        "karrenta_mono_cyr".into(),
        Arc::new(FontData::from_static(FONT_MONO_CYR)),
    );

    if let Some(prop) = fonts.families.get_mut(&FontFamily::Proportional) {
        prop.insert(0, "karrenta_sans_cyr".into());
        prop.insert(0, "karrenta_sans_lat".into());
    }
    if let Some(mono) = fonts.families.get_mut(&FontFamily::Monospace) {
        mono.insert(0, "karrenta_mono_cyr".into());
        mono.insert(0, "karrenta_mono_lat".into());
    }
    for (name,bytes) in [
        ("display_lat",include_bytes!("../assets/fonts/karrenta-display-latin.ttf").as_slice()),
        ("display_cyr",include_bytes!("../assets/fonts/karrenta-display-cyrillic.ttf").as_slice())
    ] {
        fonts.font_data.insert(name.into(),Arc::new(FontData::from_static(bytes)));
    }
    let mut display=vec!["display_lat".to_string(),"display_cyr".to_string()];
    display.extend(fonts.families[&FontFamily::Proportional].clone());
    fonts.families.insert(FontFamily::Name("Karrenta Display".into()),display);
    ctx.set_fonts(fonts);
}

pub fn apply_mosaic_theme(ctx: &egui::Context, dark: bool, accent_idx: usize) {
    let accent = ACCENTS[accent_idx % ACCENTS.len()].1;
    let mut visuals = if dark {
        Visuals::dark()
    } else {
        Visuals::light()
    };

    let bg = if dark {
        Color32::from_rgb(0x13, 0x12, 0x17)
    } else {
        Color32::from_rgb(0xFF, 0xFD, 0xF5)
    };
    let surface = if dark {
        Color32::from_rgb(0x1C, 0x1A, 0x22)
    } else {
        Color32::from_rgb(0xF5, 0xF1, 0xE3)
    };
    let raised = if dark {
        Color32::from_rgb(0x28, 0x25, 0x30)
    } else {
        Color32::from_rgb(0xDA, 0xFA, 0x69)
    };
    let line = if dark {
        Color32::from_rgb(0x3D, 0x3A, 0x47)
    } else {
        Color32::from_rgb(0x11, 0x11, 0x11)
    };
    let ink = if dark {
        Color32::from_rgb(0xFA, 0xFA, 0xFA)
    } else {
        Color32::from_rgb(0x11, 0x11, 0x11)
    };

    visuals.window_fill = bg;
    visuals.panel_fill = surface;
    visuals.extreme_bg_color = bg;
    visuals.faint_bg_color = surface;
    visuals.window_stroke = Stroke::new(
        2.5_f32,
        if dark {
            Color32::from_rgb(0xFA, 0xFA, 0xFA)
        } else {
            ink
        },
    );
    visuals.window_corner_radius = CornerRadius::ZERO;
    visuals.menu_corner_radius = CornerRadius::ZERO;
    visuals.window_shadow = egui::Shadow::NONE;
    visuals.popup_shadow = egui::Shadow::NONE;
    visuals.selection.stroke = Stroke::new(2.0_f32, ink);

    let zero = CornerRadius::ZERO;
    visuals.widgets.noninteractive.corner_radius = zero;
    visuals.widgets.noninteractive.bg_fill = surface;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.5_f32, line);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, ink);

    visuals.widgets.inactive.corner_radius = zero;
    visuals.widgets.inactive.bg_fill = surface;
    visuals.widgets.inactive.weak_bg_fill = surface;
    visuals.widgets.inactive.bg_stroke = Stroke::new(2.0_f32, line);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, ink);

    visuals.widgets.hovered.corner_radius = zero;
    visuals.widgets.hovered.bg_fill = raised;
    visuals.widgets.hovered.weak_bg_fill = raised;
    visuals.widgets.hovered.bg_stroke = Stroke::new(2.5_f32, if dark { accent } else { ink });
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.5_f32, ink);

    visuals.widgets.active.corner_radius = zero;
    visuals.widgets.active.bg_fill = accent;
    visuals.widgets.active.weak_bg_fill = accent;
    visuals.widgets.active.bg_stroke = Stroke::new(2.5_f32, ink);
    visuals.widgets.active.fg_stroke = Stroke::new(1.5_f32, on_accent(accent));
    visuals.selection.bg_fill = if dark {
        Color32::from_gray(68)
    } else {
        Color32::from_gray(211)
    };
    visuals.widgets.open = visuals.widgets.hovered;
    visuals.interact_cursor = Some(egui::CursorIcon::PointingHand);
    ctx.set_visuals(visuals);
    ctx.style_mut(|s| {
        s.spacing.item_spacing = egui::vec2(8., 7.);
        s.spacing.interact_size.y = 29.;
        s.spacing.button_padding = egui::vec2(9., 5.);
        s.text_styles
            .insert(egui::TextStyle::Button, egui::FontId::proportional(14.));
        s.text_styles
            .insert(egui::TextStyle::Body, egui::FontId::proportional(15.));
        s.text_styles
            .insert(egui::TextStyle::Small, egui::FontId::proportional(12.));
        s.text_styles
            .insert(egui::TextStyle::Monospace, egui::FontId::monospace(14.));
    });
}

pub fn rasterize_svg(svg_bytes: &[u8], width: u32, height: u32) -> Option<ColorImage> {
    let mut opt = resvg::usvg::Options::default();
    if svg_bytes == BANNER_SVG || svg_bytes.windows(5).any(|s| s == b"<text") {
        opt.fontdb_mut().load_system_fonts();
    }
    let tree = resvg::usvg::Tree::from_data(svg_bytes, &opt).ok()?;
    let mut pixmap = resvg::tiny_skia::Pixmap::new(width, height)?;
    let size = tree.size();
    let sx = width as f32 / size.width();
    let sy = height as f32 / size.height();
    let scale = sx.min(sy);
    let dx = (width as f32 - size.width() * scale) * 0.5;
    let dy = (height as f32 - size.height() * scale) * 0.5;
    let transform = resvg::tiny_skia::Transform::from_translate(dx, dy).pre_scale(scale, scale);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    Some(ColorImage::from_rgba_premultiplied(
        [width as usize, height as usize],
        pixmap.data(),
    ))
}

pub fn load_embedded_textures(ctx: &egui::Context) -> EmbeddedTextures {
    let frog = rasterize_svg(FROG_SVG, 384, 384)
        .map(|img| ctx.load_texture("frog_master", img, TextureOptions::LINEAR));
    let banner = rasterize_svg(BANNER_SVG, 960, 504)
        .map(|img| ctx.load_texture("banner_80", img, TextureOptions::LINEAR));
    EmbeddedTextures { frog, banner }
}
pub fn on_accent(c: Color32) -> Color32 {
    let luma = 0.299 * c.r() as f32 + 0.587 * c.g() as f32 + 0.114 * c.b() as f32;
    if luma >= 145.0 {
        Color32::BLACK
    } else {
        Color32::WHITE
    }
}
use egui::{pos2, Painter, Rect};
pub fn icon(p: &Painter, r: Rect, key: &str, c: Color32, a: Color32) {
    let u = r.width() / 24.;
    let pt = |x: f32, y: f32| pos2(r.left() + x * u, r.top() + y * u);
    let st = Stroke::new(1.95 * u, c);
    let line = |pts: &[(i32, i32)]| {
        p.add(egui::Shape::line(
            pts.iter().map(|&(x, y)| pt(x as f32, y as f32)).collect(),
            st,
        ));
    };
    let dot = |x: f32, y: f32| {
        p.rect_filled(
            Rect::from_center_size(pt(x, y), egui::Vec2::splat(4. * u)),
            0.,
            a,
        );
    };
    let ring = |x: f32, y: f32, d: f32| {
        p.circle_stroke(pt(x, y), d * u, st);
    };
    match key {
        "files" => {
            line(&[(2, 20), (2, 5), (9, 5), (12, 8), (22, 8), (22, 20), (2, 20)]);
            line(&[(2, 11), (22, 11)]);
            dot(7., 15.5)
        }
        "notes" | "tasks" => {
            line(&[(5, 21), (5, 3), (19, 3), (19, 21), (5, 21)]);
            if key == "notes" {
                for y in [8, 12, 16] {
                    line(&[(8, y), (16, y)])
                }
                dot(19., 4.)
            } else {
                line(&[(8, 12), (11, 15), (16, 9)]);
                dot(12., 3.)
            }
        }
        "calculator" => {
            line(&[(4, 21), (4, 3), (20, 3), (20, 21), (4, 21)]);
            line(&[(7, 8), (17, 8)]);
            for y in [13, 17] {
                line(&[(7, y), (10, y)]);
                line(&[(13, y), (17, y)])
            }
            dot(16., 17.)
        }
        "terminal" => {
            line(&[(2, 20), (2, 4), (22, 4), (22, 20), (2, 20)]);
            line(&[(6, 8), (10, 12), (6, 16)]);
            line(&[(12, 16), (18, 16)]);
            dot(21., 4.)
        }
        "focus" => {
            ring(12., 13., 8.5);
            line(&[(9, 2), (15, 2)]);
            line(&[(12, 7), (12, 13), (16, 15)]);
            dot(12., 13.)
        }
        "games" => {
            line(&[
                (2, 18),
                (3, 7),
                (21, 7),
                (22, 18),
                (17, 18),
                (15, 15),
                (9, 15),
                (7, 18),
                (2, 18),
            ]);
            line(&[(5, 11), (10, 11)]);
            line(&[(7, 9), (7, 14)]);
            dot(17., 11.)
        }
        "gallery" => {
            line(&[(2, 20), (2, 4), (22, 4), (22, 20), (2, 20)]);
            line(&[(2, 18), (9, 11), (14, 16), (17, 13), (22, 18)]);
            dot(16., 9.)
        }
        "trash" => {
            line(&[(5, 6), (6, 21), (18, 21), (19, 6)]);
            line(&[(2, 6), (22, 6)]);
            line(&[(9, 3), (15, 3)]);
            for x in [10, 14] {
                line(&[(x, 10), (x, 17)])
            }
        }
        "telemetry" => {
            line(&[(2, 13), (7, 13), (10, 5), (14, 19), (17, 13), (22, 13)]);
            dot(21., 13.)
        }
        "settings" => {
            for y in [6, 12, 18] {
                line(&[(2, y), (22, y)]);
                dot(if y == 12 { 16. } else { 8. }, y as f32)
            }
        }
        "search" => {
            ring(10., 10., 7.);
            line(&[(15, 15), (22, 22)])
        }
        "tile" => {
            line(&[(3, 20), (3, 4), (21, 4), (21, 20), (3, 20)]);
            line(&[(12, 4), (12, 20)]);
            line(&[(12, 12), (21, 12)])
        }
        "code" => {
            line(&[(8, 7), (3, 12), (8, 17)]);
            line(&[(16, 7), (21, 12), (16, 17)]);
            line(&[(14, 5), (10, 19)]);
            dot(19., 5.)
        }
        "packages" => {
            line(&[(3, 8), (12, 3), (21, 8), (21, 17), (12, 22), (3, 17), (3, 8)]);
            line(&[(3, 8), (12, 13), (21, 8)]);
            line(&[(12, 13), (12, 22)]);
            dot(12., 7.5)
        }
        "agent" => {
            line(&[(12, 2), (15, 9), (22, 12), (15, 15), (12, 22), (9, 15), (2, 12), (9, 9), (12, 2)]);
            dot(12., 12.)
        }
        "theme" => {
            ring(12., 12., 9.);
            for x in 0..8 {
                let h = (64. - (x * x) as f32).sqrt() as i32;
                line(&[(12 + x, 12 - h), (12 + x, 12 + h)])
            }
        }
        _ => {
            let fat = Stroke::new(4. * u, c);
            for (x, y, w, h) in [(5., 3., 5., 21.), (10., 13., 19., 3.), (10., 11., 20., 21.)] {
                p.line_segment([pt(x, y), pt(w, h)], fat);
            }
            dot(21., 5.)
        }
    }
}

pub fn accent_ink(c: Color32, dark: bool) -> Color32 {
    if dark {
        if on_accent(c) == Color32::WHITE {
            c.lerp_to_gamma(Color32::WHITE, 0.25)
        } else {
            c
        }
    } else if c == Color32::from_rgb(0xDA, 0xFA, 0x69) || c == Color32::from_rgb(0xFA, 0xFA, 0xFA) {
        Color32::from_rgb(0x0A, 0x0A, 0x0A)
    } else {
        c.lerp_to_gamma(Color32::BLACK, 0.32)
    }
}
