import { assetPath } from './assets.js';
import { migrateState } from './migrations.js';
import { release } from './release.js';
import { migrateKNFS, validName } from './knfs.js';
export function mergeBackup(state,data,uuid=()=>crypto.randomUUID()) {
  if(!Array.isArray(data?.notes)||!Array.isArray(data?.files)||data.files.length>3000||data.notes.length>3000)throw new Error('Это не резервная копия KarrentaOS');
  const files=data.files.filter(f=>typeof f?.id==='string'&&typeof f.name==='string'&&['folder','text','image','art','link'].includes(f.type));
  const source=new Map(files.map(f=>[f.id,f]));const ids=new Map();const imported=[];
  function mapFile(id,ancestors=new Set()) {
    if(ids.has(id))return ids.get(id);
    if(ancestors.has(id))return 'downloads';
    const f=source.get(id);if(!f)return ['home','docs','pictures','downloads','projects'].includes(id)?id:'downloads';
    const next=new Set(ancestors);next.add(id);
    const parent=source.has(f.parent)?mapFile(f.parent,next):['home','docs','pictures','downloads','projects'].includes(f.parent)?f.parent:'downloads';
    const item={name:f.name.slice(0,180),parent,type:f.type,content:typeof f.content==='string'?f.content:undefined,src:f.type==='image'&&/^(data:image\/(png|jpeg|webp|gif);base64,|\.\/(assets\/)?wallpaper\.(png|webp)$)/.test(f.src||'')?assetPath(f.src):undefined,art:['landscape','abstract'].includes(f.art)?f.art:undefined,target:f.type==='link'&&typeof f.target==='string'?f.target:undefined,deleted:!!f.deleted,favorite:!!f.favorite,readonly:!!f.readonly,colorTag:Number.isInteger(f.colorTag)&&f.colorTag>=0&&f.colorTag<=5?f.colorTag:undefined,tags:Array.isArray(f.tags)?f.tags.filter(t=>typeof t==='string').slice(0,12):undefined,description:typeof f.description==='string'?f.description.slice(0,400):undefined};
    const same=[...state.files,...imported].find(x=>x.name===item.name&&x.parent===parent&&x.type===item.type&&x.content===item.content&&x.src===item.src&&x.art===item.art&&!!x.deleted===item.deleted);
    const mapped=same?.id||uuid();ids.set(id,mapped);if(!same)imported.push({id:mapped,...item});return mapped;
  }
  for(const id of source.keys())mapFile(id);
  state.files.push(...imported);
  for(const n of data.notes){if(typeof n?.title!=='string'||typeof n.body!=='string'||state.notes.some(x=>x.title===n.title&&x.body===n.body))continue;state.notes.push({id:uuid(),title:n.title,body:n.body,updated:Date.now(),fileId:ids.get(n.fileId)});}
  state.tasks ||= [];
  for(const t of Array.isArray(data.tasks)?data.tasks:[]){if(typeof t?.title==='string'&&!state.tasks.some(x=>x.title===t.title))state.tasks.push({id:uuid(),title:t.title.slice(0,180),done:!!t.done,priority:!!t.priority,due:/^\d{4}-\d{2}-\d{2}$/.test(t.due)?t.due:''});}
  state.events ||= [];
  for(const event of Array.isArray(data.events)?data.events:[])if(typeof event?.title==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(event.date)&&!state.events.some(x=>x.title===event.title&&x.date===event.date&&x.time===(event.time||'')))state.events.push({...event,id:uuid(),title:event.title.slice(0,200),date:event.date,time:event.time||''});
  if(state.schemaVersion>=3)migrateKNFS(state,uuid);
  return imported.length;
}

