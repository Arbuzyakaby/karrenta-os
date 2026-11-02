// Инструменты агента 4.0: окна и рабочий стол, все настройки, расписание и чтение экрана.
// Возвращают {label, result} или null, если инструмент не отсюда. Окна и оболочку даёт api.desk (main.js).
import { apps } from '../ui/icons.js';
import { normalizeAppearance, stylePresets } from '../ui/customization.js';
import { SETTING, checkSetting, describeSettings, sectionKeys, DEFAULTS } from '../core/settings-schema.js';
import { scheduleAdd, scheduleList, scheduleCancel } from './schedule.js';

const text = (value, max) => String(value ?? '').slice(0, max);
const SECTION_NAMES = { appearance: 'Оформление', material: 'Материал', desktop: 'Рабочий стол', shell: 'Трей и капля', dock: 'Dock', windows: 'Окна', motion: 'Движение и звук', accessibility: 'Удобство', system: 'Система' };

function windowOf(api, id) {
  const list = api.windowsInfo?.() || [];
  const found = list.find(w => w.window === id) || list.find(w => w.app === id);
  if (!found) throw new Error(`Окно «${id}» не открыто. Список окон — window_list`);
  return found;
}
function saveSettings(api, before) {
  api.state.settings = normalizeAppearance(api.state.settings);
  if (api.persist() === false) { api.state.settings = before; throw new Error('Не удалось сохранить настройки'); }
  api.applySettings(); api.refresh('settings');
}

