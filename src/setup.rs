//! First launch (3 installation modes: Minimal TTY, Graphical, Full) & optional package picker.
use crate::{
    desktop::{AppId, KarrentaApp},
    packages::optional,
    soul::{CODENAME, VERSION},
    theme::icon,
};
use eframe::egui::*;

const INK: Color32 = Color32::from_rgb(0x11, 0x11, 0x11);
const PAPER: Color32 = Color32::from_rgb(0xFF, 0xFD, 0xF5);
const YELLOW: Color32 = Color32::from_rgb(0xDA, 0xFA, 0x69);
const CORAL: Color32 = Color32::from_rgb(0xED, 0x23, 0x58);
const BLUE: Color32 = Color32::from_rgb(0x9E, 0x8C, 0xFF);

fn mb(bytes: u64) -> String {
    format!("{:.1} МБ", bytes as f64 / 1e6).replace('.', ",")
}

fn button(ui: &mut Ui, r: Rect, name: &str, text: &str, primary: bool) -> bool {
    let response = ui
        .interact(r, Id::new(name), Sense::click())
        .on_hover_cursor(CursorIcon::PointingHand);
    let p = ui.painter();
    let fill = if response.hovered() || response.has_focus() {
        CORAL
    } else if primary {
        YELLOW
    } else {
        PAPER
    };
    p.rect_filled(r.translate(vec2(3., 3.)), 0., INK);
    p.rect_filled(r, 0., fill);
    p.rect_stroke(r, 0., Stroke::new(2.5_f32, INK), StrokeKind::Inside);
    p.text(
        r.center(),
        Align2::CENTER_CENTER,
        text,
        FontId::proportional(15.5),
        crate::theme::on_accent(fill),
    );
    response.clicked()
}

