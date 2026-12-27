import { renderWindowsView } from './view.js';
import { api, ui } from '../extras-shared.js';
import { ask } from '../shared.js';
import { bridge, loadBridge, loadFiles, connect, disconnect, isLocal, bridgeEvents, absorb, acceptsDrop, cancelTransfer, clearTransfers, sendPicked, sendNote, importToKnfs, autoConnect } from './client.js';
import { attachHole, setPull, swallow } from './hole.js';

export { loadBridge, autoConnect };
let listening = false;
export function renderWindows() {
  if (!listening) { listening = true; bridgeEvents.addEventListener('change', () => api.refresh('windows')); }
  return renderWindowsView(api, ui.windows, { local: isLocal() });
}
const dragLabel = dt => { const n = dt.files?.length; if (n) return n === 1 ? dt.files[0].name : `${n} файлов`; const raw = dt.getData('application/x-karrenta-file'); if (raw) { try { const ids = JSON.parse(raw); if (Array.isArray(ids)) return ids.length === 1 ? api.state.files.find(f => f.id === ids[0])?.name || 'Файл' : `${ids.length} файлов`; } catch {} } const text = dt.getData('text/plain'); return text ? text.slice(0, 40) + (text.length > 40 ? '…' : '') : 'Файл'; };
// Сцена с шаром принимает перетаскивание: шар подрастает, флешка рядом с ним подсвечивается.
export function bindWindows(root) {
  const canvas = root.querySelector('[data-bh-canvas]');
  attachHole(canvas, { sleeping: canvas?.dataset.bhCanvas === 'sleep' });
  const stage = root.querySelector('.bh-space.awake');
  if (!stage) return;
  let depth = 0;
  const target = e => e.target.closest?.('[data-bh-drop]');
  const reset = () => { depth = 0; stage.classList.remove('pulling'); stage.querySelectorAll('.bh-planet.hover').forEach(p => p.classList.remove('hover')); setPull(canvas, 0); };
  stage.ondragenter = e => { if (!acceptsDrop(e.dataTransfer)) return; depth++; stage.classList.add('pulling'); setPull(canvas, 1); };
  stage.ondragleave = () => { if (--depth <= 0) reset(); };
  stage.ondragover = e => {
    if (!acceptsDrop(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
    const planet = target(e)?.dataset.bhDrop === 'device' ? target(e) : null;
    stage.querySelectorAll('.bh-planet').forEach(p => p.classList.toggle('hover', p === planet));
    setPull(canvas, planet ? 0.5 : 1);
  };
  stage.ondrop = e => {
    if (!acceptsDrop(e.dataTransfer)) return;
    e.preventDefault(); e.stopPropagation();
    const spot = target(e), device = spot?.dataset.bhDrop === 'device' ? { kind: 'device', drive: spot.dataset.drive } : null;
    document.body.classList.remove('app-dragging');
    swallow(dragLabel(e.dataTransfer), { x: e.clientX, y: e.clientY }, device ? spot.querySelector('.bh-sphere') : canvas);
    reset();
    absorb(e.dataTransfer, device || { kind: 'shared' });
  };
}
export async function windowsClick(action, key) {
  if (!action.startsWith('bridge-')) return;
  const w = ui.windows; w.error = '';
  try {
    if (action === 'bridge-connect') { await connect(); return; }
    if (action === 'bridge-disconnect') { disconnect(); return; }
    if (action === 'bridge-tab') { w.tab = key; api.refresh('windows'); return; }
    if (action === 'bridge-cancel') { cancelTransfer(key); return; }
    if (action === 'bridge-clear') { clearTransfers(); return; }
    if (action === 'bridge-orb') { const orb = api.state.settings.bridgeOrb ||= {}; orb.enabled = orb.enabled === false; api.persist(); api.toast(orb.enabled ? 'Мини-шар появится, когда окно моста свёрнуто' : 'Мини-шар скрыт'); api.orb?.(); api.refresh('windows'); return; }
    if (action === 'bridge-note-dismiss') { w.noteId = null; api.refresh('windows'); return; }
    if (action === 'bridge-send-note') { await sendNote(w.noteId); return; }
    if (action === 'bridge-send-knfs') { document.querySelectorAll('.bh-pop[open]').forEach(d => d.open = false); await absorb({ getData: type => type === 'application/x-karrenta-file' ? JSON.stringify([key]) : '', files: [] }, { kind: 'shared' }); return; }
    if (action === 'bridge-mkdir') { ask('windows', 'Новая папка в Windows', 'Новая папка', name => windowsSubmit('bridge-mkdir', new Map([['name', name]])).catch(() => {})); return; }
    if (action === 'bridge-pick') {
      const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
      input.onchange = () => { w.tab = 'transfers'; sendPicked([...input.files]); };
      input.click(); return;
    }
    if (action === 'bridge-nav') { const old = w.path; w.path = key; try { await loadFiles(); } catch (error) { w.path = old; throw error; } }
    if (action === 'bridge-drive') { await bridge('open-drive', { method: 'POST', body: JSON.stringify({ drive: key }) }); api.toast(`Диск ${key}: открыт в Проводнике`); }
    if (action === 'bridge-native-folder') await bridge('open-folder', { method: 'POST', body: JSON.stringify({ path: w.path || '' }) });
    if (action === 'bridge-native-file') await bridge('open-file', { method: 'POST', body: JSON.stringify({ path: key }) });
    if (action === 'bridge-open') { await bridge('open', { method: 'POST', body: JSON.stringify({ app: key }) }); api.toast('Приложение открыто в Windows'); }
    if (action === 'bridge-paste') w.clipboard = (await bridge('clipboard')).text;
    if (action === 'bridge-copy') { await bridge('clipboard', { method: 'POST', body: JSON.stringify({ text: w.clipboard }) }); api.toast('Текст скопирован в Windows'); }
    if (action === 'bridge-import') await importToKnfs(key);
  } catch (error) { w.error = error.name === 'TimeoutError' ? 'Мост не отвечает. Запустите Start-Karrenta.cmd.' : error.message; }
  api.refresh('windows');
}
export async function windowsSubmit(form, data) {
  const w = ui.windows;
  try {
    if (form === 'bridge-mkdir') {
      const name = String(data.get('name') || '').trim(); if (/[\/\\]/.test(name) || !name) throw new Error('Укажите имя папки без разделителей');
      await bridge('folder', { method: 'POST', body: JSON.stringify({ path: [w.path, name].filter(Boolean).join('/') }) }); await loadFiles();
    }
    if (form === 'bridge-export') {
      const file = api.fs.get(String(data.get('file')));
      const dt = { getData: type => type === 'application/x-karrenta-file' ? JSON.stringify([file.id]) : '', files: [] };
      await absorb(dt, { kind: 'shared' });
    }
  } catch (error) { w.error = error.message; }
  api.refresh('windows');
}
