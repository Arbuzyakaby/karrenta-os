// До версии 3.6 обои лежали в корне сайта: сохранённые данные и резервные копии ещё ссылаются на старый путь.
export const WALLPAPER = './assets/wallpaper.png';
export const assetPath = src => src === './wallpaper.png' ? WALLPAPER : src;
