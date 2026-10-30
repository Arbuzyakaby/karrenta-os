// Окна-экземпляры (3.7): у Блокнота и Файлов может быть несколько окон.
// Первое окно приложения называется как само приложение («notes»), следующие — «notes~2», «notes~3».
// Поэтому код, которому хватает одного окна, работает с ним как раньше.
export const MULTI = new Set(['notes', 'files']);
export const MAX_WINDOWS = 6;
export const appOf = winId => String(winId || '').split('~')[0];
export const isMulti = winId => MULTI.has(appOf(winId));
export const windowsOf = (app, keys) => [...keys].filter(k => appOf(k) === app);
// Свободное имя для нового окна или null, если окон уже слишком много.
export function nextWindowId(app, keys) {
  const taken = new Set(windowsOf(app, keys));
  if (!taken.size) return app;
  if (!MULTI.has(app) || taken.size >= MAX_WINDOWS) return null;
  if (!taken.has(app)) return app;
  for (let n = 2; ; n++) if (!taken.has(`${app}~${n}`)) return `${app}~${n}`;
}
// Номер окна для подписи: «Блокнот 2».
export const windowNumber = winId => Number(String(winId).split('~')[1]) || 1;
