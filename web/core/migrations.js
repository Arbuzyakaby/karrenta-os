import { release } from './release.js';
import { migrateKNFS } from './knfs.js';
import { assetPath } from './assets.js';
import { upgradeLegacySettings } from './settings-schema.js';
// Настройки обновляются в том же объекте: на него могут ссылаться открытые окна и резервные копии.
function upgradeInPlace(settings){const next=upgradeLegacySettings(settings);for(const key of Object.keys(settings))if(!(key in next))delete settings[key];Object.assign(settings,next);}
export function migrateState(state) {
  const previous=Number(state.schemaVersion)||1;
  if(previous<2){state.tasks ||= [];state.windowLayout ||= {};state.notifications ||= [];}
  // 3.7: один рабочий стол вместо трёх, у окон Блокнота и Файлов может быть несколько экземпляров.
  if(previous<4){delete state.workspace;delete state.windowSpaces;if(state.settings?.barCenter==='workspaces')state.settings.barCenter='clock';state.windowInstances ||= {};}
  // 4.0: верхняя панель уехала в трей и уголок, обои — новыми.
  if(previous<5){for(const settings of [state.settings,...(state.styleProfiles||[]).map(profile=>profile?.settings)])if(settings)upgradeInPlace(settings);state.agentSchedule ||= [];}
  // У старых рабочих столов и сохранённых стилей до 6.0 была одна оболочка.
  for (const settings of [state.settings, ...(state.styleProfiles || []).map(p => p?.settings)]) {
    if (settings) settings.design ??= 'astrasky';
  }
  migrateKNFS(state);
  let desktop = state.files.find(f=>f.id===state.desktopFolder && f.type==='folder' && f.parent==='home' && !f.deleted)
    || state.files.find(f=>f.type==='folder' && f.parent==='home' && f.name==='Рабочий стол' && !f.deleted);
  if (!desktop) {
    const used = new Set(state.files.filter(f=>f.parent==='home' && !f.deleted).map(f=>f.name));
    let name = 'Рабочий стол', n = 1;
    while (used.has(name)) name = 'Рабочий стол (' + n++ + ')';
    desktop = {id:state.files.some(f=>f.id==='desktop')?crypto.randomUUID():'desktop',parent:'home',name,type:'folder'};
    state.files.push(desktop);
  }
  state.desktopFolder = desktop.id;
  for(const file of state.files||[])if(file?.src){const moved=file.src!==assetPath(file.src);file.src=assetPath(file.src);if(moved&&file.name==='Тихая форма.png')file.name='Тихая форма.webp';}
  for(const settings of [state.settings,...(state.styleProfiles||[]).map(profile=>profile?.settings)])if(settings?.customWallpaper)settings.customWallpaper=assetPath(settings.customWallpaper);
  state.schemaVersion=Math.max(previous,release.dataSchema);
  state.appVersion=release.version;
  return state;
}
