import { esc, icon } from '../ui/icons.js';
import { formatDateLocale } from '../core/i18n.js';

const SUGGESTION_TONES = ['t0', 't1', 't2', 't3'];

export function renderAgentModern(design, ctx) {
  const isMos = design === 'mosaic';
  const p = isMos ? 'mos-ag' : 'knt-ag';
  const rootCls = isMos ? 'mos-agent' : 'knt-agent';
  const {
    a, s, chat, cfg, prefs, selected, current, lastUser, memory, locked,
    modelLabel, pending, plural, agentMarkdown, agentLabels, agentToolIcon,
    agentContext, accessLabel, agentLimit, suggestions,
  } = ctx;

  const chats = s.chats.map(c => {
    const active = c.id === chat.id;
    const date = formatDateLocale(new Date(c.updated), { day: 'numeric', month: 'short' });
    return `<div class="${p}-chat-row ${active ? 'selected' : ''}"><button type="button" data-extra="agent-open-chat" data-id="${esc(c.id)}" aria-current="${active ? 'true' : 'false'}"><b>${esc(c.title)}</b><small>${esc(date)}</small></button><button type="button" class="${p}-chat-del" data-extra="agent-delete-chat" data-id="${esc(c.id)}" aria-label="Удалить чат ${esc(c.title)}">${icon('close')}</button></div>`;
  }).join('');

  const actionRow = m => `<li class="${p}-step ${m.ok ? '' : 'failed'}"><span class="${p}-step-ico">${icon(m.ok ? agentToolIcon(m.tool || '') : 'close')}</span><span class="${p}-step-text">${esc(m.text)}</span>${m.fileId ? `<button type="button" class="${p}-step-open" data-open-file="${esc(m.fileId)}" aria-label="Открыть файл">${icon('external')}</button>` : ''}</li>`;
  const live = a.busy && a.operation && !a.stream
    ? `<li class="${p}-step running"><span class="${p}-step-ico"><i class="${p}-spin"></i></span><span class="${p}-step-text">${esc(agentLabels[a.operation] || a.operation)}…</span></li>`
    : '';
  const group = (list, last) => {
    const failed = list.filter(m => !m.ok).length;
    const running = last && a.busy;
    return `<details class="${p}-activity ${failed ? 'has-failed' : ''}" ${running ? 'open' : ''}><summary><span class="${p}-act-ico">${running ? `<i class="${p}-spin"></i>` : icon('check')}</span><span>${running ? 'Выполняю' : 'Выполнено'} · ${list.length} ${plural(list.length)}${failed ? ` · ${failed} с ошибкой` : ''}</span>${icon('chevron', `${p}-chev`)}</summary><ul>${list.map(actionRow).join('')}${last ? live : ''}</ul></details>`;
  };

  let logHtml = '';
  let buffer = [];
  const flush = last => {
    if (buffer.length && prefs.showActions) logHtml += group(buffer, last);
    buffer = [];
  };

  chat.log.forEach((m, i) => {
    if (m.role === 'action') { buffer.push(m); return; }
    flush(false);
    if (m.role === 'note') {
      logHtml += `<div class="${p}-note-wrap"><p class="${p}-note">${esc(m.text)}</p>${m.more && i === chat.log.length - 1 && !a.busy ? `<button type="button" class="${p}-continue" data-extra="agent-suggest" data-id="Продолжай с того места, где остановился.">${icon('play')}<span>Продолжить</span></button>` : ''}</div>`;
      return;
    }
    if (m.role === 'user') {
      logHtml += `<div class="${p}-msg user"><div class="${p}-msg-body"><p>${esc(m.text)}</p>${(m.attachments || []).length ? `<div class="${p}-msg-atts">${m.attachments.map(f => `<button type="button" class="${p}-att" data-open-file="${esc(f.id)}">${icon('file')}<span>${esc(f.name)}</span></button>`).join('')}</div>` : ''}</div>${i === lastUser && !a.busy ? `<div class="${p}-msg-tools"><button type="button" class="${p}-tool" data-extra="agent-edit" aria-label="Изменить сообщение">${icon('pencil')}<span>Изменить</span></button></div>` : ''}</div>`;
      return;
    }
    const retry = i === chat.log.length - 1 && i > lastUser && !a.busy
      ? `<button type="button" class="${p}-tool" data-extra="agent-retry">${icon('refresh')}<span>Заново</span></button>`
      : '';
    logHtml += `<div class="${p}-msg assistant"><span class="${p}-avatar" aria-hidden="true">k.</span><div class="${p}-msg-col"><div class="${p}-msg-body">${agentMarkdown(m.text)}</div><div class="${p}-msg-tools"><button type="button" class="${p}-tool" data-extra="agent-copy" data-id="${i}">${icon('clipboard')}<span>Копировать</span></button>${retry}</div></div></div>`;
  });
  if (buffer.length && prefs.showActions) logHtml += group(buffer, true);
  else if (live) logHtml += `<details class="${p}-activity" open><summary><span class="${p}-act-ico"><i class="${p}-spin"></i></span><span>Выполняю</span>${icon('chevron', `${p}-chev`)}</summary><ul>${live}</ul></details>`;

  const stream = a.stream
    ? `<div class="${p}-msg assistant streaming"><span class="${p}-avatar" aria-hidden="true">k.</span><div class="${p}-msg-col"><div class="${p}-msg-body" data-agent-stream>${a.stream.text ? agentMarkdown(a.stream.text) + '<span class="agent-caret"></span>' : `<p class="${p}-stream-status"><i class="${p}-spin"></i><span data-agent-stream-status>${esc(a.stream.status || 'Думает…')}</span></p>`}</div>${a.stream.text && a.stream.status ? `<small class="${p}-stream-meta" data-agent-stream-status>${esc(a.stream.status)}</small>` : ''}</div></div>`
    : '';

  const planDone = chat.plan?.length ? chat.plan.filter(x => x.status === 'done').length : 0;
  const planPct = chat.plan?.length ? Math.round((planDone / chat.plan.length) * 100) : 0;
  const plan = chat.plan?.length
    ? `<section class="${p}-plan ${a.planCollapsed ? 'collapsed' : ''}" aria-label="План задачи">
        <button type="button" class="${p}-plan-head" data-extra="agent-plan-toggle" aria-expanded="${!a.planCollapsed}">
          <span class="${p}-plan-badge">${planDone}/${chat.plan.length}</span>
          <b>План выполнения</b>
          <span class="${p}-plan-track" aria-hidden="true"><i style="width:${planPct}%"></i></span>
          ${icon('chevron', `${p}-chev`)}
        </button>
        ${a.planCollapsed ? '' : `<ol>${chat.plan.map(x => `<li class="${esc(x.status)}"><span class="${p}-plan-mark">${x.status === 'done' ? icon('check') : x.status === 'active' ? `<i class="${p}-spin"></i>` : x.status === 'failed' ? icon('close') : ''}</span><span>${esc(x.title)}${x.substeps?.length ? `<ul class="${p}-sub">${x.substeps.map(y => `<li class="${esc(y.status)}">${y.status === 'done' ? '✓ ' : y.status === 'failed' ? '✕ ' : y.status === 'active' ? '› ' : '· '}${esc(y.title)}</li>`).join('')}</ul>` : ''}</span></li>`).join('')}</ol>`}
      </section>`
    : '';

  const memoryPanel = a.memoryOpen
    ? `<section class="${p}-memory" aria-label="Память агента">
        <header>
          <span class="${p}-mem-title">${icon('brain')}<b>Память агента</b></span>
          <span class="${p}-mem-count">${memory.length} / 40</span>
          <button type="button" class="${p}-icon-btn" data-extra="agent-memory-toggle" aria-label="Закрыть память">${icon('close')}</button>
        </header>
        ${memory.length ? `<ul>${memory.map(m => `<li><span>${esc(m.text)}</span><button type="button" class="${p}-icon-btn" data-extra="agent-memory-forget" data-id="${esc(m.id)}" aria-label="Забыть">${icon('trash')}</button></li>`).join('')}</ul>` : '<p>Пока пусто. Скажите агенту «запомни, что…» — и он будет помнить это во всех чатах.</p>'}
      </section>`
    : '';

  const empty = isMos
    ? `<div class="mos-ag-empty">
        <div class="mos-ag-hero">
          <span class="mos-ag-emblem" aria-hidden="true">k.</span>
          <div>
            <h1>Чем помочь?</h1>
            <p>Работает с файлами, заметками, задачами, календарём, браузером, музыкой и настройками KarrentaOS.</p>
          </div>
        </div>
        <div class="mos-ag-tiles">
          ${suggestions.map(([ico, text], i) => `<button type="button" class="mos-ag-tile ${SUGGESTION_TONES[i % 4]}" data-extra="agent-suggest" data-id="${esc(text)}">${icon(ico)}<span>${esc(text)}</span></button>`).join('')}
        </div>
        <p class="mos-ag-hint">Команды: <code>/new</code> <code>/clear</code> <code>/memory</code> <code>/help</code></p>
      </div>`
    : `<div class="knt-ag-empty">
        <div class="knt-ag-welcome">
          <span class="knt-ag-emblem" aria-hidden="true">k.</span>
          <h1>Чем помочь?</h1>
          <p>Агент видит, что происходит в системе, работает с файлами, заметками, задачами, календарём, браузером, музыкой и настройками — и доводит дело до конца.</p>
          <div class="knt-ag-chips">
            ${suggestions.map(([ico, text]) => `<button type="button" class="knt-ag-chip" data-extra="agent-suggest" data-id="${esc(text)}">${icon(ico)}<span>${esc(text)}</span></button>`).join('')}
          </div>
          <p class="knt-ag-hint">Команды: <code>/new</code> <code>/clear</code> <code>/memory</code> <code>/help</code></p>
        </div>
      </div>`;

  const banner = cfg?.requiresAuth
    ? cfg.configured
      ? `<label class="${p}-banner"><span>Личный код доступа</span><input type="password" autocomplete="off" data-agent-access placeholder="Введите или замените код"></label>`
      : `<div class="${p}-banner">Публичный агент ожидает настройки доступа и бюджета.</div>`
    : cfg && !cfg.configured
      ? `<div class="${p}-banner">Задайте OPENROUTER_API_KEY в файле .env и перезапустите сервер.</div>`
      : '';

  const attached = a.attachments.map(id => {
    const f = ctx.files.find(file => file.id === id);
    return f ? `<button type="button" class="${p}-att is-draft" data-extra="agent-attach" data-id="${esc(id)}">${icon('file')}<span>${esc(f.name)}</span>${icon('close')}</button>` : '';
  }).join('');

  const attachPicker = a.attachOpen
    ? `<div class="${p}-attach-picker">
        <h3>Файлы KNFS · до 8 вложений</h3>
        <div class="${p}-attach-list">
          ${ctx.files.filter(f => !f.deleted && f.type !== 'folder').slice(0, 200).map(f => `<button type="button" class="${a.attachments.includes(f.id) ? 'selected' : ''}" data-extra="agent-attach" data-id="${esc(f.id)}">${icon('file')}<span><b>${esc(f.name)}</b><small>${esc(ctx.filePath(f.id))}</small></span>${a.attachments.includes(f.id) ? icon('check') : ''}</button>`).join('')}
        </div>
      </div>`
    : '';

  const approval = pending
    ? `<section class="${p}-approval" role="region" aria-label="Подтверждение действия">
        <h3>Разрешить действие?</h3>
        <p>${esc(agentLabels[pending.name] || pending.name)} · ${esc(pending.args.path || pending.args.id || pending.args.command || pending.args.title || '')}</p>
        ${pending.previous ? `<details><summary>Текущее содержимое</summary><pre>${esc(pending.previous)}</pre></details>` : ''}
        ${pending.args.text ? `<details open><summary>Новый текст</summary><pre>${esc(pending.args.text.slice(0, 1600))}</pre></details>` : ''}
        <div class="${p}-approval-actions">
          <button type="button" class="${p}-btn-primary" data-extra="agent-approve">Разрешить один раз</button>
          <button type="button" class="${p}-btn-soft" data-extra="agent-deny">Отказать</button>
        </div>
      </section>`
    : '';

  const providers = [...new Set((cfg?.models || []).map(m => m.provider))];
  const picker = a.pickerOpen && cfg?.models?.length
    ? `<div class="agent-picker ${p}-picker" role="dialog" aria-label="Выбор модели">
        <div class="${p}-picker-head">
          <input type="search" class="agent-model-search" placeholder="Найти модель: название или поставщик" aria-label="Поиск модели" autocomplete="off">
          <button type="button" class="${p}-icon-btn" data-extra="agent-picker-close" aria-label="Закрыть список моделей">${icon('close')}</button>
        </div>
        <div class="${p}-picker-list">
          ${providers.map(provider => `<section class="agent-picker-group ${p}-picker-group"><h3>${esc(provider)}</h3>${cfg.models.filter(m => m.provider === provider).map(m => `<button type="button" class="agent-picker-item ${p}-picker-item ${m.id === selected ? 'selected' : ''}" data-extra="agent-model-pick" data-id="${esc(m.id)}" data-search="${esc(`${m.label} ${m.id}`.toLowerCase())}"><span class="${p}-picker-name">${esc(m.label)}</span><span class="${p}-picker-meta">${m.price ? `$${m.price.toFixed(2)} за 1М` : 'бесплатно'} · ${agentContext(m.context)}</span></button>`).join('')}</section>`).join('')}
        </div>
      </div>`
    : '';

  const send = a.busy
    ? `<button class="${p}-send stop" type="button" data-extra="agent-stop" aria-label="Остановить" title="Остановить"><i class="${p}-stop-sq"></i></button>`
    : `<button class="${p}-send" type="submit" aria-label="Отправить" title="Отправить (Enter)" ${locked ? 'disabled' : ''}>${icon(isMos ? 'next' : 'arrowRight')}</button>`;

  const statusText = a.busy
    ? `<i class="${p}-live-dot"></i><span>${a.step ? `Шаг ${a.step}` : 'Работает'}${a.operation ? ' · ' + esc(agentLabels[a.operation] || a.operation) : ''}</span>`
    : `<span>${esc(accessLabel(prefs.access))} · ${esc(current?.label || 'модель по умолчанию')}</span>`;

  const newChatBtn = isMos
    ? `<button class="mos-ag-new" type="button" data-extra="agent-new" aria-label="Новый чат" title="Новый чат">${icon('plus')}<span>Новый чат</span></button>`
    : `<button class="knt-ag-fab" type="button" data-extra="agent-new" aria-label="Новый чат" title="Новый чат">${icon('plus')}</button>`;

  return `<div class="agent-app ${rootCls} ${a.showChats ? 'with-chats' : ''}">
    ${a.showChats ? `<aside class="${p}-side">
      <div class="${p}-side-head">
        <b>Чаты</b>
        ${newChatBtn}
      </div>
      <div class="${p}-chat-list">${chats}</div>
    </aside>` : ''}
    <section class="${p}-main">
      <header class="${p}-top">
        <button class="${p}-icon-btn" type="button" data-extra="agent-toggle-chats" aria-label="${a.showChats ? 'Скрыть' : 'Показать'} список чатов" aria-pressed="${a.showChats}" title="Боковая панель">${icon('sidebar')}</button>
        <div class="${p}-title">
          <b>${esc(chat.title)}</b>
          <small class="${a.busy ? 'is-busy' : ''}">${statusText}</small>
        </div>
        <div class="${p}-top-actions">
          <button class="${p}-icon-btn ${a.memoryOpen ? 'active' : ''}" type="button" data-extra="agent-memory-toggle" aria-label="Память агента" aria-pressed="${a.memoryOpen}" title="Память">${icon('brain')}${memory.length ? `<span class="${p}-badge">${memory.length}</span>` : ''}</button>
          <button class="${p}-icon-btn" type="button" data-open="settings" data-agent-settings-link aria-label="Настройки агента" title="Настройки агента">${icon('settings')}</button>
          ${a.showChats ? '' : `<button class="${p}-icon-btn ${p}-top-new" type="button" data-extra="agent-new" aria-label="Новый чат" title="Новый чат">${icon('plus')}</button>`}
        </div>
      </header>
      ${banner}
      ${memoryPanel}
      <div class="agent-log ${p}-log" aria-live="polite">
        ${plan}
        ${chat.log.length || a.stream ? logHtml : empty}
        ${stream}
        ${approval}
      </div>
      ${a.error ? `<p class="${p}-error" role="alert">${esc(a.error)}</p>` : ''}
      <div class="${p}-composer-wrap">
        ${picker}
        ${attachPicker}
        ${attached ? `<div class="${p}-attachments">${attached}</div>` : ''}
        <form class="agent-composer ${p}-composer" data-extra-form="agent">
          <textarea name="message" rows="1" data-extra-field="agent-draft" aria-label="Сообщение агенту" placeholder="Спросите или поручите что-нибудь…  «/» — команды" maxlength="${agentLimit}" ${locked ? 'disabled' : ''}>${esc(a.draft)}</textarea>
          <div class="${p}-composer-bar">
            <button class="${p}-icon-btn" type="button" data-extra="agent-attach-toggle" aria-label="Прикрепить файлы KNFS" title="Прикрепить файлы" aria-expanded="${a.attachOpen}" ${a.busy ? 'disabled' : ''}>${icon('plus')}</button>
            <button type="button" class="${p}-model-btn ${a.pickerOpen ? 'open' : ''}" data-extra="agent-picker-toggle" aria-expanded="${a.pickerOpen}" title="Выбрать модель" ${cfg ? '' : 'disabled'}><span>${esc(modelLabel)}</span>${icon('chevron')}</button>
            <span class="${p}-count">${a.draft.length ? `${a.draft.length}/${agentLimit}` : '<kbd>Enter</kbd> · <kbd>Shift+Enter</kbd>'}</span>
            ${send}
          </div>
        </form>
      </div>
    </section>
  </div>`;
}
