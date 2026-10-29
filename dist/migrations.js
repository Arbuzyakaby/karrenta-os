import {release} from './release.js';
import {migrateKNFS} from './knfs.js';
export function migrateState(state) {
  const previous=Number(state.schemaVersion)||1;
  if(previous<2){state.tasks ||= [];state.windowLayout ||= {};state.windowSpaces ||= {};state.notifications ||= [];}
  migrateKNFS(state);
  state.schemaVersion=Math.max(previous,release.dataSchema);
  state.appVersion=release.version;
  return state;
}
