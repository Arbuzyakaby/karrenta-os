import { icon, esc } from '../../ui/icons.js';
import { renderWindowsModern } from './modern.js';

// Мост Windows 3.7 в духе HarmonyOS: крупный заголовок, шар из точек, вокруг него диски и флешки,
// ниже — быстрые действия и сгруппированные карточки. Всё, что перетащили на шар, уходит на другую сторону:
// файлы KNFS и текст — в Windows, файлы из Проводника — в KNFS, на флешку рядом с шаром — прямо на флешку.
const size = bytes => bytes >= 2 ** 40 ? (bytes / 2 ** 40).toFixed(1) + ' ТБ' : bytes >= 2 ** 30 ? (bytes / 2 ** 30).toFixed(bytes >= 100 * 2 ** 30 ? 0 : 1) + ' ГБ' : bytes >= 2 ** 20 ? (bytes / 2 ** 20).toFixed(1) + ' МБ' : Math.max(1, Math.ceil(bytes / 1024)) + ' КБ';
const glyph = type => type === 'folder' ? 'folder' : type?.startsWith('image/') ? 'photo' : type?.startsWith('audio/') ? 'music' : type?.startsWith('video/') ? 'play' : type?.startsWith('text/') ? 'note' : 'file';
const tint = type => type === 'folder' ? 'blue' : type?.startsWith('image/') ? 'green' : type?.startsWith('audio/') ? 'pink' : type?.startsWith('video/') ? 'orange' : type?.startsWith('text/') ? 'cyan' : 'grey';
const windowsName = release => { const build = Number(String(release || '').split('.')[2]); return build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Windows'; };
const driveIcon = d => d.kind === 'removable' ? 'usb' : d.kind === 'network' ? 'netdrive' : d.kind === 'optical' ? 'disc' : d.system ? 'sysdrive' : 'drive';

// Диски и флешки — круглые значки по обе стороны от шара, как устройства в Super Device. Кольцо показывает заполненность.
// Столбики слева и справа с равным шагом: значки не наезжают ни друг на друга, ни на шар.
const columns = list => { const shown = list.slice(0, 6); return [shown.filter((_, i) => i % 2 === 0), shown.filter((_, i) => i % 2 === 1)]; };
function devices(list) {
  return columns(list).flatMap((column, side) => column.map((d, k) => {
    const removable = d.kind === 'removable', used = d.total ? Math.round((1 - d.free / d.total) * 100) : 0;
    const name = d.label || (removable ? 'Флешка' : d.system ? 'Windows' : 'Диск');
    return `<button class="bh-planet ${side ? 'right' : 'left'} ${removable ? 'removable' : d.kind} ${used > 90 ? 'full' : ''}" style="--dy:${k - (column.length - 1) / 2};--used:${used}" data-extra="bridge-drive" data-id="${d.drive}" ${removable ? `data-bh-drop="device" data-drive="${d.drive}"` : ''} aria-label="${removable ? 'Флешка' : 'Диск'} ${d.drive}: ${esc(name)}, свободно ${size(d.free)}${removable ? '. Перетащите файл, чтобы скопировать' : ''}" title="${removable ? 'Перетащите файл — он скопируется на флешку' : 'Открыть в Проводнике'}"><span class="bh-sphere">${icon(driveIcon(d))}</span><span class="bh-name">${esc(name)} <em>${d.drive}:</em></span><span class="bh-free">${size(d.free)} свободно</span></button>`;
  })).join('');
}
const stage = (w, awake, overlay) => `<div class="bh-space ${awake ? 'awake' : 'asleep'}" style="--rows:${awake ? Math.max(1, ...columns(w.devices || []).map(c => c.length)) : 1}" ${awake ? 'data-bh-drop="shared"' : ''}><canvas class="bh-canvas" data-bh-canvas="${awake ? 'awake' : 'sleep'}" aria-hidden="true"></canvas>${awake ? devices(w.devices || []) : ''}${overlay}</div>`;

function transferRow(t) {
  const pct = t.size ? Math.round(t.loaded / t.size * 100) : 100;
  const state = { active: `${pct}%${t.speed ? ' · ' + size(t.speed) + '/с' : ''}`, done: t.saved && t.saved !== t.name ? `сохранён как «${esc(t.saved)}»` : 'готово', error: esc(t.error || 'ошибка'), cancelled: 'отменено' }[t.status];
  const color = { active: 'blue', done: 'green', error: 'red', cancelled: 'grey' }[t.status];
  return `<div class="bh-item bh-transfer ${t.status}" data-transfer="${t.id}"><span class="bh-ico ${color}">${icon(t.status === 'done' ? 'check' : t.status === 'active' ? 'upload' : 'close')}</span><span class="bh-text"><b>${esc(t.name)}</b><small>${esc(t.to)} · ${size(t.size)} · ${state}</small></span>${t.status === 'active' ? `<button class="bh-mini" data-extra="bridge-cancel" data-id="${t.id}" aria-label="Отменить передачу ${esc(t.name)}">${icon('close')}</button>` : ''}<i class="bh-bar" style="--p:${t.status === 'done' ? 100 : pct}%"></i></div>`;
}
function quickActions(api, w) {
  const knfs = api.state.files.filter(f => !f.deleted && ['text', 'image'].includes(f.type)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 40);
  const action = (attrs, ico, label, cls = '') => `<button class="bh-quick ${cls}" ${attrs}><span>${icon(ico)}</span>${label}</button>`;
  return `<div class="bh-quicks">
    ${action('data-extra="bridge-pick"', 'plus', 'С компьютера')}
    <details class="bh-pop bh-quick-pop"><summary class="bh-quick"><span>${icon('upload')}</span>Из KNFS</summary><div class="bh-pop-list">${knfs.length ? knfs.map(f => `<button data-extra="bridge-send-knfs" data-id="${esc(f.id)}">${icon(f.type === 'image' ? 'photo' : 'note')}<span>${esc(f.name)}</span></button>`).join('') : '<p>В KNFS нет текстов и изображений</p>'}</div></details>
    ${action(`data-extra="bridge-tab" data-id="${w.tab === 'clipboard' ? 'shared' : 'clipboard'}" aria-pressed="${w.tab === 'clipboard'}"`, 'clipboard', 'Буфер', w.tab === 'clipboard' ? 'on' : '')}
    ${action('data-extra="bridge-native-folder"', 'external', 'Проводник')}
  </div>`;
}
function sharedCard(w) {
  const parent = (w.path || '').split('/').slice(0, -1).join('/');
  const rows = w.files.length ? w.files.map(f => `<div class="bh-item"><span class="bh-ico ${tint(f.type)}">${icon(glyph(f.type))}</span>${f.type === 'folder' ? `<button class="bh-text bh-open" data-extra="bridge-nav" data-id="${esc(f.path)}"><b>${esc(f.name)}</b><small>Папка</small></button>${icon('chevron', 'bh-chevron')}` : `<span class="bh-text"><b>${esc(f.name)}</b><small>${size(f.size)}</small></span>${f.knfs ? `<button class="bh-mini" data-extra="bridge-import" data-id="${esc(f.path)}" aria-label="Забрать ${esc(f.name)} в KNFS" title="Забрать в KNFS">${icon('download')}</button>` : ''}<button class="bh-mini" data-extra="bridge-native-file" data-id="${esc(f.path)}" aria-label="Открыть ${esc(f.name)} в Windows" title="Открыть в Windows">${icon('external')}</button>`}</div>`).join('') : `<p class="bh-empty">${icon('orb')}<span>Пока пусто. Перетащите файл на шар —<br>он появится здесь.</span></p>`;
  return `<section class="bh-group"><header class="bh-group-head">${w.path ? `<button class="bh-mini" data-extra="bridge-nav" data-id="${esc(parent)}" aria-label="На папку выше">${icon('back')}</button>` : ''}<h3><button data-extra="bridge-nav" data-id="">Karrenta Shared</button>${w.path ? `<span> / ${esc(w.path)}</span>` : ''}</h3><button class="bh-link" data-extra="bridge-mkdir">${icon('plus')}Папка</button></header><div class="bh-card">${rows}</div></section>`;
}
const clipboardCard = w => `<section class="bh-group"><header class="bh-group-head"><h3>Буфер обмена Windows</h3></header><div class="bh-card bh-card-pad"><textarea class="bh-clip" data-extra-field="clipboard" aria-label="Текст буфера обмена Windows" placeholder="Текст для Windows. Или перетащите выделенный текст на шар." maxlength="100000">${esc(w.clipboard)}</textarea><div class="bh-actions"><button class="bh-pill" data-extra="bridge-paste">${icon('download')}Взять из Windows</button><button class="bh-pill hot" data-extra="bridge-copy">${icon('upload')}Отправить</button></div></div></section>`;
const transfersCard = w => w.transfers.length ? `<section class="bh-group"><header class="bh-group-head"><h3>Передачи</h3>${w.transfers.some(t => t.status !== 'active') ? '<button class="bh-link" data-extra="bridge-clear">Очистить</button>' : ''}</header><div class="bh-card">${w.transfers.slice(0, 6).map(transferRow).join('')}</div></section>` : '';

export function renderWindowsView(api, w, opts = {}) {
  const design = api?.state?.settings?.design;
  if (['mosaic', 'material'].includes(design)) return renderWindowsModern(design, api, w, opts);
  const { local = true } = opts;
  const head = (title, sub, extra = '') => `<header class="bh-head"><div><h1>${title}</h1><p class="bh-sub">${sub}</p></div>${extra}</header>`;
  if (!local) return `<div class="bh-app">${head('Мост Windows', 'Работает в локальной KarrentaOS')}${stage(w, false, '')}<div class="bh-intro"><ol><li>Скачайте пакет и распакуйте.</li><li>Поставьте Node.js 22 или новее.</li><li>Запустите Start-Karrenta.cmd.</li></ol><div class="bh-actions center"><a class="bh-pill hot big" href="./downloads/karrenta-windows.zip" download>${icon('download')}Скачать для Windows</a><a class="bh-pill big" href="http://127.0.0.1:4173/" target="_blank" rel="noopener">Открыть локальную</a></div></div></div>`;
  if (!w.connected) return `<div class="bh-app">${head('Мост Windows', 'Не подключён')}${stage(w, false, '')}<div class="bh-intro"><h2>Перетащите — и оно уже в Windows</h2><p>Файлы, текст и ссылки на шар попадают на другую сторону. Флешки появляются рядом с ним.</p><button class="bh-pill hot big" data-extra="bridge-connect" ${w.busy ? 'disabled' : ''}>${icon('link')}${w.busy ? 'Подключение…' : 'Подключить'}</button>${w.error ? `<p class="bh-error" role="alert">${esc(w.error)}</p>` : ''}</div></div>`;
  const s = w.status || {}, active = w.transfers.filter(t => t.status === 'active').length;
  const note = w.noteId && api.state.notes.find(n => n.id === w.noteId);
  const caption = note ? `<div class="bh-note">${icon('note')}<span>«${esc(note.title || 'Без названия')}»</span><button class="bh-pill hot" data-extra="bridge-send-note">В Windows</button><button class="bh-mini" data-extra="bridge-note-dismiss" aria-label="Не отправлять">${icon('close')}</button></div>` : `<p class="bh-caption">${active ? `Передаётся: ${active}` : 'Перетащите сюда файл, текст или ссылку'}</p>`;
  const menu = `<details class="bh-pop bh-menu"><summary class="bh-mini bh-more" aria-label="Меню моста">${icon('more')}</summary><div class="bh-pop-list"><div class="bh-pop-head"><b>${esc(s.host || 'Windows')}</b><small>${windowsName(s.release)} · ${s.cpus || 0} потоков · свободно ${((s.freeMemory || 0) / 2 ** 30).toFixed(1)} из ${((s.totalMemory || 0) / 2 ** 30).toFixed(0)} ГБ</small></div>${[['notepad', 'note', 'Блокнот'], ['calculator', 'calc', 'Калькулятор'], ['explorer', 'folder', 'Проводник'], ['settings', 'settings', 'Параметры']].map(([id, g, text]) => `<button data-extra="bridge-open" data-id="${id}" ${s.platform !== 'win32' ? 'disabled' : ''}>${icon(g)}<span>${text}</span><small>Windows</small></button>`).join('')}<hr><button data-extra="bridge-orb">${icon('orb')}<span>${api.state.settings.bridgeOrb?.enabled !== false ? 'Скрыть мини-шар' : 'Показывать мини-шар'}</span></button><button data-extra="bridge-disconnect">${icon('power')}<span>Отключить мост</span></button></div></details>`;
  const sub = w.reconnecting ? '<i class="bh-dot warn"></i>Переподключение…' : `<i class="bh-dot"></i>${esc(s.host || 'Windows')} · ${windowsName(s.release)}`;
  return `<div class="bh-app">
    ${head('Мост Windows', sub, menu)}
    ${stage(w, true, caption)}
    <div class="bh-body">
      ${quickActions(api, w)}
      ${w.error ? `<p class="bh-error" role="alert">${esc(w.error)}</p>` : ''}
      ${w.tab === 'clipboard' ? clipboardCard(w) : ''}
      ${transfersCard(w)}
      ${sharedCard(w)}
    </div>
  </div>`;
}
