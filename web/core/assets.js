// До версии 3.6 обои лежали в корне сайта: сохранённые данные и резервные копии ещё ссылаются на старый путь.
export const WALLPAPER = './assets/wallpaper.webp';
// Обои «Тихая форма» лежали в ./wallpaper.png (до 3.6) и в ./assets/wallpaper.png (до 5.1).
export const assetPath = src => src === './wallpaper.png' || src === './assets/wallpaper.png' ? WALLPAPER : src;
