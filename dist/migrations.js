import {release} from './release.js';
export function migrateState(state) {
  const previous=Number(state.schemaVersion)||1;
  if(previous<2){state.tasks ||= [];state.windowLayout ||= {};state.windowSpaces ||= {};state.notifications ||= [];}
  state.schemaVersion=Math.max(previous,release.dataSchema);
  state.appVersion=release.version;
  return state;
}