const record = value => value && typeof value === 'object' && !Array.isArray(value);
const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9_~.-]+$/.test(value) && !(value in Object.prototype);
function requireBackup(valid, field) {
  if (!valid) throw new Error('Некорректная резервная копия · ' + field);
}
function validateWidgets(widgets) {
  if(widgets===undefined)return;
  requireBackup(record(widgets)&&Array.isArray(widgets.items)&&widgets.items.every(w=>
    safeId(w?.id)&&safeId(w.type)&&['S','M','L'].includes(w.size)&&Number.isFinite(w.x)&&Number.isFinite(w.y)&&
    (w.tone===undefined||[0,1,2,3].includes(w.tone))&&
    (w.design===undefined||['auto','mosaic','material','astrasky','heritage'].includes(w.design))&&
    (w.memo===undefined||typeof w.memo==='string')),'виджеты');
}
function validateEdition(d){
  if(d===undefined)return;
  requireBackup(record(d)&&record(d.tones??{}),'Anniversary');
  const ids=a=>Array.isArray(a)&&a.every(safeId);
  const folders=a=>Array.isArray(a)&&a.every(x=>safeId(x?.id)&&ids(x.apps)&&typeof x.name==='string');
  for(const key of ['events','points','versions','capsules','journal','cards','folders','spaces','templates','rules','alarms','snooze','shelf']){
    const list=d[key]??[];
    requireBackup(Array.isArray(list)&&list.every(x=>record(x)&&safeId(x.id)),key);
    for(const entry of list){
      if(entry.layout||key==='points'){
        const s=entry.layout;
        requireBackup(record(s)&&record(s.settings)&&record(s.icons)&&ids(s.apps)&&record(s.instances)&&Array.isArray(s.info)&&s.info.every(record)&&folders(s.folders||[]),'стол');
        requireBackup(!s.orbitalColors||(Array.isArray(s.orbitalColors)&&s.orbitalColors.length===3&&s.orbitalColors.every(c=>/^#[0-9a-f]{6}$/i.test(c))),'цвета стола');
        validateWidgets(s.widgets);
      }
      if(key==='points')requireBackup(ids(entry.refs)&&Number.isFinite(entry.at),'снимок');
      if(key==='versions')requireBackup(validName(entry.name)&&['image','text','art'].includes(entry.type)&&typeof entry.body==='string','версия файла');
      if(key==='shelf')requireBackup(typeof entry.text==='string','Полка');
      if(key==='cards')requireBackup(Number.isFinite(entry.x)&&Number.isFinite(entry.y)&&typeof entry.text==='string','Доска');
      if(key==='rules')requireBackup(ids(entry.apps)&&Number.isFinite(entry.focus)&&entry.focus>=0&&entry.focus<=180,'сценарий');
      if(['alarms','snooze','events'].includes(key))requireBackup(Number.isFinite(entry.at),'время');
      if(['journal','capsules'].includes(key))requireBackup(Number.isFinite(entry.date)&&Array.isArray(entry.files)&&entry.files.every(f=>record(f)&&typeof f.name==='string'&&typeof f.data==='string'&&f.data.startsWith('data:')),'вложение');
    }
  }
  requireBackup(!d.custom||(Array.isArray(d.custom)&&d.custom.length===3&&d.custom.every(c=>/^#[0-9a-f]{6}$/i.test(c))),'цвета');
  requireBackup(folders(d.folders||[])&&ids(d.muted||[])&&record(d.shortcuts||{})&&ids(Object.values(d.shortcuts||{})),'панели');
  requireBackup(Array.isArray(d.edges||[])&&(d.edges||[]).every(pair=>ids(pair)&&pair.length===2),'связи');
  requireBackup(Array.isArray(d.days||[])&&(d.days||[]).every(x=>typeof x==='string'),'даты');
}
export function prepareRestore(data) {
  requireBackup(record(data) && Array.isArray(data.notes) && Array.isArray(data.files), 'заметки и файлы');
  requireBackup(!(Number(data.schemaVersion) > release.dataSchema), 'версия схемы новее приложения');
  const next = structuredClone(data);
  function inspect(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      requireBackup(!['__proto__','constructor','prototype'].includes(key),key);
      inspect(child);
    }
  }
  inspect(next);
  for (const key of ['settings','agentSettings','agent','widgets','windowInstances','windowLayout','focus','browser','games','ide']) {
    if (key in next) requireBackup(record(next[key]),key);
  }
  next.settings ||= {};
  if ('name' in next.settings) requireBackup(typeof next.settings.name === 'string','имя');
  for (const key of ['tasks','events','agentSchedule','styleProfiles','notifications','agentMemory']) {
    if (key in next) requireBackup(Array.isArray(next[key]) && next[key].every(record),key);
  }
  for (const list of [next.notes,next.files,next.tasks||[],next.events||[],next.agentSchedule||[]]) {
    const ids = new Set();
    for (const entry of list) {
      requireBackup(record(entry),'запись');
      entry.id ??= crypto.randomUUID();
      requireBackup(safeId(entry.id) && !ids.has(entry.id),'идентификатор');
      ids.add(entry.id);
    }
  }
  const files = new Map(next.files.map(f => [f.id,f]));
  for (const file of next.files) {
    requireBackup(validName(file.name) && ['folder','text','image','art','link'].includes(file.type) && file.id !== 'home','файл');
    if (file.type === 'text') requireBackup(typeof (file.content ?? '') === 'string','содержимое');
    if (file.type === 'image') requireBackup(typeof file.src === 'string' && /^(data:image\/[a-z0-9.+-]+;base64,|\.\/(?:assets\/)?wallpaper\.(?:png|webp)$)/i.test(file.src),'изображение');
    if (file.type === 'link') requireBackup(safeId(file.target),'ссылка');
    if (file.tags !== undefined) requireBackup(Array.isArray(file.tags) && file.tags.every(t => typeof t === 'string'),'теги');
    if (file.colorTag !== undefined) requireBackup(Number.isInteger(file.colorTag) && file.colorTag >= 0 && file.colorTag <= 5,'метка');
    if (file.revisions !== undefined) requireBackup(Array.isArray(file.revisions) && file.revisions.every(r => record(r) && typeof r.content === 'string' && Number.isFinite(r.at)),'версии');
    const seen = new Set([file.id]);
    let parent = file.parent;
    while (parent !== 'home') {
      requireBackup(!seen.has(parent) && files.get(parent)?.type === 'folder','папка');
      seen.add(parent); parent = files.get(parent).parent;
    }
  }
  for (const note of next.notes) requireBackup(typeof note.title === 'string' && typeof note.body === 'string','заметка');
  for (const t of next.tasks||[]) requireBackup(typeof t.title === 'string','задача');
  for (const e of next.events||[]) requireBackup(typeof e.title === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.date) && (!e.time || /^\d\d:\d\d$/.test(e.time)),'событие');
  for (const s of next.agentSchedule||[]) requireBackup(Number.isFinite(s.at) && typeof s.text === 'string','расписание');
  if (next.agent) requireBackup(Array.isArray(next.agent.chats) && next.agent.chats.every(c=>safeId(c?.id) && Array.isArray(c.log) && Array.isArray(c.history)),'чаты');
  validateWidgets(next.widgets);
  validateEdition(next.anniversary);
  for (const list of [next.openApps,next.settings.desktopApps,next.settings.desktopFiles,next.settings.pinnedApps]) {
    if (list !== undefined) requireBackup(Array.isArray(list) && list.every(safeId),'ярлыки');
  }
  for (const profile of next.styleProfiles||[]) requireBackup(safeId(profile.id) && record(profile.settings) && typeof profile.name==='string','стиль');
  if (next.settings.shortcutOrder) requireBackup(Array.isArray(next.settings.shortcutOrder) && next.settings.shortcutOrder.every(k=>typeof k==='string'),'порядок значков');
  if (next.settings.shortcutNames) requireBackup(record(next.settings.shortcutNames) && Object.values(next.settings.shortcutNames).every(n=>typeof n==='string'),'имена ярлыков');
  if (next.browser) {
    const validURL = url => typeof url === 'string' && /^(https?:\/\/|karrenta:\/\/)/i.test(url);
    next.browser.bookmarks ??= []; next.browser.history ??= [];
    requireBackup(Array.isArray(next.browser.bookmarks) && next.browser.bookmarks.every(validURL),'закладки');
    requireBackup(Array.isArray(next.browser.history) && next.browser.history.every(h=>validURL(h?.url)),'история браузера');
    if (next.browser.tabs) requireBackup(Array.isArray(next.browser.tabs) && next.browser.tabs.every(t=>validURL(t?.url) && Array.isArray(t.history) && t.history.every(validURL)),'вкладки');
    if (next.browser.active!==undefined) requireBackup(Number.isInteger(next.browser.active) && next.browser.active>=0,'активная вкладка');
  }
  if (next.settings.customWallpaper) requireBackup(typeof next.settings.customWallpaper==='string','обои');
  for (const chat of next.agent?.chats||[]) {
    requireBackup(chat.log.every(m=>record(m) && (!m.attachments || (Array.isArray(m.attachments) && m.attachments.every(record)))) && chat.history.every(record),'сообщения');
    if (chat.plan) requireBackup(Array.isArray(chat.plan) && chat.plan.every(s=>record(s) && (!s.substeps || (Array.isArray(s.substeps) && s.substeps.every(record)))),'план агента');
  }
  delete next.revision;
  delete next.workspaceEpoch;
  return migrateState(next);
}
export function backupSummary(s) {
  return [['Заметки',s.notes],['Файлы и папки',s.files],['Задачи',s.tasks],['События',s.events],['Чаты',s.agent?.chats],['Расписание',s.agentSchedule],['Виджеты',s.widgets?.items],['Ярлыки', [...(s.settings.desktopApps||[]),...(s.settings.desktopFiles||[])]],['Настройки',Object.keys(s.settings)]].map(([label,list]) => [label,list?.length||0]);
}
