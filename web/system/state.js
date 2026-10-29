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
  settings: { wallpaper: 'sage', dark: false, grain: true, volume: 40, brightness: 100, wifi: true, bluetooth: false, dnd: false, name: 'Гость' },
  notes: [
    { id: 'welcome', title: 'Маленькие планы', body: 'Не всё нужно делать сразу.\n\n☑ Найти своё пространство\n☑ Немного замедлиться\n☐ Записать хорошую идею\n☐ Сделать что-нибудь своё\n\nЗдесь можно просто начать писать.\nОстальное подождёт.', updated: Date.now() },
    { id: 'ideas', title: 'Идеи на потом', body: 'Место, где идеи могут немного пожить.\n\n— Собрать фотографии из поездки\n— Сделать плейлист для дождливого дня\n— Попробовать что-то новое', updated: Date.now() - 3600000 },
  ],
  files: [
    { id: 'docs', name: 'Документы', type: 'folder', parent: 'home', count: 2 },
    { id: 'pictures', name: 'Изображения', type: 'folder', parent: 'home', count: 3 },
    { id: 'projects', name: 'Мои проекты', type: 'folder', parent: 'home', count: 1 },
    { id: 'downloads', name: 'Загрузки', type: 'folder', parent: 'home', count: 0 },
    { id: 'readme', name: 'Привет, Karrenta.txt', type: 'text', parent: 'docs', content: 'Добро пожаловать в KarrentaOS.\n\nЭто ваше маленькое цифровое пространство.\n\nОткрывайте приложения из док-панели. Перетаскивайте окна за заголовок. Двойное нажатие на заголовок развернёт окно.\n\nБлокнот сохраняет записи автоматически. В файлах можно создавать папки и документы, загружать и скачивать файлы.\n\nCtrl+Space — поиск приложений\nCtrl+S — сохранить заметку\nEscape — закрыть меню\n\nВсе ваши данные хранятся в этом браузере.', favorite: true },
    { id: 'todo', name: 'Список дел.txt', type: 'text', parent: 'docs', content: 'Планы на сегодня\n\n1. Осмотреться в KarrentaOS\n2. Написать первую заметку\n3. Сделать паузу', favorite: false },
    { id: 'wallpaper', name: 'Тихая форма.png', type: 'image', parent: 'pictures', src: WALLPAPER, favorite: true },
    { id: 'landscape', name: 'Линия горизонта', type: 'art', parent: 'pictures', art: 'landscape', favorite: false },
    { id: 'abstract', name: 'Солнечный день', type: 'art', parent: 'pictures', art: 'abstract', favorite: false },
    { id: 'project-note', name: 'Новый замысел.txt', type: 'text', parent: 'projects', content: 'Каждый большой проект начинается с маленькой идеи.\n\nЧто хочется создать?', favorite: false },
  ],
};
let saved;
try { saved = JSON.parse(storage.getItem(STORAGE)); } catch { /* Use a fresh desktop if saved data is damaged. */ }
export const state = migrateState(saved?.notes && saved?.files ? saved : structuredClone(initial));
state.settings = { ...initial.settings, ...state.settings };
state.windowLayout ||= {};
state.windowSpaces ||= {};
state.notifications ||= [];
state.workspace = Math.max(0,Math.min(2,state.workspace||0));
export let storageWarning = false;
let persistedAgent=saved?.agent;
export function setPersistedAgent(value){persistedAgent=value;}
export function persist() {
  try { const snapshot={...state};if(!agentSettings(state).saveHistory)snapshot.agent=persistedAgent;storage.setItem(STORAGE,JSON.stringify(snapshot));if(agentSettings(state).saveHistory)persistedAgent=state.agent?JSON.parse(JSON.stringify(state.agent)):undefined;storageWarning=false; return true; }
  catch { storageWarning=true; const el=$('#toast');if(el){el.textContent='Хранилище заполнено. Скачайте резервную копию в Настройках.';el.classList.add('visible');}return false; }
}
export const fs = createKNFS(state,{persist,changed(){for(const id of ['files','gallery','trash','notes'])refresh(id);renderDesktopShortcuts();}});
