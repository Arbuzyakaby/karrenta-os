// Масштаб интерфейса как в Windows (3.7): 100–200 % или «Авто» по размеру экрана.
// Масштаб — это CSS zoom на #desktop. Указатель и getBoundingClientRect дают экранные пиксели,
// а окна, меню и Dock расставляются в пикселях раскладки, поэтому координаты проходят через эти функции.
export const SCALES = [100, 125, 150, 175, 200];
// Окна и панели требуют места: масштаб не поднимается выше, чем позволяет экран (как в Windows).
const MIN_LAYOUT = { width: 1000, height: 620 };

export function autoScale({ width = 1280, height = 800 } = {}) {
  if (width < 700) return 100;
  const pick = width <= 1700 ? 100 : width <= 2600 ? 125 : width <= 4000 ? 150 : 175;
  return Math.min(pick, maxScale({ width, height }));
}
export function maxScale({ width = 1280, height = 800 } = {}) {
  if (width < 700) return 100;
  const limit = Math.min(width / MIN_LAYOUT.width, height / MIN_LAYOUT.height) * 100;
  return SCALES.filter(s => s <= limit).at(-1) || 100;
}
// Итоговый процент для настройки: выбранный вручную ограничивается экраном, «Авто» подбирается.
export function resolveScale(setting, screen) {
  if (setting === 'auto' || setting === undefined) return autoScale(screen);
  const value = Number(setting);
  return Math.min(SCALES.includes(value) ? value : 100, maxScale(screen));
}

let scale = 1, rectScale = 1;
export const uiScale = () => scale;
// rectScale отличается от scale только в старой семантике zoom (WebKit), где прямоугольники не масштабируются.
export function setScale(value, measuredRect = value) { scale = value || 1; rectScale = measuredRect || 1; }
export const px = value => value / scale;
export const viewWidth = () => innerWidth / scale;
export const viewHeight = () => innerHeight / scale;
export const point = e => ({ x: e.clientX / scale, y: e.clientY / scale });
export function rect(el) {
  const r = el.getBoundingClientRect(), k = rectScale;
  return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k, x: r.left / k, y: r.top / k };
}
