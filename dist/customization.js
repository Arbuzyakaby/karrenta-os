import { icon, esc, apps, appIcon } from './icons.js';
export const appearanceDefaults={theme:'light',accent:'#53724f',glassOpacity:94,rounding:16,textSize:100,font:'system',contrast:false,wallpaperBlur:0,wallpaperFit:'cover',wallpaperPosition:'center',clockStyle:'serif',clockFormat:'24',clockZone:'Europe/Minsk',showClock:true,showLabels:true,desktopLayout:'column',desktopApps:['files','browser','notes','settings'],dockSize:48,dockAlign:'center',dockAutoHide:false,dockMagnify:true,dockPosition:'bottom',dockOpacity:70,dockSpacing:7,dockRadius:24,dockIndicator:'dot',dockPinned:true,pinnedApps:['files','browser','notes','gallery','music','calendar','calculator','terminal','settings']};
export const stylePresets=[
  {id:'sage',name:'Мшистое утро',description:'Шалфей и мягкий свет',wallpaper:'sage',accent:'#53724f',dark:false},
  {id:'sand',name:'Тёплый песок',description:'Песчаник и глиняный акцент',wallpaper:'sand',accent:'#9b6249',dark:false},
  {id:'night',name:'Лунный свет',description:'Сумерки и морское стекло',wallpaper:'dusk',accent:'#527f88',dark:true},
  {id:'lilac',name:'Сиреневый час',description:'Лаванда и сливовый акцент',wallpaper:'lavender',accent:'#876b8e',dark:false},
];
export function systemPrefersDark() {try{return matchMedia('(prefers-color-scheme: dark)').matches;}catch{return false;}}
export const themeChoices=[['light','Светлая','Мягкий дневной свет','sun'],['dark','Тёмная','Приглушённо для вечера','moon'],['auto','Как в системе','Следует за устройством','desktop']];
export function themePicker(settings) {
  const s=normalizeAppearance(settings);
  return `<div class="theme-picker" role="radiogroup" aria-label="Тема оформления">${themeChoices.map(([id,name,text,ico])=>`<button role="radio" aria-checked="${s.theme===id}" class="theme-card ${s.theme===id?'selected':''}" data-custom-theme="${id}"><span class="theme-sample ${id}"><i></i><i></i><i></i></span><b>${icon(ico)}${name}</b><small>${text}</small></button>`).join('')}</div>`;
}
export function normalizeAppearance(settings) {
  const s={...appearanceDefaults,...settings};
  if(!['light','dark','auto'].includes(settings?.theme))s.theme=settings?.dark===true?'dark':'light';
  for(const [key,min,max] of [['glassOpacity',82,100],['rounding',4,24],['textSize',100,130],['wallpaperBlur',0,12],['dockSize',36,58],['dockOpacity',40,100],['dockSpacing',0,16],['dockRadius',8,40]])s[key]=Math.max(min,Math.min(max,Number(s[key])||appearanceDefaults[key]));
  if(!/^#[\da-f]{6}$/i.test(s.accent))s.accent=appearanceDefaults.accent;
  for(const [key,values] of Object.entries({font:['system','humanist','classic'],wallpaperFit:['cover','contain'],wallpaperPosition:['center','left','right'],clockStyle:['serif','sans','mono'],clockFormat:['12','24'],clockZone:['Europe/Minsk','local','UTC'],desktopLayout:['column','grid'],dockAlign:['center','left','right'],dockPosition:['bottom','left','right'],dockIndicator:['dot','line','none']}))if(!values.includes(s[key]))s[key]=appearanceDefaults[key];
  for(const key of ['desktopApps','pinnedApps'])s[key]=Array.isArray(s[key])?[...new Set(s[key].filter(id=>Object.hasOwn(apps,id)&&id!=='trash'))]:[...appearanceDefaults[key]];
  s.desktopFiles=Array.isArray(s.desktopFiles)?[...new Set(s.desktopFiles.filter(id=>typeof id==='string'))]:[];
  for(const key of ['contrast','showClock','showLabels','dockAutoHide','dockMagnify','dockPinned'])s[key]=typeof s[key]==='boolean'?s[key]:appearanceDefaults[key];
  for(const key of ['dark','grain','motion','widgets'])if(typeof s[key]!=='boolean')s[key]=key!=='dark';
  if(!['sage','sand','dusk','lavender'].includes(s.wallpaper))s.wallpaper='sage';
  s.dark=s.theme==='dark'||(s.theme==='auto'&&systemPrefersDark());
  return s;
}
export function applyAppearance(root,settings) {
  const s=normalizeAppearance(settings);
  Object.assign(settings,s);
  root.style.setProperty('--user-accent',s.accent);
  const channels=s.accent.slice(1).match(/../g).map(hex=>parseInt(hex,16));
  const rgb=channels.map(c=>c/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const luminance=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  root.style.setProperty('--on-accent',luminance>.179?'#000000':'#ffffff');
  root.style.setProperty('--accent-hover','#'+channels.map(c=>Math.round(luminance>.179?c*.85+255*.15:c*.85).toString(16).padStart(2,'0')).join(''));
  root.style.setProperty('--glass-opacity',s.glassOpacity/100);
  root.style.setProperty('--custom-radius',s.rounding+'px');
  root.style.setProperty('--text-size',s.textSize/100);
  root.style.setProperty('--wallpaper-blur',s.wallpaperBlur+'px');
  root.style.setProperty('--wallpaper-fit',s.wallpaperFit);
  root.style.setProperty('--wallpaper-position',s.wallpaperPosition);
  root.style.setProperty('--dock-icon-size',s.dockSize+'px');
  root.style.setProperty('--dock-alpha',String(s.dockOpacity/100));
  root.style.setProperty('--dock-gap',s.dockSpacing+'px');
  root.style.setProperty('--dock-radius',s.dockRadius+'px');
  root.style.setProperty('--user-font',s.font==='humanist'?"'Manrope','Segoe UI',sans-serif":s.font==='classic'?"Georgia,'Times New Roman',serif":"'Segoe UI Variable','Segoe UI',sans-serif");
  for(const [key,value] of Object.entries({dockPosition:s.dockPosition,dockIndicator:s.dockIndicator,dockPinnedApps:s.dockPinned,dockAlign:s.dockAlign,dockAutohide:s.dockAutoHide,clockStyle:s.clockStyle,hideClock:!s.showClock,hideLabels:!s.showLabels,desktopLayout:s.desktopLayout}))root.dataset[key]=String(value);
  root.dataset.theme=s.dark?'dark':'light';root.style.colorScheme=s.dark?'dark':'light';
  try{document.querySelector('meta[name="theme-color"]')?.setAttribute('content',s.dark?'#1c2a27':'#7e9690');}catch{}
  root.classList.toggle('high-contrast',s.contrast);root.classList.toggle('dock-no-magnify',!s.dockMagnify);
}
const range=(key,label,value,min,max,unit)=>`<label class="custom-range"><span>${label}<output data-output="${key}">${value}${unit}</output></span><input type="range" min="${min}" max="${max}" step="1" value="${value}" data-custom="${key}" data-unit="${unit}" aria-label="${label}"></label>`;
const toggle=(key,label,description,s)=>`<div class="settings-row"><span>${label}<small>${description}</small></span><button role="switch" aria-checked="${s[key]}" aria-label="${label}" class="toggle ${s[key]?'on':''}" data-custom-toggle="${key}"><i></i></button></div>`;
const select=(key,label,values,s)=>`<label class="custom-select"><span>${label}</span><select data-custom="${key}" aria-label="${label}">${values.map(([value,text])=>`<option value="${value}" ${s[key]===value?'selected':''}>${text}</option>`).join('')}</select></label>`;
const appChoices=(key,s)=>`<div class="app-choices">${Object.entries(apps).filter(([id])=>!['trash','about'].includes(id)).map(([id,a])=>`<button class="${s[key].includes(id)?'selected':''}" data-custom-app="${id}" data-custom-list="${key}" aria-pressed="${s[key].includes(id)}">${appIcon(id)}<span>${a.title}</span><i>${s[key].includes(id)?icon('check'):icon('plus')}</i></button>`).join('')}</div>`;
export function appearanceControls(settings,profiles=[]) {
  const s=normalizeAppearance(settings);
  return `<section class="custom-section"><h2>Готовые настроения</h2><div class="style-presets">${stylePresets.map(p=>`<button data-custom-preset="${p.id}"><span class="style-preview ${p.wallpaper}"><i style="--sample-accent:${p.accent}"></i><b>k.</b></span><b>${p.name}</b><small>${p.description}</small></button>`).join('')}</div></section><section class="custom-section"><h2>Цвет акцента</h2><div class="accent-palette">${['#53724f','#527f88','#9b6249','#876b8e','#596b8b','#8b6e38','#3b504a'].map(c=>`<button style="--swatch:${c}" data-custom-accent="${c}" class="${s.accent===c?'selected':''}" aria-label="Акцент ${c}" aria-pressed="${s.accent===c}">${s.accent===c?icon('check'):''}</button>`).join('')}<label title="Свой цвет"><input type="color" value="${s.accent}" data-custom="accent" aria-label="Свой цвет акцента">${icon('plus')}</label></div></section><section class="custom-section"><h2>Характер стекла</h2>${range('glassOpacity','Плотность стекла',s.glassOpacity,82,100,'%')}${range('rounding','Скругление окон',s.rounding,4,24,' px')}<div class="material-sample" aria-label="Предпросмотр оформления"><span>${icon('leaf')} Ваше стекло</span><b>Больше места для своего.</b><button class="primary-button" type="button" data-custom-preview>Пример кнопки</button></div></section><section class="custom-section custom-profiles"><h2>Ваши стили</h2><div class="profile-actions"><button class="soft-button" data-action="custom-save">${icon('save')}Сохранить стиль</button><button class="soft-button" data-action="custom-export">${icon('download')}Экспорт</button><button class="soft-button" data-action="custom-import">${icon('upload')}Импорт</button></div><input type="file" accept=".json,application/json" data-style-input hidden>${profiles.map(p=>`<button class="saved-style" data-custom-saved="${esc(p.id)}"><i style="background:${esc(p.settings.accent||'#53724f')}"></i><span>${esc(p.name)}</span>${icon('chevron')}</button>`).join('')}<button class="text-button" data-action="custom-reset">Сбросить оформление</button></section>`;
}
export function customizationPage(section,settings) {
  const s=normalizeAppearance(settings);
  if(section==='desktop')return `<h1>Рабочий стол</h1><p class="settings-description">Оставьте на виду то, что нужно вам.</p><section class="custom-section"><h2>Собственные обои</h2><div class="custom-wallpaper-preview"></div><div class="profile-actions"><button class="soft-button" data-action="custom-wallpaper">${icon('upload')}Выбрать изображение</button><button class="soft-button" data-action="custom-wallpaper-reset">${icon('restore')}Вернуть обои Karrenta</button></div><input type="file" accept="image/png,image/jpeg,image/webp" data-wallpaper-input hidden><p class="settings-help">PNG, JPEG или WebP, до 2 МБ.</p>${select('wallpaperFit','Заполнение',[['cover','Заполнить экран'],['contain','Показать целиком']],s)}${select('wallpaperPosition','Положение',[['center','По центру'],['left','Слева'],['right','Справа']],s)}${range('wallpaperBlur','Мягкость обоев',s.wallpaperBlur,0,12,' px')}</section><section class="custom-section"><h2>Часы и виджеты</h2>${toggle('showClock','Часы на рабочем столе','Крупные часы и дата',s)}${select('clockStyle','Циферблат',[['serif','Классический'],['sans','Современный'],['mono','Цифровой']],s)}${select('clockFormat','Формат времени',[['24','24 часа'],['12','12 часов']],s)}${select('clockZone','Часовой пояс',[['Europe/Minsk','Минск'],['local','Как на устройстве'],['UTC','UTC']],s)}${toggle('widgets','Виджеты рабочего стола','Таймер и ближайшая задача',s)}</section><section class="custom-section"><h2>Значки</h2>${toggle('showLabels','Подписи значков','Названия приложений под значками',s)}${select('desktopLayout','Расположение',[['column','Вдоль левого края'],['grid','Компактная сетка']],s)}${appChoices('desktopApps',s)}</section>`;
  if(section==='dock')return `<h1>Панель приложений</h1><p class="settings-description">Быстрый доступ в удобном для вас виде.</p><section class="custom-section">${range('dockSize','Размер значков',s.dockSize,36,58,' px')}${select('dockAlign','Расположение панели',[['center','По центру'],['left','Слева'],['right','Справа']],s)}${toggle('dockAutoHide','Прятать панель','Появляется у выбранного края экрана',s)}${toggle('dockMagnify','Отклик значков','Значки слегка поднимаются при наведении',s)}${select('dockPosition','Сторона экрана',[['bottom','Внизу'],['left','Слева'],['right','Справа']],s)}${select('dockIndicator','Отметка открытых приложений',[['dot','Точка'],['line','Черта'],['none','Без отметки']],s)}${range('dockOpacity','Непрозрачность панели',s.dockOpacity,40,100,' %')}${range('dockSpacing','Расстояние между значками',s.dockSpacing,0,16,' px')}${range('dockRadius','Скругление панели',s.dockRadius,8,40,' px')}${toggle('dockPinned','Закреплённые приложения','Выключено: в панели только открытые приложения',s)}</section><section class="custom-section"><h2>Закреплённые приложения</h2><p class="settings-help">Открытые приложения появляются в панели автоматически.</p>${appChoices('pinnedApps',s)}</section>`;
  if(section==='accessibility')return `<h1>Удобство</h1><p class="settings-description">Читаемость и движение под вашим контролем.</p><section class="custom-section">${range('textSize','Размер текста',s.textSize,100,130,'%')}${select('font','Шрифт интерфейса',[['system','Системный'],['humanist','Manrope'],['classic','Классический с засечками']],s)}${toggle('contrast','Повышенный контраст','Плотные поверхности и более тёмный текст',s)}${toggle('motion','Анимации','Открытие, сворачивание и переключение окон',s)}<div class="type-sample"><h2>Хорошо видно. Легко читать.</h2><p>Текст сохраняет чёткость при любом выбранном размере. Ваши записи остаются на месте.</p></div><p class="settings-help">Системная настройка уменьшения движения имеет приоритет над анимациями KarrentaOS.</p></section>`;
  return null;
}
export function styleSnapshot(settings) {const s=normalizeAppearance(settings);const snapshot=Object.fromEntries([...Object.keys(appearanceDefaults),'wallpaper','dark','grain','motion','widgets'].map(key=>[key,s[key]]));snapshot.customWallpaper=typeof settings.customWallpaper==='string'&&settings.customWallpaper.length<2800000&&/^(data:image\/(png|jpeg|webp);base64,|\.\/wallpaper.png$)/.test(settings.customWallpaper)?settings.customWallpaper:undefined;return snapshot;}
export function importStyle(data,current) {
  if(data?.kind!=='karrenta-style'||!data.settings||typeof data.settings!=='object')throw new Error('Это не файл оформления KarrentaOS');
  return {...current,...styleSnapshot({...current,...data.settings,customWallpaper:data.settings.customWallpaper})};
}
