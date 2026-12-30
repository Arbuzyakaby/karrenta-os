import { reconcile } from '../core/reconcile.js';
import { migrateState } from '../core/migrations.js';
import { agentSettings } from '../agent/settings.js';
import { createKNFS } from '../core/knfs.js';
import { WALLPAPER } from '../core/assets.js';
import { refresh } from './render.js';
import { renderDesktopShortcuts } from './desktop.js';

export const $ = (s) => document.querySelector(s);
export const desktop = $('#desktop');
const guestSession=new URLSearchParams(location.search).has('guest');
const storage=guestSession?sessionStorage:localStorage;
const STORAGE = guestSession?'karrenta-os-guest-v2':'karrenta-os-v1';
const initial = {
  settings: { wallpaper: 'editorial', schemaVersion: 7, font: 'karrenta-sans', accent: '#EF4444', showGreeting: false, dark: false, volume: 40, brightness: 100, wifi: true, bluetooth: false, dnd: false, name: 'Гость' },
  notes: [
    { id: 'welcome', title: 'Маленькие планы', body: 'Не всё нужно делать сразу.\n\n☑ Найти своё пространство\n☑ Немного замедлиться\n☐ Записать хорошую идею\n☐ Сделать что-нибудь своё\n\nЗдесь можно просто начать писать.\nОстальное подождёт.', updated: Date.now() },
    { id: 'ideas', title: 'Идеи на потом', body: 'Место, где идеи могут немного пожить.\n\n— Собрать фотографии из поездки\n— Сделать плейлист для дождливого дня\n— Попробовать что-то новое', updated: Date.now() - 3600000 },
  ],
  files: [
    { id: 'docs', name: 'Документы', type: 'folder', parent: 'home', count: 2 },
    { id: 'pictures', name: 'Изображения', type: 'folder', parent: 'home', count: 6 },
    { id: 'projects', name: 'Мои проекты', type: 'folder', parent: 'home', count: 1 },
    { id: 'downloads', name: 'Загрузки', type: 'folder', parent: 'home', count: 0 },
    { id: 'readme', name: 'Привет, Karrenta.txt', type: 'text', parent: 'docs', content: 'Добро пожаловать в KarrentaOS 7.8 «How Welcome is Your Love».\n\nЭто ваше маленькое и тёплое цифровое пространство.\n\nОткрывайте приложения из док-панели. Перетаскивайте окна за заголовок. Двойное нажатие на заголовок развернёт окно.\n\nВ системе живёт Лягушка-мастер — нажмите на неё, чтобы поздороваться. А в Терминале попробуйте команды love, frog и soul.\n\nCtrl+Space — поиск приложений\nCtrl+S — сохранить заметку\nEscape — закрыть меню', favorite: true },
    { id: 'todo', name: 'Список дел.txt', type: 'text', parent: 'docs', content: 'Планы на сегодня\n\n1. Осмотреться в KarrentaOS 7.8\n2. Погладить Лягушку-мастера\n3. Написать первую заметку и сделать паузу', favorite: false },
    { id: 'frog-art', name: 'Лягушка-мастер.svg', type: 'image', parent: 'pictures', src: './assets/frog.svg', favorite: true },
    { id: 'banner-78', name: 'How Welcome is Your Love 7.8.svg', type: 'image', parent: 'pictures', src: './assets/banner-7.8.svg', favorite: true },
    { id: 'wallpaper', name: 'Бумажный лист 7.0.svg', type: 'image', parent: 'pictures', src: WALLPAPER, favorite: true },
    { id: 'wp-zune', name: 'Zune Обсидиан.svg', type: 'image', parent: 'pictures', src: './assets/wallpapers/zune.svg', favorite: true },
    { id: 'wp-signal', name: 'Сигнал 7.0.svg', type: 'image', parent: 'pictures', src: './assets/wallpapers/signal.svg', favorite: false },
    { id: 'wp-bauhaus', name: 'Баухаус-разрез.svg', type: 'image', parent: 'pictures', src: './assets/wallpapers/bauhaus.svg', favorite: false },
    { id: 'project-note', name: 'Новый замысел.txt', type: 'text', parent: 'projects', content: 'Каждый большой проект начинается с маленькой идеи.\n\nЧто хочется создать?', favorite: false },
  ],
};
const draftPrefix = STORAGE + '-draft-';
const draftKey = draftPrefix + crypto.randomUUID();
const pendingKey = STORAGE + '-pending';
const clone = value => JSON.parse(JSON.stringify(value));
// IndexedDB serializes read/compare/write transactions across browser processes.
const db = guestSession ? null : await new Promise((resolve, reject) => {
  const request = indexedDB.open('karrenta-workspace', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('state');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
function transact(transform, key = STORAGE) {
  if (guestSession) return Promise.resolve().then(() => {
    let current = null;
    try { current = JSON.parse(storage.getItem(key)); } catch { current = null; }
    const next = transform(current);
    if (next) storage.setItem(key, JSON.stringify(next));
    return next;
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite'), store = tx.objectStore('state');
    const request = store.get(key);
    let next, error;
    request.onsuccess = () => {
      try {
        next = transform(request.result);
        if (next) store.put(next, key);
      } catch (cause) { error = cause; tx.abort(); }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(error || tx.error);
  });
}
function initialize(data) {
  if (!data) try { data = JSON.parse(storage.getItem(STORAGE)); } catch {}
  const previous=data?.appVersion;
  const next = migrateState(data?.notes && data?.files ? data : structuredClone(initial));
  next.settings = { ...initial.settings, ...next.settings };
  if(previous&&previous!==next.appVersion)next.previousRelease=previous;
  next.windowLayout ||= {};
  next.notifications ||= [];
  next.revision ||= 0;
  return next;
}
export const state = await transact(initialize);
export let storageWarning = false;
let persistedAgent = state.agent && clone(state.agent);
export function setPersistedAgent(value){persistedAgent=value;}
let baseline = clone(state);
let aligned = true;
let pending = null;
let saving = null;
let inFlight = null;
let latestDraft;
let conflicted = false;
let replacing = false;
export async function installBackup(candidate, expectedRevision) {
  if (!await flushWrites()) throw new Error('Сначала сохраните черновик и обновите вкладку.');
  replacing = true;
  try {
    await transact(current => {
      if (current.revision !== expectedRevision) throw new Error('Пространство изменилось. Откройте копию заново.');
      const next = typeof candidate === 'function' ? candidate(current) : candidate;
      return {...next, revision:current.revision+1, workspaceEpoch:crypto.randomUUID()};
    });
  } catch (error) { replacing = false; throw error; }
  location.reload();
}
function notice(message, key) {
  let bar = document.getElementById(key || 'save-notice');
  if (!bar) {
    bar = document.createElement('aside');
    bar.id = key || 'save-notice';
    let stack = document.querySelector('#save-messages');
    if (!stack) { stack = document.createElement('div'); stack.id = 'save-messages'; document.body.append(stack); }
    stack.append(bar);
    bar.setAttribute('role', 'alert');
  }
  const label = document.createElement('span');
  label.textContent = message;
  bar.replaceChildren(label);
  if (!key) return;
  const button = (text,action) => {
    const el = document.createElement('button');
    el.textContent = text; el.onclick = action; bar.append(el);
  };
  button('Скачать черновик',async () => {
    let draft = key === draftKey && latestDraft;
    if (!draft) await transact(value => { draft = value; },key);
    if (!draft) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(draft)],{type:'application/json'}));
    link.download = 'karrenta-draft-'+key.slice(-8)+'.json';
    link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  });
  if (conflicted && key === draftKey) button('Обновить вкладку',async()=>{await flushWrites(); location.reload();});
  else button('Удалить черновик',async () => {
    if (!confirm('Удалить этот сохранённый черновик?')) return;
    if (guestSession) storage.removeItem(key);
    else await new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readwrite'); tx.objectStore('state').delete(key);
      tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error);
    });
    bar.remove();
  });
}
async function storeDraft(next) {
  latestDraft = next;
  storageWarning = true;
  await transact(()=>next,draftKey);
  notice('Другая вкладка изменила данные. Ваш ввод сохранён в черновике.', draftKey);
  return false;
}
function snapshot() {
  const result = clone(state);
  if (!agentSettings(state).saveHistory) {
    if (persistedAgent) result.agent = persistedAgent;
    else delete result.agent;
  }
  return result;
}
async function commit(next) {
  const stored = await transact(remote => {
    let merged;
    try {
      if (!remote || baseline.workspaceEpoch !== remote.workspaceEpoch) throw new Error();
      // The local baseline can intentionally omit unrelated changes from another tab.
      // Keep comparing it until that tab's changes have been loaded into this view.
      merged = aligned && remote.revision === baseline.revision ? next : reconcile(baseline, next, remote);
    } catch (error) {
      conflicted = true;
      return false;
    }
    // Two notes created from the same listing can have the same initial filename.
    const existingIds = new Set(remote.files.map(f=>f.id));
    const names = new Set(remote.files.filter(f => !f.deleted).map(f => f.parent + '/' + f.name.toLowerCase()));
    for (const file of merged.files) {
      if (file.deleted || existingIds.has(file.id)) continue;
      const original = file.name;
      let n = 1;
      while (names.has(file.parent + '/' + file.name.toLowerCase())) {
        const dot = original.lastIndexOf('.');
        file.name = dot > 0 ? original.slice(0,dot) + ' (' + n++ + ')' + original.slice(dot) : original + ' (' + n++ + ')';
      }
      names.add(file.parent + '/' + file.name.toLowerCase());
      if (file.name !== original) {
        for (const view of [state, next]) {
          const added = view.files.find(f => f.id === file.id);
          if (added?.name === original) {
            added.name = file.name;
            if (view === state) fs.invalidate();
          }
          const note = view === next && view.notes.find(item => item.fileId === file.id);
          if (note) note.title = file.name.replace(/\.(txt|md)$/i, '');
        }
      }
    }
    merged.revision = (remote.revision || 0) + 1;
    return merged;
  });
  if (!stored) return storeDraft(next);
  baseline = next;
  state.revision = baseline.revision = stored.revision;
  aligned = JSON.stringify(baseline) === JSON.stringify(stored);
  if (agentSettings(state).saveHistory) persistedAgent = next.agent;
  storageWarning = false;
  return true;
}
function failed(error) {
  storageWarning = true;
  notice('Не удалось сохранить данные. Скачайте резервную копию в Настройках.', conflicted && draftKey);
  return false;
}
export function persist() {
  if (replacing) return false;
  try {
    pending = snapshot();
    if (!saving) saving = Promise.resolve().then(async () => {
      while (pending) {
        inFlight = pending;
        pending = null;
        if (conflicted) await storeDraft(inFlight);
        else await commit(inFlight);
        inFlight = null;
        // Capture any changes made while the transaction was in progress,
        // including the assigned revision and resolved filenames.
        if (pending) pending = snapshot();
      }
    }).catch(failed).finally(() => { saving = null; inFlight = null; if (pending) persist(); });
    return !conflicted;
  } catch (error) { return failed(error); }
}
export async function flushWrites() {
  while (saving) await saving;
  return !storageWarning;
}
export async function exportBackup() {
  if (!persist() || !await flushWrites()) return clone(state);
  let saved;
  await transact(current => { saved = current; });
  if (!agentSettings(state).saveHistory && state.agent) saved.agent = clone(state.agent);
  return saved;
}
export function checkpoint() {
  if (conflicted) return;
  const last = pending || inFlight;
  if (last && !replacing) {
    try { sessionStorage.setItem(pendingKey, JSON.stringify({baseline, pending:last})); } catch { failed(); }
  }
}
const interrupted = sessionStorage.getItem(pendingKey);
if (interrupted) {
  try {
    const last = JSON.parse(interrupted);
    if (last?.baseline && last?.pending) {
      baseline = last.baseline;
      aligned = false;
      await commit(last.pending);
      Object.assign(state, await transact(initialize));
      baseline = clone(state);
      aligned = true;
      conflicted = storageWarning = false;
      persistedAgent = state.agent && clone(state.agent);
    }
  } catch { /* Повреждённый снимок не должен мешать запуску. */ }
  try { sessionStorage.removeItem(pendingKey); } catch {}
}
const keys = guestSession ? Object.keys(storage) : await new Promise((resolve,reject) => {
  const request = db.transaction('state').objectStore('state').getAllKeys();
  request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
});
for (const key of keys.filter(key=>key.startsWith(draftPrefix))) notice('Сохранён черновик предыдущего конфликта.', key);
export const fs = createKNFS(state,{persist,changed(){for(const id of ['files','gallery','trash','notes'])refresh(id);renderDesktopShortcuts();}});