impl KarrentaApp {
    pub fn setup(&mut self, ctx: &Context) {
        CentralPanel::default().frame(Frame::NONE).show(ctx, |ui| {
            let screen = ui.max_rect();
            ui.add_enabled_ui(false, |ui| self.draw_wallpaper(ui, screen));
            let p = ui.painter().clone();
            p.rect_filled(screen, 0., Color32::from_black_alpha(110));
            let sheet = Rect::from_center_size(screen.center(), vec2(776., 544.));
            let at = |x, y| sheet.min + vec2(x, y);
            let block = |x, y, w, h| Rect::from_min_size(at(x, y), vec2(w, h));
            let label = |x, y, size, text: &str, color| {
                p.text(
                    at(x, y),
                    Align2::LEFT_CENTER,
                    text,
                    FontId::proportional(size),
                    color,
                );
            };
            // Neubrutalism hard offset shadow + thick 3px black border
            p.rect_filled(sheet.translate(vec2(8., 8.)), 0., INK);
            p.rect_filled(sheet, 0., PAPER);
            p.rect_stroke(sheet, 0., Stroke::new(3.0_f32, INK), StrokeKind::Inside);

            p.rect_filled(block(24., 18., 14., 14.), 0., CORAL);
            p.text(
                at(46., 25.),
                Align2::LEFT_CENTER,
                format!("KarrentaOS  {VERSION}   /   {CODENAME}"),
                FontId::monospace(13.),
                INK,
            );
            let busy = self.store.busy();
            let available: Vec<_> = optional().filter(|id| !self.store.has(*id)).collect();
            let count = self.store.selection.len();
            let title = if busy {
                "Устанавливаем приложения"
            } else if available.is_empty() && !self.store.first {
                "Все приложения установлены"
            } else {
                "Вариант установки KarrentaOS"
            };
            label(24., 56., 28., title, INK);
            if let Some(texture) = &self.textures.frog {
                p.image(
                    texture.id(),
                    block(682., 8., 72., 72.),
                    Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                    Color32::WHITE,
                );
            }

            // 3 installation modes bar: Minimal (TTY), Graphical (Custom), Full (All)
            let modes = [
                (
                    0usize,
                    "Минимальная (TTY)",
                    "Только терминал, без окон",
                    BLUE,
                ),
                (
                    1usize,
                    "Графическая · выборочная",
                    "Док и окна · свои приложения",
                    YELLOW,
                ),
                (
                    2usize,
                    "Полная · рабочий стол",
                    "Ярлыки, виджеты и все 14 приложений",
                    CORAL,
                ),
            ];
            for (idx, name, desc, accent_col) in modes {
                let r = block(24. + 246. * idx as f32, 84., 236., 54.);
                let resp = ui
                    .interact(r, Id::new(("setup_mode", idx)), Sense::click())
                    .on_hover_cursor(CursorIcon::PointingHand);
                let active = self.setup_mode == idx;
                if active {
                    p.rect_filled(r.translate(vec2(3., 3.)), 0., INK);
                }
                p.rect_filled(
                    r,
                    0.,
                    if active {
                        accent_col
                    } else if resp.hovered() {
                        Color32::WHITE
                    } else {
                        Color32::from_rgb(0xF3, 0xEF, 0xDF)
                    },
                );
                p.rect_stroke(
                    r,
                    0.,
                    Stroke::new(if active { 2.5_f32 } else { 1.5_f32 }, INK),
                    StrokeKind::Inside,
                );
                let fg = if active {
                    crate::theme::on_accent(accent_col)
                } else {
                    INK
                };
                p.text(
                    r.min + vec2(10., 16.),
                    Align2::LEFT_CENTER,
                    name,
                    FontId::proportional(14.5),
                    fg,
                );
                p.text(
                    r.min + vec2(10., 37.),
                    Align2::LEFT_CENTER,
                    desc,
                    FontId::proportional(10.5),
                    fg,
                );
                if resp.clicked() && !busy {
                    self.setup_mode = idx;
                    if idx != 2 {
                        self.store.selection.clear();
                    } else if idx == 2 {
                        self.store.selection.clear();
                        self.store.selection.extend(available.iter().copied());
                    }
                }
            }

            if self.setup_mode == 0 && !busy {
                // Minimal TTY mode matrix preview
                let card = block(24., 152., 728., 306.);
                p.rect_filled(card, 0., Color32::from_rgb(0x11, 0x11, 0x11));
                p.rect_stroke(card, 0., Stroke::new(2.5_f32, INK), StrokeKind::Inside);
                let rows = [
                    ("Ядро Карренты", "✓ Включено"),
                    ("Терминал krsh 4.0", "✓ Включён (основной экран TTY0)"),
                    ("Файловая система KNFS", "✓ Включена"),
                    (
                        "Пакетный менеджер KPM",
                        "✓ Включён (kpm install / remove / verify)",
                    ),
                    (
                        "Графическая оболочка Мозаика",
                        "— Отключена (включается командой `gui on`)",
                    ),
                    ("Приложения (.kosapp)", "Вручную через `kpm install <имя>`"),
                    ("Лягушка-мастер 2.1", "В терминале (ASCII + команды `frog`)"),
                ];
                for (i, (k, v)) in rows.iter().enumerate() {
                    let y = card.top() + 34. + 38. * i as f32;
                    p.text(
                        pos2(card.left() + 20., y),
                        Align2::LEFT_CENTER,
                        *k,
                        FontId::monospace(14.),
                        Color32::WHITE,
                    );
                    p.text(
                        pos2(card.left() + 330., y),
                        Align2::LEFT_CENTER,
                        *v,
                        FontId::monospace(13.5),
                        if v.starts_with('✓') { YELLOW } else { CORAL },
                    );
                }
            } else {
                // 14 apps in 4 columns x 4 rows
                let cells = optional().chain(std::iter::once(AppId::Settings));
                for (i, id) in cells.enumerate() {
                    let r = block(
                        24. + 184. * (i % 4) as f32,
                        152. + 74. * (i / 4) as f32,
                        176.,
                        66.,
                    );
                    let installed = self.store.has(id);
                    let enabled =
                        self.setup_mode == 1 && !busy && !installed && self.store.problem.is_none();
                    let mut hover = false;
                    if enabled {
                        let mut resp = ui
                            .interact(r, Id::new(("package", id)), Sense::click())
                            .on_hover_cursor(CursorIcon::PointingHand);
                        if let Some(err) = self.store.failures.get(&id) {
                            resp = resp.on_hover_text(err);
                        }
                        hover = resp.hovered() || resp.has_focus();
                        if resp.clicked() && !self.store.selection.remove(&id) {
                            self.store.selection.insert(id);
                        }
                    }
                    let selected = self.store.selection.contains(&id);
                    let awaiting = self.store.pending(id);
                    let filled = selected || awaiting;
                    p.rect_filled(
                        r,
                        0.,
                        if filled {
                            INK
                        } else if installed {
                            Color32::from_rgb(233, 231, 214)
                        } else if hover {
                            YELLOW
                        } else {
                            PAPER
                        },
                    );
                    p.rect_stroke(
                        r,
                        0.,
                        Stroke::new(
                            if hover || filled { 2.5_f32 } else { 1.5_f32 },
                            if installed {
                                Color32::from_gray(170)
                            } else {
                                INK
                            },
                        ),
                        StrokeKind::Inside,
                    );
                    let fg = if filled { PAPER } else { INK };
                    let center = r.left_center();
                    icon(
                        &p,
                        Rect::from_center_size(center + vec2(22., 0.), Vec2::splat(22.)),
                        id.key(),
                        fg,
                        if filled { YELLOW } else { CORAL },
                    );
                    p.text(
                        center + vec2(40., -10.),
                        Align2::LEFT_CENTER,
                        self.app_title(id),
                        FontId::proportional(14.5),
                        fg,
                    );
                    let failed = self.store.failures.contains_key(&id);
                    let detail = if id == AppId::Settings {
                        "Ядро · всегда".into()
                    } else if installed {
                        "Установлено".into()
                    } else if awaiting {
                        "Загрузка…".into()
                    } else if failed {
                        "Повторить".into()
                    } else if self.store.size(id) > 0 {
                        mb(self.store.size(id))
                    } else {
                        "Доступно".into()
                    };
                    p.text(
                        center + vec2(40., 10.),
                        Align2::LEFT_CENTER,
                        detail,
                        FontId::proportional(12.),
                        if filled {
                            YELLOW
                        } else if failed {
                            Color32::from_rgb(180, 20, 20)
                        } else {
                            Color32::from_gray(80)
                        },
                    );
                    let check = r.right_center() - vec2(15., 0.);
                    if selected || installed {
                        if selected {
                            p.rect_filled(
                                Rect::from_center_size(check, Vec2::splat(16.)),
                                0.,
                                YELLOW,
                            );
                        }
                        p.line(
                            vec![
                                check + vec2(-4., 0.),
                                check + vec2(-1., 3.),
                                check + vec2(5., -3.),
                            ],
                            Stroke::new(2_f32, INK),
                        );
                    } else if enabled {
                        p.rect_stroke(
                            Rect::from_center_size(check, Vec2::splat(15.)),
                            0.,
                            Stroke::new(1.5_f32, INK),
                            StrokeKind::Inside,
                        );
                    }
                }
            }

            if self.setup_mode == 2 && !busy {
                self.store.selection.extend(available.iter().copied());
            }
            // Bottom bar
            if let Some(e) = &self.store.problem {
                let resp = ui.interact(
                    block(24., 472., 440., 52.),
                    Id::new("problem"),
                    Sense::hover(),
                );
                resp.on_hover_text(e);
                label(
                    24.,
                    498.,
                    15.,
                    "Не удалось сохранить список приложений",
                    INK,
                );
            } else if busy {
                let done = self.store.total - self.store.remaining();
                label(
                    24.,
                    484.,
                    15.,
                    &format!("Обработано   {done} / {}", self.store.total),
                    INK,
                );
                p.rect_filled(block(24., 506., 440., 6.), 0., Color32::from_gray(197));
                p.rect_filled(
                    block(
                        24.,
                        506.,
                        440. * done as f32 / self.store.total.max(1) as f32,
                        6.,
                    ),
                    0.,
                    CORAL,
                );
            } else if self.setup_mode == 2 {
                label(
                    24.,
                    498.,
                    14.,
                    "Свободная раскладка · все приложения включены",
                    INK,
                );
            } else if self.setup_mode == 1 && !available.is_empty() {
                let all = count == available.len();
                if button(
                    ui,
                    block(24., 476., 156., 44.),
                    "all",
                    if all {
                        "Снять выбор"
                    } else {
                        "Выбрать все"
                    },
                    false,
                ) {
                    self.store.selection.clear();
                    if !all {
                        self.store.selection.extend(available);
                    }
                }
                let total = self
                    .store
                    .selection
                    .iter()
                    .map(|id| self.store.size(*id))
                    .sum();
                let status = if total > 0 {
                    format!("{count}  ·  {}", mb(total))
                } else {
                    format!("Выбрано  ·  {count}")
                };
                label(196., 498., 14.5, &status, INK);
            }

            let install = self.setup_mode != 0
                && !self.store.selection.is_empty()
                && !busy
                && self.store.problem.is_none();
            if install
                && self.setup_mode == 1
                && button(
                    ui,
                    block(404., 476., 130., 44.),
                    "cancel",
                    "Пропустить",
                    false,
                )
            {
                self.store.skip();
            }
            let action = if self.setup_mode == 0 && !busy {
                "Запустить TTY0"
            } else if self.setup_mode == 2 && !busy {
                if install {
                    "Установить всё"
                } else {
                    "Открыть полный стол"
                }
            } else if install {
                "Установить"
            } else if busy {
                "Свернуть"
            } else if self.store.first {
                "Пропустить"
            } else {
                "Готово"
            };
            if button(ui, block(548., 476., 204., 44.), "go", action, true) {
                if self.setup_mode == 0 && !busy {
                    self.data.settings.terminal_only = true;
                    self.data.settings.install_mode = "minimal".into();
                    self.data.save();
                    self.store.skip();
                } else if install || (self.setup_mode == 2 && !busy) {
                    self.data.settings.terminal_only = false;
                    self.data.settings.install_mode = if self.setup_mode == 2 {
                        if self.data.settings.wallpaper == "neubrutal" {
                            self.data.settings.wallpaper = "lipstick".into();
                        }
                        "full".into()
                    } else {
                        "graphical".into()
                    };
                    self.data.save();
                    if install {
                        self.store.install_selected();
                        self.store.manual = true;
                    } else {
                        self.store.skip();
                    }
                } else {
                    self.data.settings.terminal_only = false;
                    if self.setup_mode == 1 {
                        self.data.settings.install_mode = "graphical".into();
                    }
                    self.data.save();
                    self.store.skip();
                }
            }
        });
    }
}
