//! Cut-paper street in normalized perspective. The eight lights have independent switches.
use crate::desktop::KarrentaApp;
use chrono::{Datelike, Timelike};
use eframe::egui::*;

pub fn street(app: &mut KarrentaApp, ui: &mut Ui, r: Rect) {
    let p = ui.painter().clone();
    let now = chrono::Local::now();
    let live = !app.data.settings.still;
    let t = if live {
        ui.input(|i| i.time) as f32
    } else {
        12.
    };
    if live {
        ui.ctx()
            .request_repaint_after(std::time::Duration::from_millis(42));
    }
    let w = r.width();
    let h = r.height();
    let scale = h.min(w * 0.68);
    let xy = |x: f32, y: f32| pos2(r.left() + x * w, r.top() + y * h);
    let gray = Color32::from_gray;
    let rgb = Color32::from_rgb;
    let black = gray(10);
    let red = rgb(239, 68, 68);
    let paper = rgb(255, 251, 235);
    let sky = match now.hour() {
        6..=9 => rgb(51, 50, 53),
        10..=16 => rgb(48, 53, 61),
        17..=20 => rgb(44, 37, 41),
        _ => rgb(29, 31, 36),
    };
    let rect = |x, y, l, b, c| {
        p.rect_filled(Rect::from_two_pos(xy(x, y), xy(l, b)), 0., c);
    };
    let poly = |points: &[(f32, f32)], c| {
        p.add(Shape::convex_polygon(
            points.iter().map(|&(x, y)| xy(x, y)).collect(),
            c,
            Stroke::NONE,
        ));
    };
    let line = |x, y, l, b, d, c| {
        p.line_segment([xy(x, y), xy(l, b)], Stroke::new(d, c));
    };
    p.rect_filled(r, 0., sky);
    let sun = xy(0.703, 0.417);
    let radius = scale * 0.337;
    p.circle_filled(sun, radius, red);
    // Registration cuts in the red disc.
    for j in 0..6 {
        let dy = radius * (0.37 + j as f32 * 0.067);
        let half = (radius * radius - dy * dy).sqrt();
        p.hline(
            sun.x - half..=sun.x + half,
            sun.y + dy,
            Stroke::new(1. + j as f32 * 1.3, sky),
        );
    }
    for i in 0..37 {
        let x = i as f32 / 36.;
        let y = 0.63 - ((i * 19 + 3) % 13) as f32 * 0.009;
        rect(x, y, x + 0.031, 0.7, rgb(51, 52, 55));
        for j in 0..4 {
            if (i * 3 + j) % 7 == 1 {
                rect(
                    x + 0.009,
                    y + 0.017 * j as f32,
                    x + 0.015,
                    y + 0.017 * j as f32 + 0.006,
                    gray(128),
                )
            }
        }
    }
    // Right façades converge on the vanishing point.
    for (l, top, b) in [
        (0.51, 0.54, 0.56),
        (0.565, 0.47, 0.65),
        (0.66, 0.39, 0.76),
        (0.81, 0.27, 0.898),
        (0.908, 0.08, 1.05),
    ] {
        let rise = (0.65 - top) * 0.28;
        poly(
            &[(l, top), (b, top - rise), (b, 0.79), (l, 0.74)],
            rgb(20, 21, 24),
        );
        rect(b, top - rise, b + 0.054, 0.8, black);
        for j in 0..3 {
            let x = l + (b - l) * (0.12 + j as f32 * 0.3);
            let width = (b - l) * 0.15;
            let y = top - rise * (x - l) / (b - l);
            let rows = ((0.66 - y) * 12.) as i32 + 1;
            for k in 0..rows {
                let dy = (0.68 - y) / rows as f32;
                let y = y + dy * (k as f32 + 0.27);
                let seed = (x * 1000.) as i32 + k * 7;
                let lit = (seed + (t / 18.) as i32) % 11 == 1;
                let c = if lit {
                    rgb(221, 209, 176)
                } else if seed % 9 == 0 {
                    rgb(141, 55, 50)
                } else {
                    rgb(45, 47, 51)
                };
                rect(x, y, x + width, y + dy * 0.47, c);
            }
        }
    }
    poly(
        &[(0., 0.37), (0.265, 0.575), (0.265, 0.68), (0., 0.77)],
        black,
    );
    for i in 0..12 {
        let x = i as f32 * 0.022;
        let y = 0.417 + x * 0.78;
        rect(
            x,
            y,
            x + 0.013,
            y + 0.036,
            if i % 5 == 1 { red } else { gray(60) },
        );
    }
    rect(0., 0.667, 1., 1., gray(15));
    poly(
        &[(0., 0.785), (0.345, 0.664), (0.403, 0.664), (0., 1.)],
        gray(46),
    );
    poly(
        &[
            (0.39, 0.665),
            (0.445, 0.665),
            (1., 0.879),
            (1., 1.),
            (0.485, 1.),
        ],
        gray(51),
    );
    poly(&[(0.445, 0.665), (1., 0.73), (1., 0.868)], gray(26));
    for (x, k, c) in [
        (0.092, 2., gray(111)),
        (0.615, 2., black),
        (0.85, 2., black),
        (1.23, 2., gray(119)),
    ] {
        line(0.37, 0.659, x, 1., k, c)
    }
    poly(&[(0., 0.825), (0.363, 0.665), (0., 0.848)], red);
    for j in 0..5 {
        let y = 0.712 + 0.009 * ((j + 1) * (j + 1)) as f32;
        let x = 0.37 - (y - 0.665) * 1.12;
        let l = 0.37 - (y - 0.665) * 0.46;
        poly(
            &[(x, y), (l, y), (l - 0.01, y + 0.008), (x - 0.02, y + 0.008)],
            gray(96),
        );
    }
    for j in 0..8 {
        let y = 0.686 + 0.0048 * (j * j) as f32;
        line(0.41, y, 1., y + (y - 0.65) * 0.3, 1., gray(31))
    }
    for (j, f) in [0.068, 0.121, 0.19, 0.275, 0.395, 0.546, 0.746, 1.]
        .into_iter()
        .enumerate()
    {
        let x = 0.346 + 0.452 * f;
        let y = 0.64 - 0.432 * f;
        let base = 0.671 + 0.229 * f;
        let pos = xy(x, y);
        let rad = scale * (0.006 + 0.083 * f);
        let lamp = ui
            .interact(
                Rect::from_center_size(pos, Vec2::splat((rad * 2.).max(21.))),
                Id::new(("light", j)),
                Sense::click(),
            )
            .on_hover_cursor(CursorIcon::PointingHand);
        if lamp.clicked() {
            app.data.settings.lamps ^= 1 << j;
            app.data.save();
            if app.data.settings.lamps == 255 {
                app.discover("Погасли все восемь фонарей");
                app.push_toast("Ква! А звёзды оставим.".into())
            }
        }
        let lit = app.data.settings.lamps & (1 << j) == 0 && (!live || t > j as f32 * 0.09);
        let stem = rad * 0.245;
        line(x, y, x, base, stem, black);
        line(x, base - 0.066 * f, x, base, stem * 1.85, black);
        line(x - 0.025 * f, base, x + 0.027 * f, base, 3. + 4. * f, black);
        if lit {
            for k in 0..9 {
                let m = k as f32;
                let yy = base + (0.021 + 0.017 * m) * f;
                let dx = (0.024 + 0.015 * (t * 0.65 + m * 17.).sin()) * f;
                line(
                    x - dx,
                    yy,
                    x + dx,
                    yy,
                    (4. - 0.33 * m) * f,
                    gray((159. - m * 14.) as u8),
                )
            }
        }
        p.circle_filled(pos, rad + stem * 0.55, black);
        p.circle_filled(pos, rad, if lit { paper } else { gray(54) });
        if lamp.hovered() {
            p.circle_stroke(pos, rad + stem * 0.55, Stroke::new(2_f32, paper));
        }
    }
    if matches!(now.month(), 12 | 1 | 2) || app.data.settings.lamps == 255 {
        for i in 1..96 {
            let x = ((i * 313 % 101) as f32 / 101. + t * 0.007) % 1.;
            let y = ((i * 59 % 113) as f32 / 113. + t * (0.013 + 0.002 * (i % 9) as f32)) % 1.;
            if x > 0.34 || y > 0.36 {
                p.circle_filled(
                    xy(x, y),
                    if i % 5 == 0 { 1.7 } else { 0.95 },
                    Color32::from_white_alpha(150),
                );
            }
        }
    }
}
