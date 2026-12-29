import { setApi, api, local, customChanged, formatTime, useWindow } from './shared.js';
import { openFile, renderFiles, filesClick, bindFiles, filesKey } from './files/index.js';
import { terminalRun, renderTerminal, terminalClick, terminalInput, terminalKeydown } from './terminal/index.js';
import { playMusic, stopMusic, changeTrack, tracks, renderMusic, musicClick } from './music.js';
import { calculate, renderCalculator, calculatorClick, calcKey, calculatorInput, calculatorKeydown } from './calculator.js';
import { initExtras, launchExtra, renderExtra, extraClick, bindExtra, extraInput, extraSubmit } from './extras.js';
import { navigateBrowser, renderBrowser, browserClick, saveBrowser, bindBrowser } from './browser/index.js';
import { initGames, renderGames, gamesClick, bindGames, gamesKeydown, cleanupGames } from './games/index.js';
import { initIde, launchIde, renderIde, ideClick, ideInput, ideKeydown, bindIde, cleanupIde, ideApiList, ideApiRead, ideApiWrite, ideApiSearch, ideApiDiagnostics, ideApiRun } from './ide/index.js';
import { renderCalendarView, calendarAction, calendarFormSubmit } from './calendar.js';
import { renderNotes, notesClick, notesInput, bindNoteChecks, bindNoteKeys, currentNote, updateNote } from './notes.js';
import { renderGallery, galleryClick } from './gallery.js';
import { renderSettings, settingsClick, settingsDataClick } from './settings.js';
import { bindTelemetry } from './telemetry-view.js';
import { renderTrash, trashClick } from './trash.js';
import { renderAbout } from './about.js';
import { styleSnapshot, stylePresets, normalizeAppearance } from '../ui/customization.js';
import { siteLabel } from './browser/routing.js';
import { esc, icon } from '../ui/icons.js';
import { translateText, formatDateLocale } from '../core/i18n.js';
import { agentSettings } from '../agent/settings.js';
import { ui as extrasUi } from './extras-shared.js';
const agentUi = extrasUi.agent;

