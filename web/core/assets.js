// KarrentaOS 7.0 — Путь к базовым обоям и миграция устаревших путей из версий 1.x–6.x.
export const WALLPAPER = './assets/wallpapers/editorial.svg';
export const assetPath = src =>
  src === './wallpaper.png' || src === './assets/wallpaper.png' || src === './assets/wallpaper.webp'
    ? WALLPAPER
    : src;
