import { api, local, activeFiles, ask, download, customChanged } from './shared.js';
import { icon, esc } from '../ui/icons.js';
import { customizationPage, styleSnapshot, importStyle, appearanceDefaults } from '../ui/customization.js';
import { sectionWords } from '../core/settings-schema.js';
import { release } from '../core/release.js';
import { renderAgentSettings } from '../agent/settings.js';
import { updateAvailable, compareVersions } from '../core/versioning.js';
import { mergeBackup } from '../core/backup.js';

// Плитка раздела: значок или фирменный знак k. (у «О системе»).
const tileGlyph = ico => ico === 'mark' ? '<b class="nav-mark">k.</b>' : icon(ico);
export function renderSettings() {
  const s = api.state.settings; const section = local.settings.section;
  const groups = [['Внешний вид', [['appearance', 'photo', 'Оформление'],['material','sparkles','Материал'],['desktop','desktop','Рабочий стол'],['shell','clock','Трей и капля'],['dock','grid','Dock'],['windows','layout','Окна']]], ['Система', [['motion','timer','Движение и звук'],['accessibility','sun','Удобство'],['keyboard','list','Клавиатура'],['agent','spark','Агент'], ['system', 'settings', 'Система'], ['personal', 'home', 'Личное пространство']]], ['Прочее', [['updates','update','Обновления'], ['about', 'mark', 'О системе']]]];
  let content;
  if (section === 'appearance') content = '';
  else if (section === 'system') content = `<h1>Система</h1><p class="settings-description">Небольшие настройки для комфортной работы.</p><div class="settings-row"><span>Wi-Fi<small>Виртуальное подключение Karrenta Network</small></span><button role="switch" aria-label="Wi-Fi" aria-checked="${s.wifi}" class="toggle ${s.wifi ? 'on' : ''}" data-action="settings-toggle" data-id="wifi"><i></i></button></div><div class="settings-row"><span>Не беспокоить<small>Время для сосредоточенной работы</small></span><button role="switch" aria-label="Не беспокоить" aria-checked="${s.dnd}" class="toggle ${s.dnd ? 'on' : ''}" data-action="settings-toggle" data-id="dnd"><i></i></button></div><label class="settings-range"><span>${icon('sun')}Яркость</span><input type="range" data-field="brightness" min="45" max="100" value="${s.brightness}" aria-label="Яркость"></label><label class="settings-range"><span>${icon('volume')}Громкость музыки</span><input type="range" data-field="volume" min="0" max="100" value="${s.volume}" aria-label="Громкость музыки"></label><p class="settings-help">Эти переключатели управляют KarrentaOS внутри браузера.</p>`;
  else if (section === 'personal') content = `<h1>Личное пространство</h1><p class="settings-description">Здесь всё ваше.</p><label class="profile-field">Как к вам обращаться?<input data-field="profile-name" value="${esc(s.name)}" maxlength="30" placeholder="Ваше имя"></label><div class="settings-row"><span>Заметки<small>Сохраняются автоматически</small></span><strong>${api.state.notes.length}</strong></div><div class="settings-row"><span>Файлы<small>В локальном хранилище браузера</small></span><strong>${activeFiles().length}</strong></div><button class="soft-button export-space" data-action="settings-export">${icon('download')}Скачать резервную копию</button><p class="settings-help">Скачайте копию, чтобы сохранить заметки, файлы и настройки вне браузера.</p>`;
  else content = `<div class="settings-about"><span class="about-mark">k.</span><h1>KarrentaOS</h1><span class="version-badge">Версия ${release.version} · ${esc(release.codename)}</span><p>Ваше тихое цифровое пространство.<br>Создано для маленьких идей и больших замыслов.</p><div class="system-spec"><span>Оформление<b>SkeuoMint — керамика и вода</b></span><span>Среда<b>Веб-браузер</b></span><span>Хранение<b>Локально на устройстве</b></span></div><small>© 2026 Karrenta. Выдуманная система, настоящее настроение.</small></div>`;
  content=customizationPage(section,s,api.state.styleProfiles||[])??content;
  if(section==='agent'){if(!api.agentModels)api.loadAgentConfig?.();content=renderAgentSettings(api);}
  if(section==='about')content+=`<div class="release-details"><span>Сборка <b>${esc(release.build)}</b></span><span>Канал <b>${esc(release.channel)}</b></span><span>Выпуск <b>${release.releasedAt}</b></span></div>`;
  if(section==='updates')content=`<h1>Обновления</h1><p class="settings-description">KarrentaOS ${release.version} · ${release.channel}</p><div class="release-check"><button class="soft-button" data-action="release-check" ${local.update.checking?'disabled':''}>${icon('refresh')}${local.update.checking?'Проверка…':'Проверить обновления'}</button>${local.update.message?'<p role="status">'+esc(local.update.message)+'</p>':''}${local.update.available?'<button class="primary-button" data-action="release-reload">Обновить KarrentaOS</button>':''}</div><div class="release-history">${release.history.map(r=>`<article><header><h2>${r.version}</h2><time>${r.date}</time></header><ul>${r.changes.map(change=>'<li>'+esc(change)+'</li>').join('')}</ul></article>`).join('')}</div>`;
  if(section==='system')content+=`<button class="soft-button" data-open="windows">${icon('orb')}Мост Windows</button>`;
  if(section==='personal')content+=`<button class="soft-button" data-action="settings-import">${icon('upload')}Объединить с резервной копией</button><p class="settings-help">Заметки, файлы и задачи из копии будут добавлены к вашим данным.</p><input type="file" accept="application/json,.json" data-backup-input hidden>`;
  // Каждому разделу — свой цвет значка и слова для поиска: поиск находит раздел и по его содержимому.
  const tones = { appearance: 'violet', material: 'sky', desktop: 'teal', shell: 'indigo', dock: 'slate', windows: 'mint', motion: 'coral', accessibility: 'amber', keyboard: 'grey', agent: 'accent', system: 'grey', personal: 'rose', updates: 'update', about: 'pearl' };
  const words = { appearance: 'обои тема тёмная светлая акцент цвет шрифт стиль настроение скругление ' + sectionWords('appearance'), material: 'прозрачность размытие вода стекло свет рельеф блики ' + sectionWords('material'), desktop: 'часы виджеты значки ярлыки дата ' + sectionWords('desktop'), shell: 'верхняя панель трей капля угол часы поиск уведомления горячие углы ' + sectionWords('shell'), dock: 'панель приложений док dock размер скрытие сторона край закрепить подписи корзина полоса лупа ' + sectionWords('dock'), windows: 'окна кнопки встряска тряска привязка тень ' + sectionWords('windows'), motion: 'анимация движение звук вибрация пружина ' + sectionWords('motion'), accessibility: 'контраст текст размер масштаб сенсор ' + sectionWords('accessibility'), keyboard: 'клавиши сочетания горячие клавиши', agent: 'модель ключ инструменты доступ чат история openrouter', system: 'wifi яркость громкость не беспокоить windows', personal: 'имя профиль резервная копия данные импорт', updates: 'версия выпуск история', about: 'сборка версия karrentaos' };
  const query = (local.settings.query || '').trim().toLowerCase();
  const matches = (key, text) => !query || `${text} ${words[key] || ''}`.toLowerCase().includes(query);
  const current = groups.flatMap(([, items]) => items).find(([key]) => key === section) || ['about', 'info', 'О системе'];
  const found = groups.some(([, items]) => items.some(([key, , text]) => matches(key, text)));
  return `<div class="settings-layout settings-v33 ${local.settings.listOpen === false ? 'show-page' : 'show-list'}"><aside class="settings-sidebar"><button class="settings-profile ${section === 'personal' ? 'selected' : ''}" data-action="settings-section" data-id="personal"><span class="avatar">${esc(s.name[0] || 'Г')}</span><span class="settings-profile-text"><b>${esc(s.name)}</b><small>Личное пространство</small></span>${icon('chevron')}</button><label class="settings-search">${icon('search')}<input type="search" data-field="settings-search" placeholder="Поиск настроек" aria-label="Поиск настроек" value="${esc(local.settings.query || '')}" autocomplete="off"></label>${groups.map(([title, items]) => { const shown = items.filter(([key, , text]) => matches(key, text)); return shown.length ? `<div class="settings-nav-group"><span class="settings-nav-label">${title}</span>${shown.map(([key, ico, text]) => `<button class="sidebar-link ${key === section ? 'selected' : ''}" data-action="settings-section" data-id="${key}"><span class="nav-tile tone-${tones[key] || 'grey'}">${tileGlyph(ico)}</span>${text}</button>`).join('')}</div>` : ''; }).join('')}${found ? '' : '<p class="settings-nav-empty">Ничего не найдено</p>'}<div class="settings-sidebar-foot"><span class="brand-symbol">k.</span>KarrentaOS ${esc(release.version)}</div></aside><div class="settings-content" data-view="${section}"><div class="settings-page"><button class="settings-back" data-action="settings-list" aria-label="Все настройки">${icon('back')}Настройки</button><span class="settings-hero-icon tone-${tones[section] || 'grey'}" aria-hidden="true">${tileGlyph(current[1])}</span>${content}</div></div></div>`;
}
export async function settingsClick(id, e, root, action, key, file) {
  if(action==='release-check'){local.update.checking=true;api.refresh('settings');try{const response=await fetch('./release.json',{cache:'no-store'});if(!response.ok)throw new Error();const latest=await response.json();if(typeof latest.build!=='string')throw new Error();local.update.available=updateAvailable(release,latest);local.update.message=local.update.available?'Доступна версия '+latest.version+'. Ваши данные сохранятся.':compareVersions(latest.version,release.version)<0?'Установленная версия новее доступной на сервере.':'Установлена актуальная версия '+release.version+'.';}catch{local.update.message='Не удалось проверить обновления. Попробуйте позже.';}finally{local.update.checking=false;api.refresh('settings');}}
  if(action==='release-reload'){api.persist();location.reload();}
  if(action==='motion-sample'){const ball=root.querySelector('.sm-motion-ball');if(ball){ball.classList.remove('go');void ball.offsetWidth;ball.classList.add('go');}}
  if(action==='custom-save')ask('settings','Название вашего стиля','Мой стиль',name=>{api.state.styleProfiles||=[];api.state.styleProfiles.unshift({id:crypto.randomUUID(),name:name.slice(0,50),settings:styleSnapshot(api.state.settings)});api.persist();api.refresh('settings');api.toast('Стиль сохранён');},'Сохранить');
  if(action==='custom-export'){download('karrenta-style.json',JSON.stringify({kind:'karrenta-style',version:1,settings:styleSnapshot(api.state.settings)},null,2),'application/json');api.toast('Оформление экспортировано');}
  if(action==='custom-import'){
    const input=root.querySelector('[data-style-input]');input.value='';input.onchange=async()=>{try{const file=input.files[0];if(!file)return;if(file.size>3*1024*1024)throw new Error('Файл больше 3 МБ');api.state.settings=importStyle(JSON.parse(await file.text()),api.state.settings);customChanged();api.toast('Оформление импортировано');}catch(error){api.toast(error instanceof SyntaxError?'Не удалось прочитать JSON':error.message);}};input.click();
  }
  if(action==='custom-reset'){const preserve={name:api.state.settings.name,volume:api.state.settings.volume,brightness:api.state.settings.brightness};Object.assign(api.state.settings,structuredClone(appearanceDefaults),{wallpaper:'sage',dark:false,grain:true,motion:true,widgets:true,customWallpaper:undefined},preserve);customChanged();api.toast('Оформление сброшено');}
  if(action==='custom-wallpaper-reset'){api.state.settings.customWallpaper=undefined;customChanged();}
  if(action==='custom-wallpaper'){
    const input=root.querySelector('[data-wallpaper-input]');input.value='';input.onchange=async()=>{const file=input.files[0];if(!file)return;if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024){api.toast('Выберите PNG, JPEG или WebP до 2 МБ');return;}try{const src=await new Promise((yes,no)=>{const reader=new FileReader();reader.onload=()=>yes(reader.result);reader.onerror=no;reader.readAsDataURL(file);});api.state.settings.customWallpaper=src;customChanged();api.toast('Ваши обои установлены');}catch{api.toast('Не удалось открыть изображение');}};input.click();
  }
}
// Новый раздел открывается сверху и мягко проявляется: блоки поднимаются друг за другом на пружине.
function enterPage(root) {
  const content = root.querySelector('.settings-content'), page = root.querySelector('.settings-page');
  if (!content || !page) return;
  content.scrollTop = 0;
  const s = api.state.settings;
  if (!s.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const k = 100 / (s.motionScale || 100), spring = getComputedStyle(document.querySelector('#desktop')).getPropertyValue('--spring').trim() || 'cubic-bezier(.22,1,.36,1)';
  [...page.children].filter(el => el.offsetParent !== null).slice(0, 12).forEach((el, i) => {
    el.getAnimations().forEach(a => a.cancel());
    el.animate([{ opacity: 0, transform: 'translateY(14px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0px)' }], { duration: 460 * k, delay: i * 32 * k, easing: spring, fill: 'backwards' });
  });
}
export function settingsDataClick(id, e, root, action, key, file) {
  if (action === 'settings-section') { const changed = local.settings.section !== key; local.settings.section = key; local.settings.listOpen = false; api.refresh('settings'); if (changed) enterPage(root); }
  if (action === 'settings-list') { local.settings.listOpen = true; api.refresh('settings'); }
  if (action === 'settings-wallpaper') { api.state.settings.wallpaper = key; delete api.state.settings.customWallpaper; document.querySelector('#desktop').style.removeProperty('--wallpaper-image'); api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-toggle') { api.state.settings[key] = !api.state.settings[key]; if (key === 'dark') api.state.settings.theme = api.state.settings.dark ? 'dark' : 'light'; api.persist(); api.applySettings(); api.refresh('settings'); }
  if (action === 'settings-export') { download('karrenta-backup.json', JSON.stringify(api.state, null, 2), 'application/json'); api.toast('Резервная копия скачана'); }
  if(action==='settings-import') {
    const input=root.querySelector('[data-backup-input]');input.value='';
    input.onchange=async()=>{
      try {
        const file=input.files[0];if(!file)return;if(file.size>8*1024*1024)throw new Error('Копия больше 8 МБ');
        const before=JSON.parse(JSON.stringify(api.state));try{mergeBackup(api.state,JSON.parse(await file.text()));api.fs.bindNotes();if(api.persist()===false)throw new Error('Не удалось сохранить импорт');}catch(error){Object.assign(api.state,before);api.fs.bindNotes();throw error;}
        api.persist();for(const id of ['settings','notes','files','tasks'])api.refresh(id);api.widgets?.();api.toast('Данные из копии добавлены');
      }catch(error){api.toast(error instanceof SyntaxError?'Не удалось прочитать JSON':error.message);}
    };input.click();
  }
}