export function initApps(value) {
  setApi(value);
  api.openFile = openFile;
  api.selectNote = id => { local.notes.selected = id; };
  api.state.events ||= [];
  api.terminal = { run: command => terminalRun(command) };
  api.music = {
    async control(action) {
      if (action === 'play' && !local.music.playing) await playMusic();
      if (action === 'pause' && local.music.playing) stopMusic();
      if (action === 'next' || action === 'prev') changeTrack(action === 'next' ? 1 : -1);
      api.refresh('music');
      const t = tracks[local.music.track];
      return { playing: local.music.playing, track: t.title, artist: t.artist };
    },
  };
  api.calculator = {
    type(expression) { local.calculator.expression = String(expression).replace(/[^0-9.()+\-*/%×÷]/g, ''); },
    evaluate() { const c = local.calculator; const source = c.expression || c.result; c.history = source + ' ='; c.result = calculate(source, { angle: c.angle || 'deg', ans: c.result }); c.expression = ''; },
    state() { const c = local.calculator; return { expression: c.expression, result: c.result }; },
  };
  initExtras(api);
  initGames();
  initIde();
  api.ide = {
    list: ideApiList, read: ideApiRead, write: ideApiWrite,
    search: ideApiSearch, diagnostics: ideApiDiagnostics, run: ideApiRun,
    activePath: () => local.ide?.tabs?.[local.ide?.active]?.path || '',
  };
  api.state.browser ||= {bookmarks:[],history:[],engine:'google'};
  if(api.state.browser.tabs?.length) {local.browser.tabs=api.state.browser.tabs;local.browser.active=Math.min(api.state.browser.active||0,local.browser.tabs.length-1);}
}
export function launchApp(id, params) {
  api.edition?.launch(id,params);
  launchExtra(id,params);
  if (id === 'notes' && params.noteId) local.notes.selected = params.noteId;
  if (id === 'files' && params.folder) { local.files.folder = params.folder; if (params.newWindow) { local.files.history = [params.folder]; local.files.position = 0; local.files.selected = []; } }
  if (id === 'settings' && params.section) { local.settings.section = params.section; local.settings.listOpen = false; }
  if (id === 'gallery' && params.index !== undefined) local.gallery.index = params.index;
  if (id === 'browser' && params.url) navigateBrowser(params.url);
  if (id === 'games' && params.game && local.games) local.games.view = params.game;
  if (id === 'ide') launchIde(params);
}
// 5.4.1: окно стало уже 600 px — шторки прячутся; true, если что-то изменилось и окно надо перерисовать.
export function narrowApp(app) {
  if (app === 'notes' && local.notes.sidebar) { local.notes.sidebar = false; return true; }
  if (app === 'browser' && local.browser.sidebar !== false) { local.browser.sidebar = false; return true; }
  if (app === 'agent' && agentUi.showChats) { agentUi.showChats = false; return true; }
  return false;
}
function renderCalendar() {
  return renderCalendarView(local.calendar, api);
}
export function renderApp(id) {
  if(api.edition?.has(id))return api.edition.render(id);
  if(id==='notes'){
    const ns=local.notes, active=currentNote()?.id;
    ns.noteTabs=(Array.isArray(ns.noteTabs)?ns.noteTabs:[]).filter(key=>api.state.notes.some(n=>n.id===key&&!n.deleted));
    if(active&&!ns.noteTabs.includes(active))ns.noteTabs.push(active);
    if(ns.noteTabs.length>1&&!ns.zen)return `<div class="an-note-wrap"><div class="an-tabs">${ns.noteTabs.map(key=>`<button class="an-btn" data-action="note-select" data-id="${esc(key)}" aria-pressed="${key===active}">${esc(api.state.notes.find(n=>n.id===key).title)}</button><button aria-label="Закрыть вкладку" data-drop-tab="${esc(key)}">×</button>`).join('')}</div>${renderNotes()}</div>`;
  }
  return renderExtra(id) ?? ({ files: renderFiles, notes: renderNotes, browser: renderBrowser, gallery: renderGallery, settings: renderSettings, calculator: renderCalculator, calendar: renderCalendar, terminal: renderTerminal, music: renderMusic, trash: renderTrash, about: renderAbout, games: renderGames, ide: renderIde })[id]?.() ?? '';
}
async function handleClick(id, e, root) {
  const tab=e.target.closest('[data-drop-tab]');
  if(tab){const ns=local.notes;ns.noteTabs=ns.noteTabs.filter(x=>x!==tab.dataset.dropTab);if(ns.selected===tab.dataset.dropTab)ns.selected=ns.noteTabs.at(-1);api.refresh('notes');return;}
  const designChoice = e.target.closest('[data-design-choice]');
  if (designChoice) {
    api.state.settings.design = designChoice.dataset.designChoice;
    customChanged();
    return;
  }
  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const customToggle=e.target.closest('[data-custom-toggle]');
  if(customToggle){const key=customToggle.dataset.customToggle;if(!UNSAFE_KEYS.has(key)){api.state.settings[key]=!api.state.settings[key];customChanged();}return;}
  const customTheme=e.target.closest('[data-custom-theme]');
  if(customTheme){api.state.settings.theme=customTheme.dataset.customTheme;customChanged();return;}
  const customAccent=e.target.closest('[data-custom-accent]');
  if(customAccent){api.state.settings.accent=customAccent.dataset.customAccent;customChanged();return;}
  const customPreset=e.target.closest('[data-custom-preset]');
  if(customPreset){const preset=stylePresets.find(p=>p.id===customPreset.dataset.customPreset);if(preset){Object.assign(api.state.settings,{wallpaper:preset.wallpaper,accent:preset.accent,dark:preset.dark,theme:preset.dark?'dark':'light',customWallpaper:undefined});customChanged();api.toast('Стиль «'+preset.name+'» применён');}return;}
  const customApp=e.target.closest('[data-custom-app]');
  if(customApp){const key=customApp.dataset.customList,id=customApp.dataset.customApp;if(!UNSAFE_KEYS.has(key)){const items=Array.isArray(api.state.settings[key])?api.state.settings[key]:[];api.state.settings[key]=items.includes(id)?items.filter(x=>x!==id):[...items,id];customChanged();}return;}
  const savedStyle=e.target.closest('[data-custom-saved]');
  if(savedStyle){const profile=api.state.styleProfiles?.find(p=>p.id===savedStyle.dataset.customSaved);if(profile){Object.assign(api.state.settings,styleSnapshot(profile.settings));customChanged();api.toast('Стиль «'+profile.name+'» применён');}return;}
  const extra=e.target.closest('[data-extra]');
  if(extra){await extraClick(extra.dataset.extra,extra.dataset.id,root);return;}
  if(e.target.closest('[data-agent-settings-link]')){api.open('settings',{section:'agent'});return;}
  const target = e.target.closest('[data-action]'); if (!target) return;
  const action = target.dataset.action, key = target.dataset.id;
  if (terminalClick(action, key, root)) return;
  if(calendarAction(api,local.calendar,action,key))return;
  if(action==='agent-settings-reset'){api.state.agentSettings={};api.persist();api.refresh('settings');api.refresh('agent');return;}
  if(action==='open-fonts'){api.open('browser',{url:'karrenta://fonts'});return;}
  if(action==='agent-history-clear'){if(confirm(translateText('Удалить все чаты агента? Файлы и заметки сохранятся.'))){api.stopAgent?.();api.clearAgentHistory();api.refresh('settings');api.refresh('agent');}return;}
  const file = api.state.files.find(f => f.id === key);
  await settingsClick(id, e, root, action, key, file);
  filesClick(id, e, root, action, key, file);
  notesClick(id, e, root, action, key, file);
  browserClick(id, e, root, action, key, file);
  galleryClick(id, e, root, action, key, file);
  await settingsDataClick(id, e, root, action, key, file);
  calculatorClick(id, e, root, action, key, file);
  if (action === 'calendar-note') { const c=local.calendar;const note=api.fs.createNote(translateText('Планы') + ' · ' + formatDateLocale(new Date(c.year,c.month,c.day), { day:'2-digit', month:'2-digit', year:'numeric' }));api.open('notes',{noteId:note.id}); }
  musicClick(id, e, root, action, key, file);
  trashClick(id, e, root, action, key, file);
  gamesClick(id, e, root, action, key);
  ideClick(id, e, root, action, key);
}
// Ползунки двигаются без задержки: при перетаскивании обновляются только CSS-переменные (без reflow/Dock),
// а полное применение и сохранение выполняются при отпускании (change).
let applyFrame = 0, persistTimer = 0, pendingFullApply = false;
const pendingSliders = new Map();
function flushPendingApply() {
  applyFrame = 0;
  let needsFull = pendingFullApply;
  pendingFullApply = false;
  for (const [k, v] of pendingSliders) {
    if (!api.applySliderFast?.(k, v)) needsFull = true;
  }
  pendingSliders.clear();
  if (needsFull) {
    api.state.settings = normalizeAppearance(api.state.settings);
    api.applySettings();
  }
}
function applySliderSoon(key, value) {
  pendingSliders.set(key, value);
  if (!applyFrame) applyFrame = requestAnimationFrame(flushPendingApply);
  clearTimeout(persistTimer); persistTimer = setTimeout(() => api.persist(), 450);
}
function applyCustomSoon() {
  pendingFullApply = true;
  if (!applyFrame) applyFrame = requestAnimationFrame(flushPendingApply);
  clearTimeout(persistTimer); persistTimer = setTimeout(() => api.persist(), 450);
}
addEventListener('change', e => {
  if (e.target?.dataset?.custom) {
    clearTimeout(persistTimer);
    if (e.target.type === 'range') {
      api.state.settings = normalizeAppearance(api.state.settings);
      api.applySettings();
    }
    api?.persist();
  }
}, true);
export function bindApp(id, root, winId = id) {
  // Все обработчики сначала делают своё окно текущим: у Блокнота и Файлов состояние у каждого окна своё.
  const here = () => useWindow(winId);
  if(api.edition?.has(id))return api.edition.bind(id,root);
  if(id==='notes'){
    const file=api.state.files.find(f=>f.id===currentNote()?.imageId&&!f.deleted&&f.type==='image');
    const title=root.querySelector('[data-field="note-title"]');
    if(file?.src&&title){
      const image=document.createElement('img');image.className='an-note-photo';image.alt=file.name;image.src=file.src;
      title.after(image);
    }
  }
  if(id==='browser'){
    const bar=root.querySelector('[data-form="browser-address"]');
    if(bar&&!bar.querySelector('[data-image-to-paint]')){
      const button=document.createElement('button');button.type='button';button.title='Открыть изображение по ссылке в Альбоме';
      button.setAttribute('aria-label',button.title);button.dataset.imageToPaint='1';button.innerHTML=icon('palette');bar.append(button);
    }
  }
  if(id==='files')for(const el of root.querySelectorAll('[data-file-id]')){
    const tag=api.state.files.find(f=>f.id===el.dataset.fileId)?.colorTag;
    el.style.boxShadow=tag?'inset 4px 0 '+['','#df4755','#199967','#427cff','#d98a1f','#8d57e5'][tag]:'';
  }
  for(const el of root.querySelectorAll('[data-action="gallery-select"],[data-action="gallery-pick"],[data-action="calendar-event-edit"]'))el.draggable=true;
  bindExtra(id,root);
  if(id==='browser') {
    root.querySelectorAll('.browser-tab > button:first-child > span').forEach((span,i)=>{const t=local.browser.tabs[i];if(t)span.textContent=t.title||siteLabel(t.url);});
    bindBrowser(root);
  }
  if(id==='games') bindGames(root);
  if(id==='ide') bindIde(root);
  if(id==='notes') { bindNoteChecks(root); bindNoteKeys(root); }
  // Переключатели, ползунки и списки, идущие подряд, собираются в одну карточку, как группы в настройках iOS.
  const settingsItem = n => n?.matches?.('.settings-row, .settings-range, .custom-range, .custom-select');
  if(id==='settings') {
    const avatar=api.state.anniversary?.avatar;
    if(avatar)root.querySelectorAll('.avatar').forEach(el=>{el.textContent=avatar;el.classList.add('an-avatar')});
    root.querySelectorAll(':is(.settings-page, .settings-page .custom-section) > :is(.settings-row, .settings-range, .custom-range, .custom-select)').forEach(row => { if (row.parentElement.classList.contains('settings-card')) return; const card = document.createElement('div'); card.className = 'settings-card'; row.before(card); let n = row; while (settingsItem(n)) { const next = n.nextElementSibling; card.append(n); n = next; } });
    if (root.querySelector('[data-telemetry-root]')) bindTelemetry(root, api);
  }
  root.querySelectorAll('.sidebar-link').forEach(link => {
    if (!link.hasAttribute('aria-label')) link.setAttribute('aria-label', link.textContent.trim());
  });
  // Assign handlers instead of accumulating listeners when a window is refreshed.
  root.onclick = e => { here(); handleClick(id, e, root).catch(error => api.toast(error.message||'Не удалось выполнить действие')); };
  if (id === 'files') bindFiles(root, here);
  root.oninput = e => {
    here();
    if(e.target.hasAttribute('data-agent-access')) { sessionStorage.setItem('karrenta-agent-access',e.target.value.trim()); return; }
    if(e.target.dataset.agentSetting){const key=e.target.dataset.agentSetting;api.state.agentSettings={...agentSettings(api.state),[key]:e.target.type==='checkbox'?e.target.checked:e.target.type==='range'?Number(e.target.value):e.target.value};api.state.agentSettings=agentSettings(api.state);api.persist();const output=root.querySelector('[data-agent-output="'+key+'"]');if(output)output.textContent=api.state.agentSettings[key];if(key==='access')api.refresh('settings');api.refresh('agent');return;}
    if(e.target.hasAttribute('data-preview-slider')){const out=e.target.parentElement?.querySelector('output');if(out)out.textContent=e.target.value+(e.target.dataset.unit||'');return;}
    if(e.target.dataset.custom){const key=e.target.dataset.custom;const isRange=e.target.type==='range';const val=isRange?Number(e.target.value):e.target.value;api.state.settings[key]=val;const output=root.querySelector(`[data-output="${key}"]`);if(output)output.textContent=e.target.value+(e.target.dataset.unit||'');if(isRange)applySliderSoon(key,val);else applyCustomSoon();return;}
    if(e.target.dataset.extraField)extraInput(e.target.dataset.extraField,e.target.value);
    const field = e.target.dataset.field;
    if(field==='search-engine'){api.state.browser.engine=e.target.value;saveBrowser();}
    if (field === 'settings-search') { local.settings.query = e.target.value; api.refresh('settings'); return; }
    if (field === 'note-search') { local.notes.query = e.target.value; const q = e.target.value.trim().toLowerCase(); let shown = 0; root.querySelectorAll('[data-action="note-select"]').forEach(el => { const hit = !q || el.dataset.search.includes(q); el.hidden = !hit; if (hit) shown++; }); const none = root.querySelector('.notes-none'); if (none) none.hidden = shown > 0; }
    if (field === 'note-title') updateNote('title', e.target.value, root);
    if (field === 'note-body') updateNote('body', e.target.value, root);
    if (field === 'note-find' || field === 'note-replace') { notesInput(field, e.target.value, root); return; }
    if (terminalInput(field, e.target.value, root)) return;
    if (field === 'file-search') {
      const input = e.target, pos = input.selectionStart; local.files.query = input.value;
      local.files.selected = []; local.files.anchor = null;
      api.refresh(winId); const next = root.querySelector('[data-field="file-search"]'); next?.focus({preventScroll:true}); next?.setSelectionRange(pos, pos);
    }
    if (field === 'brightness' || field === 'volume') { api.state.settings[field] = Number(e.target.value); applyCustomSoon(); }
    if (field === 'profile-name') { api.state.settings.name = e.target.value || 'Гость'; api.persist(); }
    if (field?.startsWith('calc-')) calculatorInput(field, e.target, root);
    if (field === 'music-seek') { local.music.elapsed = Number(e.target.value); const label = root.querySelector('[data-elapsed]'); if (label) label.textContent = formatTime(local.music.elapsed); }
    if (id === 'ide' && field?.startsWith('ide-')) ideInput(field, e.target, root);
  };
  root.onsubmit = e => {
    here();
    if(e.target.dataset.extraForm){e.preventDefault();extraSubmit(e.target.dataset.extraForm,e.target).catch(error=>api.toast(error.message));return;}
    const form = e.target.dataset.form; if (!form) return; e.preventDefault();
    if (form.startsWith('browser-')) { navigateBrowser(new FormData(e.target).get('url')); api.refresh('browser'); }
    if (form === 'terminal') Promise.resolve().then(()=>terminalRun(new FormData(e.target).get('command'))).catch(()=>{});
    if (form === 'calendar-event') calendarFormSubmit(api, new FormData(e.target), local.calendar);
  };
  root.onkeydown = e => {
    here();
    if (id === 'files') filesKey(e);
    if (id === 'calculator') calculatorKeydown(e);
    if (id === 'terminal') { terminalKeydown(e, root); return; }
    if (id === 'games') { gamesKeydown(e, root); return; }
    if (id === 'ide') { ideKeydown(e, root); return; }
  };
  if (id === 'terminal') { const out = root.querySelector('.terminal-output'); if (out) out.scrollTop = out.scrollHeight; }
}
export function cleanupApp(id) { api.edition?.cleanup(id); if (id === 'music') stopMusic(); if (id === 'games') cleanupGames(); if (id === 'ide') cleanupIde(); }
