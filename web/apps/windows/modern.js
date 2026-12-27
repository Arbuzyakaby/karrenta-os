import { icon, esc } from '../../ui/icons.js';

const size = bytes => bytes >= 2 ** 40 ? (bytes / 2 ** 40).toFixed(1) + ' ТБ' : bytes >= 2 ** 30 ? (bytes / 2 ** 30).toFixed(bytes >= 100 * 2 ** 30 ? 0 : 1) + ' ГБ' : bytes >= 2 ** 20 ? (bytes / 2 ** 20).toFixed(1) + ' МБ' : Math.max(1, Math.ceil(bytes / 1024)) + ' КБ';
const glyph = type => type === 'folder' ? 'folder' : type?.startsWith('image/') ? 'photo' : type?.startsWith('audio/') ? 'music' : type?.startsWith('video/') ? 'play' : type?.startsWith('text/') ? 'note' : 'file';
const tint = type => type === 'folder' ? 'blue' : type?.startsWith('image/') ? 'green' : type?.startsWith('audio/') ? 'pink' : type?.startsWith('video/') ? 'orange' : type?.startsWith('text/') ? 'cyan' : 'grey';
const windowsName = release => { const build = Number(String(release || '').split('.')[2]); return build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Windows'; };
const driveIcon = d => d.kind === 'removable' ? 'usb' : d.kind === 'network' ? 'netdrive' : d.kind === 'optical' ? 'disc' : d.system ? 'sysdrive' : 'drive';
const columns = list => { const shown = list.slice(0, 6); return [shown.filter((_, i) => i % 2 === 0), shown.filter((_, i) => i % 2 === 1)]; };

export function renderWindowsModern(design, api, w, { local = true } = {}) {
  const isMos = design === 'mosaic';
  const p = isMos ? 'mos-brg' : 'knt-brg';
  const rootCls = isMos ? 'mos-bridge' : 'knt-bridge';

  const devices = list => columns(list).flatMap((column, side) => column.map((d, k) => {
    const removable = d.kind === 'removable';
    const used = d.total ? Math.round((1 - d.free / d.total) * 100) : 0;
    const name = d.label || (removable ? 'Флешка' : d.system ? 'Windows' : 'Диск');
    return `<button type="button" class="bh-planet ${p}-planet ${side ? 'right' : 'left'} ${removable ? 'removable' : esc(d.kind || '')} ${used > 90 ? 'full' : ''}" style="--dy:${k - (column.length - 1) / 2};--used:${used}" data-extra="bridge-drive" data-id="${esc(d.drive)}" ${removable ? `data-bh-drop="device" data-drive="${esc(d.drive)}"` : ''} aria-label="${removable ? 'Флешка' : 'Диск'} ${esc(d.drive)}: ${esc(name)}, свободно ${size(d.free)}${removable ? '. Перетащите файл, чтобы скопировать' : ''}" title="${removable ? 'Перетащите файл — он скопируется на флешку' : 'Открыть в Проводнике'}"><span class="bh-sphere ${p}-sphere">${icon(driveIcon(d))}</span><span class="bh-name"><b>${esc(name)}</b> <em>${esc(d.drive)}:</em></span><span class="bh-free">${size(d.free)}</span></button>`;
  })).join('');

  const stage = (awake, overlay) => `<div class="bh-space ${p}-stage ${awake ? 'awake' : 'asleep'}" style="--rows:${awake ? Math.max(1, ...columns(w.devices || []).map(c => c.length)) : 1}" ${awake ? 'data-bh-drop="shared"' : ''}><canvas class="bh-canvas" data-bh-canvas="${awake ? 'awake' : 'sleep'}" aria-hidden="true"></canvas>${awake ? devices(w.devices || []) : ''}${overlay}</div>`;

  const head = (title, sub, statusCls = '', extra = '') => `<header class="${p}-head"><div class="${p}-head-title"><h1>${title}</h1><p class="${p}-sub ${statusCls}">${sub}</p></div>${extra}</header>`;

  if (!local) {
    return `<div class="bh-app ${rootCls}">
      ${head('Мост Windows', 'Работает в локальной KarrentaOS', 'off')}
      ${stage(false, '')}
      <div class="${p}-intro">
        <ol>
          <li>Скачайте пакет и распакуйте.</li>
          <li>Поставьте Node.js 22 или новее.</li>
          <li>Запустите Start-Karrenta.cmd.</li>
        </ol>
        <div class="${p}-actions center">
          <a class="${p}-btn-primary" href="./downloads/karrenta-windows.zip" download>${icon('download')}<span>Скачать для Windows</span></a>
          <a class="${p}-btn-soft" href="http://127.0.0.1:4173/" target="_blank" rel="noopener">Открыть локальную</a>
        </div>
      </div>
    </div>`;
  }

  if (!w.connected) {
    return `<div class="bh-app ${rootCls}">
      ${head('Мост Windows', 'Не подключён', 'off')}
      ${stage(false, '')}
      <div class="${p}-intro">
        <h2>Перетащите — и оно уже в Windows</h2>
        <p>Файлы, текст и ссылки на шар попадают на другую сторону. Флешки появляются рядом с ним.</p>
        <button type="button" class="${p}-btn-primary" data-extra="bridge-connect" ${w.busy ? 'disabled' : ''}>${icon('link')}<span>${w.busy ? 'Подключение…' : 'Подключить'}</span></button>
        ${w.error ? `<p class="${p}-error" role="alert">${esc(w.error)}</p>` : ''}
      </div>
    </div>`;
  }

  const s = w.status || {};
  const active = w.transfers.filter(t => t.status === 'active').length;
  const note = w.noteId && api.state.notes.find(n => n.id === w.noteId);
  const caption = note
    ? `<div class="${p}-note">${icon('note')}<span>«${esc(note.title || 'Без названия')}»</span><button type="button" class="${p}-btn-primary sm" data-extra="bridge-send-note">В Windows</button><button type="button" class="${p}-mini" data-extra="bridge-note-dismiss" aria-label="Не отправлять">${icon('close')}</button></div>`
    : `<p class="bh-caption ${p}-caption">${active ? `Передаётся: ${active}` : 'Перетащите сюда файл, текст или ссылку'}</p>`;

  const menu = `<details class="bh-pop ${p}-pop bh-menu"><summary class="${p}-more" aria-label="Меню моста">${icon('more')}</summary><div class="bh-pop-list ${p}-pop-list"><div class="${p}-pop-head"><b>${esc(s.host || 'Windows')}</b><small>${windowsName(s.release)} · ${s.cpus || 0} потоков · свободно ${((s.freeMemory || 0) / 2 ** 30).toFixed(1)} из ${((s.totalMemory || 0) / 2 ** 30).toFixed(0)} ГБ</small></div>${[['notepad', 'note', 'Блокнот'], ['calculator', 'calc', 'Калькулятор'], ['explorer', 'folder', 'Проводник'], ['settings', 'settings', 'Параметры']].map(([id, g, text]) => `<button type="button" data-extra="bridge-open" data-id="${id}" ${s.platform !== 'win32' ? 'disabled' : ''}>${icon(g)}<span>${text}</span><small>Windows</small></button>`).join('')}<hr><button type="button" data-extra="bridge-orb">${icon('orb')}<span>${api.state.settings.bridgeOrb?.enabled !== false ? 'Скрыть мини-шар' : 'Показывать мини-шар'}</span></button><button type="button" data-extra="bridge-disconnect">${icon('power')}<span>Отключить мост</span></button></div></details>`;

  const knfs = api.state.files.filter(f => !f.deleted && ['text', 'image'].includes(f.type)).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 40);
  const quicks = `<div class="${p}-quicks">
    <button type="button" class="${p}-quick t0" data-extra="bridge-pick">${icon('plus')}<span>С компьютера</span></button>
    <details class="bh-pop ${p}-pop ${p}-quick-pop"><summary class="${p}-quick t1">${icon('upload')}<span>Из KNFS</span></summary><div class="bh-pop-list ${p}-pop-list">${knfs.length ? knfs.map(f => `<button type="button" data-extra="bridge-send-knfs" data-id="${esc(f.id)}">${icon(f.type === 'image' ? 'photo' : 'note')}<span>${esc(f.name)}</span></button>`).join('') : '<p>В KNFS нет текстов и изображений</p>'}</div></details>
    <button type="button" class="${p}-quick t2 ${w.tab === 'clipboard' ? 'on' : ''}" data-extra="bridge-tab" data-id="${w.tab === 'clipboard' ? 'shared' : 'clipboard'}" aria-pressed="${w.tab === 'clipboard'}">${icon('clipboard')}<span>Буфер</span></button>
    <button type="button" class="${p}-quick t3" data-extra="bridge-native-folder">${icon('external')}<span>Проводник</span></button>
  </div>`;

  const transferRow = t => {
    const pct = t.size ? Math.round((t.loaded / t.size) * 100) : 100;
    const state = {
      active: `${pct}%${t.speed ? ' · ' + size(t.speed) + '/с' : ''}`,
      done: t.saved && t.saved !== t.name ? `сохранён как «${esc(t.saved)}»` : 'готово',
      error: esc(t.error || 'ошибка'),
      cancelled: 'отменено',
    }[t.status];
    const color = { active: 'blue', done: 'green', error: 'red', cancelled: 'grey' }[t.status];
    return `<div class="${p}-item ${p}-transfer ${esc(t.status)}" data-transfer="${esc(t.id)}"><span class="${p}-ico ${color}">${icon(t.status === 'done' ? 'check' : t.status === 'active' ? 'upload' : 'close')}</span><span class="${p}-text"><b>${esc(t.name)}</b><small>${esc(t.to)} · ${size(t.size)} · ${state}</small></span>${t.status === 'active' ? `<button type="button" class="${p}-mini" data-extra="bridge-cancel" data-id="${esc(t.id)}" aria-label="Отменить передачу ${esc(t.name)}">${icon('close')}</button>` : ''}<i class="${p}-bar" style="--p:${t.status === 'done' ? 100 : pct}%"></i></div>`;
  };

  const transfersCard = w.transfers.length
    ? `<section class="${p}-group"><header class="${p}-group-head"><h3>Передачи</h3>${w.transfers.some(t => t.status !== 'active') ? `<button type="button" class="${p}-link" data-extra="bridge-clear">Очистить</button>` : ''}</header><div class="${p}-card">${w.transfers.slice(0, 6).map(transferRow).join('')}</div></section>`
    : '';

  const clipboardCard = w.tab === 'clipboard'
    ? `<section class="${p}-group"><header class="${p}-group-head"><h3>Буфер обмена Windows</h3></header><div class="${p}-card pad"><textarea class="${p}-clip" data-extra-field="clipboard" aria-label="Текст буфера обмена Windows" placeholder="Текст для Windows. Или перетащите выделенный текст на шар." maxlength="100000">${esc(w.clipboard)}</textarea><div class="${p}-actions"><button type="button" class="${p}-btn-soft" data-extra="bridge-paste">${icon('download')}<span>Взять из Windows</span></button><button type="button" class="${p}-btn-primary" data-extra="bridge-copy">${icon('upload')}<span>Отправить</span></button></div></div></section>`
    : '';

  const parent = (w.path || '').split('/').slice(0, -1).join('/');
  const rows = w.files.length
    ? w.files.map(f => `<div class="${p}-item"><span class="${p}-ico ${tint(f.type)}">${icon(glyph(f.type))}</span>${f.type === 'folder' ? `<button type="button" class="${p}-text ${p}-open" data-extra="bridge-nav" data-id="${esc(f.path)}"><b>${esc(f.name)}</b><small>Папка</small></button>${icon('chevron', `${p}-chev`)}` : `<span class="${p}-text"><b>${esc(f.name)}</b><small>${size(f.size)}</small></span>${f.knfs ? `<button type="button" class="${p}-mini" data-extra="bridge-import" data-id="${esc(f.path)}" aria-label="Забрать ${esc(f.name)} в KNFS" title="Забрать в KNFS">${icon('download')}</button>` : ''}<button type="button" class="${p}-mini" data-extra="bridge-native-file" data-id="${esc(f.path)}" aria-label="Открыть ${esc(f.name)} в Windows" title="Открыть в Windows">${icon('external')}</button>`}</div>`).join('')
    : `<p class="${p}-empty">${icon('orb')}<span>Пока пусто. Перетащите файл на шар — он появится здесь.</span></p>`;

  const sharedCard = `<section class="${p}-group"><header class="${p}-group-head">${w.path ? `<button type="button" class="${p}-mini" data-extra="bridge-nav" data-id="${esc(parent)}" aria-label="На папку выше">${icon('back')}</button>` : ''}<h3><button type="button" data-extra="bridge-nav" data-id="">Karrenta Shared</button>${w.path ? `<span> / ${esc(w.path)}</span>` : ''}</h3><button type="button" class="${p}-link" data-extra="bridge-mkdir">${icon('plus')}<span>Папка</span></button></header><div class="${p}-card">${rows}</div></section>`;

  const sub = w.reconnecting
    ? `<i class="${p}-dot warn"></i>Переподключение…`
    : `<i class="${p}-dot"></i>${esc(s.host || 'Windows')} · ${windowsName(s.release)}`;

  return `<div class="bh-app ${rootCls}">
    ${head('Мост Windows', sub, w.reconnecting ? 'warn' : 'on', menu)}
    ${stage(true, caption)}
    <div class="${p}-body">
      ${quicks}
      ${w.error ? `<p class="${p}-error" role="alert">${esc(w.error)}</p>` : ''}
      ${clipboardCard}
      ${transfersCard}
      ${sharedCard}
    </div>
  </div>`;
}