export async function runDesktopTool(api, name, args = {}) {
  const desk = api.desk;
  const needsDesk = (name.startsWith('window_') && name !== 'window_list') || name === 'show_desktop' || name === 'shell_open';
  if (needsDesk && !desk) throw new Error('Окна недоступны');

  if (name === 'window_focus') { const w = windowOf(api, args.window); desk.focus(w.window); return { label: w.title, result: { window: w.window, focused: true } }; }
  if (name === 'window_minimize') { const w = windowOf(api, args.window); desk.minimize(w.window); return { label: w.title, result: { window: w.window, minimized: true } }; }
  if (name === 'window_maximize') { const w = windowOf(api, args.window); if (!w.maximized) desk.snap(w.window, 'maximize'); return { label: w.title, result: { window: w.window, maximized: true } }; }
  if (name === 'window_restore') { const w = windowOf(api, args.window); desk.snap(w.window, 'restore'); return { label: w.title, result: { window: w.window, restored: true, bounds: desk.bounds(w.window) } }; }
  if (name === 'window_snap') {
    const w = windowOf(api, args.window);
    if (!['left', 'right', 'tl', 'tr', 'bl', 'br', 'maximize', 'restore'].includes(args.side)) throw new Error('side: left, right, tl, tr, bl, br, maximize или restore');
    desk.snap(w.window, args.side);
    return { label: `${w.title} → ${args.side}`, result: { window: w.window, side: args.side, bounds: desk.bounds(w.window) } };
  }
  if (name === 'window_bounds') {
    const w = windowOf(api, args.window), patch = {};
    for (const key of ['left', 'top', 'width', 'height']) if (Number.isFinite(Number(args[key]))) patch[key] = Number(args[key]);
    if (!Object.keys(patch).length) throw new Error('Укажите left, top, width или height');
    const bounds = desk.setBounds(w.window, patch);
    return { label: `${w.title} ${Math.round(bounds.width)}×${Math.round(bounds.height)}`, result: { window: w.window, bounds, area: desk.area() } };
  }
  if (name === 'window_arrange') {
    if (!['tile', 'columns', 'cascade'].includes(args.mode)) throw new Error('mode: tile, columns или cascade');
    const ids = desk.arrange(args.mode);
    return { label: { tile: 'плиткой', columns: 'колонками', cascade: 'каскадом' }[args.mode] + ` · ${ids.length}`, result: { arranged: ids } };
  }
  if (name === 'window_minimize_others') { const w = windowOf(api, args.window); const ids = desk.minimizeOthers(w.window); return { label: `кроме ${w.title}`, result: { kept: w.window, minimized: ids } }; }
  if (name === 'window_close') {
    const w = windowOf(api, args.window);
    if (w.app === 'agent') throw new Error('Агент не закрывает своё окно');
    desk.close(w.window);
    return { label: w.title, result: { window: w.window, closed: true } };
  }
  if (name === 'show_desktop') { const ids = desk.showDesktop(); return { label: ids.length ? `${ids.length} окон` : 'нет окон', result: { toggled: ids } }; }
  if (name === 'shell_open') {
    if (!['launcher', 'controls', 'notifications', 'overview', 'lock'].includes(args.part)) throw new Error('Неизвестная часть оболочки');
    desk.shell(args.part);
    return { label: args.part, result: { opened: args.part } };
  }
  if (name === 'screen_read') {
    const list = api.windowsInfo?.() || [];
    const w = args.window ? windowOf(api, args.window) : list.find(x => x.focused && x.app !== 'agent') || list.filter(x => !x.minimized && x.app !== 'agent').at(-1);
    if (!w) throw new Error('Нет открытых окон');
    const content = desk?.screen(w.window) || '';
    return { label: w.title, result: { window: w.window, app: w.app, minimized: w.minimized, text: content.slice(0, 6000), truncated: content.length > 6000 } };
  }

  if (name === 'widget_list') { const r = api.widgetApi.list(); return { label: `${r.items.length} на столе`, result: r }; }
  if (name === 'widget_add') { const it = api.widgetApi.add(text(args.type, 20), args.size); return { label: it.type, result: it }; }
  if (name === 'widget_update') { const it = api.widgetApi.update(text(args.id, 60), args); return { label: `${it.type} ${it.size}`, result: it }; }
  if (name === 'widget_remove') { const r = api.widgetApi.remove(text(args.id, 60)); return { label: 'убран', result: r }; }
  if (name === 'dock_pin') {
    const app = text(args.app, 20);
    if (!apps[app] || app === 'trash') throw new Error('Нет такого приложения');
    const s = api.state.settings, list = s.pinnedApps.filter(id => id !== app);
    s.pinnedApps = args.pinned ? [...list, app] : list;
    saveSettings(api, { ...s });
    return { label: `${apps[app].title} ${args.pinned ? 'в Dock' : 'убран из Dock'}`, result: { app, pinned: Boolean(args.pinned) } };
  }
  if (name === 'desktop_shortcut') {
    const app = text(args.app, 20);
    if (!apps[app] || app === 'trash') throw new Error('Нет такого приложения');
    const s = api.state.settings, list = s.desktopApps.filter(id => id !== app);
    s.desktopApps = args.visible ? [...list, app] : list;
    saveSettings(api, { ...s }); api.desktop?.();
    return { label: `${apps[app].title} ${args.visible ? 'на столе' : 'убран со стола'}`, result: { app, visible: Boolean(args.visible) } };
  }

  if (name === 'settings_get') {
    const list = describeSettings(api.state.settings, args.section || '');
    return { label: args.section ? SECTION_NAMES[args.section] || args.section : `${list.length} настроек`, result: list };
  }
  if (name === 'settings_set') {
    // Старый вид {key, value} тоже понятен: модели из прошлых чатов могут так звать.
    const changes = args.changes && typeof args.changes === 'object' ? args.changes : args.key ? { [args.key]: args.value } : null;
    if (!changes || !Object.keys(changes).length) throw new Error('Передайте changes — объект {ключ: значение}');
    const before = { ...api.state.settings }, applied = {}, errors = [];
    for (const [key, raw] of Object.entries(changes).slice(0, 30)) {
      const item = SETTING[key];
      if (!item?.agent) { errors.push(`${key}: агент эту настройку не меняет`); continue; }
      const checked = checkSetting(key, key === 'theme' && raw === 'system' ? 'auto' : raw, apps);
      if (!checked.ok) { errors.push(checked.error); continue; }
      api.state.settings[key] = checked.value; applied[key] = checked.value;
      if (key === 'wallpaper') delete api.state.settings.customWallpaper;
    }
    if (!Object.keys(applied).length) throw new Error(errors.join('; '));
    saveSettings(api, before);
    return { label: Object.entries(applied).map(([k, v]) => `${k} → ${v}`).join(', ').slice(0, 90), result: { applied, errors } };
  }
  if (name === 'settings_reset') {
    const keys = sectionKeys(args.section);
    if (!keys.length) throw new Error('Неизвестный раздел');
    const before = { ...api.state.settings };
    for (const key of keys) api.state.settings[key] = Array.isArray(DEFAULTS[key]) ? [...DEFAULTS[key]] : DEFAULTS[key];
    saveSettings(api, before);
    return { label: SECTION_NAMES[args.section], result: { section: args.section, reset: keys } };
  }
  if (name === 'style_preset_apply') {
    const preset = stylePresets.find(p => p.id === args.id);
    if (!preset) throw new Error('Нет такого настроения');
    const before = { ...api.state.settings };
    Object.assign(api.state.settings, { wallpaper: preset.wallpaper, accent: preset.accent, waterTint: preset.waterTint, theme: preset.dark ? 'dark' : 'light', dark: preset.dark });
    delete api.state.settings.customWallpaper;
    saveSettings(api, before);
    return { label: preset.name, result: { preset: preset.id } };
  }

  if (name === 'schedule_add') { const item = scheduleAdd(api, args); return { label: `${new Date(item.at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${item.text.slice(0, 50)}`, result: item }; }
  if (name === 'schedule_list') { const list = scheduleList(api); return { label: `${list.length} запланировано`, result: list }; }
  if (name === 'schedule_cancel') { const item = scheduleCancel(api, text(args.id, 40)); return { label: item.text.slice(0, 60), result: { id: item.id, cancelled: true } }; }
  return null;
}
