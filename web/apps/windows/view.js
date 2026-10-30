import { icon, esc } from '../../ui/icons.js';

// Мост Windows 3.7 — окно-космос с чёрной дырой. Всё, что в неё бросили, уходит на другую сторону:
// файлы KNFS и текст — в Windows, файлы из Проводника — в KNFS, на флешку на орбите — прямо на флешку.
const size = bytes => bytes >= 2 ** 30 ? (bytes / 2 ** 30).toFixed(1) + ' ГБ' : bytes >= 2 ** 20 ? (bytes / 2 ** 20).toFixed(1) + ' МБ' : Math.max(1, Math.ceil(bytes / 1024)) + ' КБ';
const glyph = type => type === 'folder' ? 'folder' : type?.startsWith('image/') ? 'photo' : type?.startsWith('audio/') ? 'music' : type?.startsWith('video/') ? 'play' : type?.startsWith('text/') ? 'note' : 'file';
const windowsName = release => { const build = Number(String(release || '').split('.')[2]); return build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Windows'; };

// Диски — планеты на орбите вокруг дыры, по бокам: сверху статус, снизу подсказка. Съёмные (тёплые) принимают файлы, локальные открываются.
function planets(devices) {
  const list = devices.slice(0, 6);
  return list.map((d, i) => {
    const deg = [200, 340, 152, 28, 232, 308][i], a = deg * Math.PI / 180;
    const x = 50 + Math.cos(a) * 41, y = 50 + Math.sin(a) * 31;
    const used = d.total ? Math.round((1 - d.free / d.total) * 100) : 0, removable = d.kind === 'removable';
    const name = d.label || (removable ? 'Флешка' : 'Локальный диск');
    return `<button class="bh-planet ${removable ? 'removable' : 'fixed'}" style="--x:${x.toFixed(1)}%;--y:${y.toFixed(1)}%;--i:${i};--used:${used}" data-extra="bridge-drive" data-id="${d.drive}" ${removable ? `data-bh-drop="device" data-drive="${d.drive}"` : ''} aria-label="${removable ? 'Флешка' : 'Диск'} ${d.drive}: ${esc(name)}, свободно ${size(d.free)}${removable ? '. Бросьте файл, чтобы скопировать' : ''}"><span class="bh-sphere">${d.drive}</span><span class="bh-tag"><b>${esc(name)}</b><small>${size(d.free)} свободно${removable ? ' · бросьте файл' : ''}</small></span></button>`;
  }).join('');
}
const space = (w, awake, overlay) => `<div class="bh-space ${awake ? 'awake' : 'asleep'}" ${awake ? 'data-bh-drop="shared"' : ''}><canvas class="bh-canvas" data-bh-canvas="${awake ? 'awake' : 'sleep'}" aria-hidden="true"></canvas>${awake && w.devices?.length ? `<svg class="bh-orbit" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><ellipse cx="50" cy="50" rx="41" ry="31"/></svg>${planets(w.devices)}` : ''}${overlay}</div>`;

function transferRow(t) {
  const pct = t.size ? Math.round(t.loaded / t.size * 100) : 100;
  const state = { active: `${pct}%${t.speed ? ' · ' + size(t.speed) + '/с' : ''}`, done: t.saved && t.saved !== t.name ? `сохранён как «${esc(t.saved)}»` : 'готово', error: esc(t.error || 'ошибка'), cancelled: 'отменено' }[t.status];
  return `<div class="bh-item bh-transfer ${t.status}" data-transfer="${t.id}"><span class="bh-ico">${icon(t.status === 'done' ? 'check' : t.status === 'active' ? 'upload' : 'close')}</span><span class="bh-text"><b>${esc(t.name)}</b><small>${esc(t.to)} · ${size(t.size)} · ${state}</small></span>${t.status === 'active' ? `<button class="bh-mini" data-extra="bridge-cancel" data-id="${t.id}" aria-label="Отменить передачу ${esc(t.name)}">${icon('close')}</button>` : ''}<i class="bh-bar" style="--p:${t.status === 'done' ? 100 : pct}%"></i></div>`;
}
function sharedTab(api, w) {
  const parent = (w.path || '').split('/').slice(0, -1).join('/');
  const knfs = api.state.files.filter(f => !f.deleted && ['text', 'image'].includes(f.type)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 40);
  const rows = w.files.length ? w.files.map(f => `<div class="bh-item"><span class="bh-ico">${icon(glyph(f.type))}</span>${f.type === 'folder' ? `<button class="bh-text bh-open" data-extra="bridge-nav" data-id="${esc(f.path)}"><b>${esc(f.name)}</b><small>Папка</small></button>` : `<span class="bh-text"><b>${esc(f.name)}</b><small>${size(f.size)}</small></span>${f.knfs ? `<button class="bh-mini" data-extra="bridge-import" data-id="${esc(f.path)}" aria-label="Забрать ${esc(f.name)} в KNFS" title="Забрать в KNFS">${icon('download')}</button>` : ''}<button class="bh-mini" data-extra="bridge-native-file" data-id="${esc(f.path)}" aria-label="Открыть ${esc(f.name)} в Windows" title="Открыть в Windows">${icon('external')}</button>`}</div>`).join('') : `<p class="bh-empty">${icon('blackhole')}<span>Здесь пока пусто.<br>Бросьте в дыру файл — он окажется здесь.</span></p>`;
  return `<div class="bh-bar-row"><nav class="bh-crumbs" aria-label="Путь в общей папке">${w.path ? `<button class="bh-mini" data-extra="bridge-nav" data-id="${esc(parent)}" aria-label="На папку выше">${icon('back')}</button>` : ''}<button data-extra="bridge-nav" data-id="">Karrenta Shared</button>${w.path ? `<span>/ ${esc(w.path)}</span>` : ''}</nav>
      <details class="bh-pop"><summary class="bh-pill" aria-label="Отправить файл KNFS">${icon('upload')}Из KNFS</summary><div class="bh-pop-list">${knfs.length ? knfs.map(f => `<button data-extra="bridge-send-knfs" data-id="${esc(f.id)}">${icon(f.type === 'image' ? 'photo' : 'note')}<span>${esc(f.name)}</span></button>`).join('') : '<p>В KNFS нет текстов и изображений</p>'}</div></details>
      <button class="bh-mini" data-extra="bridge-pick" aria-label="Отправить файлы с компьютера" title="Файлы с компьютера">${icon('plus')}</button><button class="bh-mini" data-extra="bridge-mkdir" aria-label="Новая папка" title="Новая папка">${icon('folder')}</button><button class="bh-mini" data-extra="bridge-native-folder" aria-label="Открыть в Проводнике" title="Открыть в Проводнике">${icon('external')}</button></div>
    <div class="bh-list">${rows}</div>`;
}
const clipboardTab = w => `<textarea class="bh-clip" data-extra-field="clipboard" aria-label="Текст буфера обмена Windows" placeholder="Текст для Windows. Или просто бросьте выделенный текст в дыру." maxlength="100000">${esc(w.clipboard)}</textarea><div class="bh-actions"><button class="bh-pill" data-extra="bridge-paste">${icon('download')}Взять из Windows</button><button class="bh-pill hot" data-extra="bridge-copy">${icon('upload')}Отправить в Windows</button></div>`;
const transfersTab = w => w.transfers.length ? `<div class="bh-list">${w.transfers.map(transferRow).join('')}</div>${w.transfers.some(t => t.status !== 'active') ? '<div class="bh-actions"><button class="bh-pill" data-extra="bridge-clear">Очистить готовые</button></div>' : ''}` : `<p class="bh-empty">${icon('upload')}<span>Передач пока не было.<br>Файлы, текст и ссылки — просто в дыру.</span></p>`;

export function renderWindowsView(api, w, { local = true } = {}) {
  if (!local) return `<div class="bh-app">${space(w, false, `<div class="bh-intro"><span class="bh-kicker">Мост Windows</span><h2>Спит без Windows</h2><p>Он просыпается в локальной KarrentaOS на вашем компьютере.</p><ol><li>Скачайте пакет и распакуйте.</li><li>Поставьте Node.js 22+.</li><li>Запустите Start-Karrenta.cmd.</li></ol><div class="bh-actions center"><a class="bh-pill hot" href="./downloads/karrenta-windows.zip" download>${icon('download')}Скачать для Windows</a><a class="bh-pill" href="http://127.0.0.1:4173/" target="_blank" rel="noopener">Открыть локальную</a></div></div>`)}</div>`;
  if (!w.connected) return `<div class="bh-app">${space(w, false, `<div class="bh-intro"><span class="bh-kicker">Мост Windows</span><h2>Бросьте — и оно на той стороне</h2><p>Файлы, текст и ссылки в чёрную дыру — и они в Windows. Флешки встают на орбиту.</p><button class="bh-pill hot big" data-extra="bridge-connect" ${w.busy ? 'disabled' : ''}>${icon('blackhole')}${w.busy ? 'Пробуждение…' : 'Разбудить мост'}</button>${w.error ? `<p class="bh-error" role="alert">${esc(w.error)}</p>` : ''}</div>`)}</div>`;
  const s = w.status || {}, active = w.transfers.filter(t => t.status === 'active').length;
  const note = w.noteId && api.state.notes.find(n => n.id === w.noteId);
  const caption = note ? `<div class="bh-note">${icon('note')}<span>«${esc(note.title || 'Без названия')}»</span><button class="bh-pill hot" data-extra="bridge-send-note">В Windows</button><button class="bh-mini" data-extra="bridge-note-dismiss" aria-label="Не отправлять">${icon('close')}</button></div>` : `<p class="bh-caption">${active ? `Передаётся ${active}…` : 'Бросьте файл, текст или ссылку'}</p>`;
  const menu = `<details class="bh-pop bh-menu"><summary class="bh-mini" aria-label="Меню моста">${icon('more')}</summary><div class="bh-pop-list"><div class="bh-pop-head"><b>${esc(s.host || 'Windows')}</b><small>${windowsName(s.release)} · ${s.cpus || 0} потоков · ${((s.freeMemory || 0) / 2 ** 30).toFixed(1)} из ${((s.totalMemory || 0) / 2 ** 30).toFixed(0)} ГБ свободно</small></div>${[['notepad', 'note', 'Блокнот'], ['calculator', 'calc', 'Калькулятор'], ['explorer', 'folder', 'Проводник'], ['settings', 'settings', 'Параметры']].map(([id, g, text]) => `<button data-extra="bridge-open" data-id="${id}" ${s.platform !== 'win32' ? 'disabled' : ''}>${icon(g)}<span>${text}</span><small>Windows</small></button>`).join('')}<hr><button data-extra="bridge-orb">${icon('blackhole')}<span>${api.state.settings.bridgeOrb?.enabled !== false ? 'Скрыть мини-дыру' : 'Показывать мини-дыру'}</span></button><button data-extra="bridge-disconnect">${icon('power')}<span>Усыпить мост</span></button></div></details>`;
  const tabs = [['shared', 'Папка'], ['clipboard', 'Буфер'], ['transfers', 'Передачи']], tab = w.tab || 'shared', index = tabs.findIndex(([id]) => id === tab);
  return `<div class="bh-app">
    ${space(w, true, `<div class="bh-top"><span class="bh-status ${w.reconnecting ? 'warn' : ''}"><i></i>${w.reconnecting ? 'Переподключение…' : `${esc(s.host || 'Windows')}<small>${windowsName(s.release)}</small>`}</span>${menu}</div>${caption}`)}
    <section class="bh-sheet">
      <div class="bh-seg" role="tablist" style="--i:${index}">${tabs.map(([id, label]) => `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'selected' : ''}" data-extra="bridge-tab" data-id="${id}">${label}${id === 'transfers' && active ? `<em>${active}</em>` : ''}</button>`).join('')}</div>
      <div class="bh-panel" data-view="${tab}">${tab === 'clipboard' ? clipboardTab(w) : tab === 'transfers' ? transfersTab(w) : sharedTab(api, w)}</div>
      ${w.error ? `<p class="bh-error" role="alert">${esc(w.error)}</p>` : ''}
    </section>
  </div>`;
}
