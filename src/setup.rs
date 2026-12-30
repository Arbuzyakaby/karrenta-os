//! First launch and the optional package picker in Settings share one view.
use crate::{
    desktop::{AppId, KarrentaApp},
    packages::optional,
    theme::icon,
};
use eframe::egui::*;

const INK: Color32 = Color32::from_rgb(22, 22, 22);
const PAPER: Color32 = Color32::from_rgb(255, 251, 235);
const RED: Color32 = Color32::from_rgb(239, 68, 68);
fn mb(bytes: u64) -> String {
    format!("{:.1} МБ", bytes as f64 / 1e6).replace('.', ",")
}
fn button(ui: &mut Ui, r: Rect, name: &str, text: &str, primary: bool) -> bool {
    let response = ui
        .interact(r, Id::new(name), Sense::click())
        .on_hover_cursor(CursorIcon::PointingHand);
    let p = ui.painter();
    let fill = if response.hovered() || response.has_focus() {
        RED
    } else if primary {
        INK
    } else {
        PAPER
    };
    p.rect_filled(r, 0., fill);
    p.rect_stroke(r, 0., Stroke::new(1.5_f32, INK), StrokeKind::Inside);
    p.text(
        r.center(),
        Align2::CENTER_CENTER,
        text,
        FontId::proportional(16.),
        if fill == INK { PAPER } else { INK },
    );
    response.clicked()
}
impl KarrentaApp {
    pub fn setup(&mut self, ctx: &Context) {
        CentralPanel::default().frame(Frame::NONE).show(ctx, |ui| {
            let screen = ui.max_rect();
            ui.add_enabled_ui(false, |ui| crate::street::street(self, ui, screen));
            let p = ui.painter().clone();
            p.rect_filled(screen, 0., Color32::from_black_alpha(80));
            let sheet = Rect::from_center_size(screen.center(), vec2(744., 508.));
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
            p.rect_filled(sheet.translate(vec2(7., 7.)), 0., INK);
            p.rect_filled(sheet, 0., PAPER);
            p.rect_stroke(sheet, 0., Stroke::new(2_f32, INK), StrokeKind::Inside);
            p.rect_filled(block(26., 23., 13., 13.), 0., RED);
            p.text(
                at(48., 29.),
                Align2::LEFT_CENTER,
                "KarrentaOS  8.0   /   Weißlaternenstraße",
                FontId::monospace(13.),
                INK,
            );
            let busy = self.store.busy();
            let available: Vec<_> = optional().filter(|id| !self.store.has(*id)).collect();
            let count = self.store.selection.len();
            let title = if busy {
                "Устанавливаем приложения"
            } else if available.is_empty() {
                "Все приложения установлены"
            } else {
                "Выберите приложения"
            };
            label(24., 66., 34., title, INK);
            if let Some(texture) = &self.textures.frog {
                p.image(
                    texture.id(),
                    block(618., 10., 100., 100.),
                    Rect::from_min_max(Pos2::ZERO, pos2(1., 1.)),
                    Color32::WHITE,
                );
            }
            let hint = if busy {
                "Можно вернуться на рабочий стол. Загрузка продолжится в фоне."
            } else if self.store.first {
                "Остальные можно установить позже в Настройках."
            } else {
                "Установленные приложения доступны в Пуске и на панели."
            };
            label(26., 102., 16., hint, INK);
            let cells = optional().chain(std::iter::once(AppId::Settings));
            for (i, id) in cells.enumerate() {
                let r = block(
                    26. + 233. * (i % 3) as f32,
                    132. + 68. * (i / 3) as f32,
                    226.,
                    61.,
                );
                let installed = self.store.has(id);
                let enabled = !busy && !installed && self.store.problem.is_none();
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
                        Color32::WHITE
                    } else {
                        PAPER
                    },
                );
                p.rect_stroke(
                    r,
                    0.,
                    Stroke::new(
                        if hover { 2_f32 } else { 1_f32 },
                        if hover {
                            RED
                        } else if installed {
                            Color32::TRANSPARENT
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
                    Rect::from_center_size(center + vec2(27., 0.), Vec2::splat(27.)),
                    id.key(),
                    fg,
                    RED,
                );
                p.text(
                    center + vec2(52., -10.),
                    Align2::LEFT_CENTER,
                    self.app_title(id),
                    FontId::proportional(16.),
                    fg,
                );
                let failed = self.store.failures.contains_key(&id);
                let detail = if id == AppId::Settings {
                    "Всегда доступны".into()
                } else if installed {
                    "Установлено".into()
                } else if awaiting {
                    "Загрузка…".into()
                } else if failed {
                    "Повторить загрузку".into()
                } else if self.store.size(id) > 0 {
                    mb(self.store.size(id))
                } else {
                    "Не установлено".into()
                };
                p.text(
                    center + vec2(52., 11.),
                    Align2::LEFT_CENTER,
                    detail,
                    FontId::proportional(13.),
                    if filled {
                        PAPER
                    } else if failed {
                        Color32::from_rgb(155, 30, 30)
                    } else {
                        Color32::from_gray(83)
                    },
                );
                let check = r.right_center() - vec2(22., 0.);
                if selected || installed {
                    if selected {
                        p.rect_filled(Rect::from_center_size(check, Vec2::splat(19.)), 0., RED);
                    }
                    p.line(
                        vec![
                            check + vec2(-5., 0.),
                            check + vec2(-1., 4.),
                            check + vec2(6., -4.),
                        ],
                        Stroke::new(2_f32, INK),
                    );
                } else if enabled {
                    p.rect_stroke(
                        Rect::from_center_size(check, Vec2::splat(17.)),
                        0.,
                        Stroke::new(1.5_f32, INK),
                        StrokeKind::Inside,
                    );
                }
            }
            if let Some(e) = &self.store.problem {
                let resp = ui.interact(
                    block(26., 424., 470., 64.),
                    Id::new("problem"),
                    Sense::hover(),
                );
                resp.on_hover_text(e);
                label(
                    26.,
                    454.,
                    15.,
                    "Не удалось сохранить список приложений",
                    INK,
                );
            } else if busy {
                let done = self.store.total - self.store.remaining();
                label(
                    26.,
                    442.,
                    16.,
                    &format!("Обработано   {done} / {}", self.store.total),
                    INK,
                );
                p.rect_filled(block(26., 465., 433., 4.), 0., Color32::from_gray(197));
                p.rect_filled(
                    block(26., 465., 433. * done as f32 / self.store.total as f32, 4.),
                    0.,
                    RED,
                );
            } else if !available.is_empty() {
                let all = count == available.len();
                if button(
                    ui,
                    block(26., 436., 151., 46.),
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
                label(196., 459., 15., &status, INK);
            }
            let install = !self.store.selection.is_empty() && !busy && self.store.problem.is_none();
            if install
                && button(
                    ui,
                    block(390., 436., 125., 46.),
                    "cancel",
                    "Пропустить",
                    false,
                )
            {
                self.store.skip();
            }
            let action = if install {
                "Установить"
            } else if busy {
                "Свернуть"
            } else if self.store.first {
                "Пропустить"
            } else {
                "Готово"
            };
            if button(ui, block(526., 436., 192., 46.), "go", action, true) {
                if install {
                    self.store.install_selected();
                    self.store.manual = true;
                } else {
                    self.store.skip();
                }
            }
        });
    }
}
