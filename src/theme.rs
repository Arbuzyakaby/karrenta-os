//! KarrentaOS 7.9 «Rust my Soul» — Mosaic 7.9 Native Theme, Karrenta TTF Fonts & SVG Rasterizer (resvg).

use eframe::egui::{self, Color32, ColorImage, CornerRadius, FontData, FontDefinitions, FontFamily, Stroke, TextureHandle, TextureOptions, Visuals};
use std::sync::Arc;

pub const ACCENTS: &[(&str, Color32)] = &[
    ("Сигнальный красный", Color32::from_rgb(0xEF, 0x44, 0x44)),
    ("Ржавый Rust", Color32::from_rgb(0xEA, 0x58, 0x0C)),
    ("Zune Маджента", Color32::from_rgb(0xE1, 0x1D, 0x74)),
    ("Изумруд Лягушки", Color32::from_rgb(0x16, 0xA3, 0x4A)),
    ("Кобальт", Color32::from_rgb(0x25, 0x63, 0xEB)),
    ("Монохром", Color32::from_rgb(0xFA, 0xFA, 0xFA)),
];

pub const WALLPAPERS: &[(&str, &str)] = &[
    ("rust", "Rust my Soul 7.9"),
    ("frog", "Лягушка-мастер"),
    ("obsidian", "Zune Обсидиан"),
    ("grid", "Швейцарская сетка"),
    ("editorial", "Бумажный лист"),
];

pub const FROG_SVG: &[u8] = include_bytes!("../assets/frog.svg");
pub const BANNER_SVG: &[u8] = include_bytes!("../assets/banner-7.9.svg");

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
    fonts.font_data.insert("karrenta_sans_lat".into(), Arc::new(FontData::from_static(FONT_SANS_LATIN)));
    fonts.font_data.insert("karrenta_sans_cyr".into(), Arc::new(FontData::from_static(FONT_SANS_CYR)));
    fonts.font_data.insert("karrenta_mono_lat".into(), Arc::new(FontData::from_static(FONT_MONO_LATIN)));
    fonts.font_data.insert("karrenta_mono_cyr".into(), Arc::new(FontData::from_static(FONT_MONO_CYR)));

    if let Some(prop) = fonts.families.get_mut(&FontFamily::Proportional) {
        prop.insert(0, "karrenta_sans_cyr".into());
        prop.insert(0, "karrenta_sans_lat".into());
    }
    if let Some(mono) = fonts.families.get_mut(&FontFamily::Monospace) {
        mono.insert(0, "karrenta_mono_cyr".into());
        mono.insert(0, "karrenta_mono_lat".into());
    }
    ctx.set_fonts(fonts);
}

pub fn apply_mosaic_theme(ctx: &egui::Context, dark: bool, accent_idx: usize) {
    let accent = ACCENTS[accent_idx % ACCENTS.len()].1;
    let mut visuals = if dark { Visuals::dark() } else { Visuals::light() };

    let bg = if dark { Color32::from_rgb(0x0A, 0x0A, 0x0A) } else { Color32::from_rgb(0xFA, 0xFA, 0xFA) };
    let surface = if dark { Color32::from_rgb(0x14, 0x14, 0x14) } else { Color32::from_rgb(0xF5, 0xF5, 0xF5) };
    let raised = if dark { Color32::from_rgb(0x1F, 0x1F, 0x1F) } else { Color32::from_rgb(0xE5, 0xE5, 0xE5) };
    let line = if dark { Color32::from_rgb(0x2E, 0x2E, 0x2E) } else { Color32::from_rgb(0xD4, 0xD4, 0xD4) };
    let ink = if dark { Color32::from_rgb(0xFA, 0xFA, 0xFA) } else { Color32::from_rgb(0x0A, 0x0A, 0x0A) };

    visuals.window_fill = bg;
    visuals.panel_fill = surface;
    visuals.extreme_bg_color = bg;
    visuals.faint_bg_color = surface;
    visuals.window_stroke = Stroke::new(2.0, if dark { Color32::from_rgb(0x3A, 0x3A, 0x3A) } else { ink });
    visuals.window_corner_radius = CornerRadius::ZERO;
    visuals.menu_corner_radius = CornerRadius::ZERO;
    visuals.window_shadow = egui::Shadow::NONE;
    visuals.popup_shadow = egui::Shadow::NONE;
    visuals.selection.bg_fill = accent;
    visuals.selection.stroke = Stroke::new(1.5, Color32::from_rgb(0x0A, 0x0A, 0x0A));

    let zero = CornerRadius::ZERO;
    visuals.widgets.noninteractive.corner_radius = zero;
    visuals.widgets.noninteractive.bg_fill = surface;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, line);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0, ink);

    visuals.widgets.inactive.corner_radius = zero;
    visuals.widgets.inactive.bg_fill = surface;
    visuals.widgets.inactive.weak_bg_fill = surface;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.5, line);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0, ink);

    visuals.widgets.hovered.corner_radius = zero;
    visuals.widgets.hovered.bg_fill = raised;
    visuals.widgets.hovered.weak_bg_fill = raised;
    visuals.widgets.hovered.bg_stroke = Stroke::new(2.0, accent);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.5, ink);

    visuals.widgets.active.corner_radius = zero;
    visuals.widgets.active.bg_fill = accent;
    visuals.widgets.active.weak_bg_fill = accent;
    visuals.widgets.active.bg_stroke = Stroke::new(2.0, ink);
    visuals.widgets.active.fg_stroke = Stroke::new(1.5, Color32::from_rgb(0x0A, 0x0A, 0x0A));

    ctx.set_visuals(visuals);
}

pub fn rasterize_svg(svg_bytes: &[u8], width: u32, height: u32) -> Option<ColorImage> {
    let mut opt = resvg::usvg::Options::default();
    opt.fontdb_mut().load_system_fonts();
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
    Some(ColorImage::from_rgba_unmultiplied(
        [width as usize, height as usize],
        pixmap.data(),
    ))
}

pub fn load_embedded_textures(ctx: &egui::Context) -> EmbeddedTextures {
    let frog = rasterize_svg(FROG_SVG, 384, 384)
        .map(|img| ctx.load_texture("frog_master", img, TextureOptions::LINEAR));
    let banner = rasterize_svg(BANNER_SVG, 960, 504)
        .map(|img| ctx.load_texture("banner_79", img, TextureOptions::LINEAR));
    EmbeddedTextures { frog, banner }
}
