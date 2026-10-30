import { release } from './release.js';
import { migrateKNFS } from './knfs.js';
import { assetPath } from './assets.js';
export function migrateState(state) {
  const previous=Number(state.schemaVersion)||1;
  if(previous<2){state.tasks ||= [];state.windowLayout ||= {};state.notifications ||= [];}
  // 3.7: один рабочий стол вместо трёх, у окон Блокнота и Файлов может быть несколько экземпляров.
  if(previous<4){delete state.workspace;delete state.windowSpaces;if(state.settings?.barCenter==='workspaces')state.settings.barCenter='clock';state.windowInstances ||= {};}
  migrateKNFS(state);
  for(const file of state.files||[])if(file?.src)file.src=assetPath(file.src);
  for(const settings of [state.settings,...(state.styleProfiles||[]).map(profile=>profile?.settings)])if(settings?.customWallpaper)settings.customWallpaper=assetPath(settings.customWallpaper);
  state.schemaVersion=Math.max(previous,release.dataSchema);
  state.appVersion=release.version;
  return state;
}
