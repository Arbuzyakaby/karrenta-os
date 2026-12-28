import { SCHEMA, SECTIONS } from '../core/settings-schema.js';
const str=(description,maxLength=2000)=>({type:'string',description,maxLength});
const tool=(name,description,properties,required=[])=>({type:'function',function:{name,description,parameters:{type:'object',properties,required,additionalProperties:false}}});
const path=str('Путь KNFS, абсолютный /home/guest/… либо относительно /home/guest');
export const KNFS_TOOLS=[
  tool('file_list','Список файлов и папок KNFS',{path}),
  tool('file_search','Поиск в названиях и содержимом файлов KNFS',{query:str('Поисковый запрос',200)},['query']),
  tool('file_read','Чтение текстового файла KNFS порциями',{path,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:6000}},['path']),
  tool('file_write','Создать или записать текстовый файл KNFS',{path,text:str('Текст файла',20000),append:{type:'boolean'}},['path','text']),
  tool('file_mkdir','Создать папку KNFS',{path},['path']),
  tool('file_move','Переместить или переименовать объект KNFS',{path,destination:path},['path','destination']),
  tool('file_copy','Скопировать файл или папку KNFS',{path,destination:path},['path','destination']),
  tool('file_trash','Переместить файл или папку KNFS в восстанавливаемую корзину',{path},['path']),
  tool('file_restore','Восстановить объект KNFS по id из результата file_trash',{id:str('ID удалённого объекта',200)},['id']),
  tool('file_open','Открыть файл KNFS в приложении',{path},['path']),
  tool('task_update','Изменить название, срок, важность или выполнение задачи',{id:str('ID задачи',200),title:str('Название',200),due:str('YYYY-MM-DD или пустая строка',10),priority:{type:'boolean'},done:{type:'boolean'}},['id']),
  tool('calendar_update','Изменить событие календаря',{id:str('ID события',200),date:str('YYYY-MM-DD',10),time:str('HH:MM или пустая строка',5),title:str('Название',200)},['id']),
  tool('calendar_delete','Удалить выбранное событие календаря',{id:str('ID события',200)},['id']),
];
export const fileSummary=(fs,f)=>({id:f.id,name:f.name,type:f.type,path:fs.path(f.id),...(f.tags?.length?{tags:f.tags}:{}),...(f.readonly?{readonly:true}:{}),...(f.version?{version:f.version}:{})});

// 4.0: окна и рабочий стол, все настройки, расписание и чтение экрана. Выполняются в браузере (agent/desktop-tools.js).
const winId=str('id окна из window_list, например notes или notes~2',40);
const SETTING_KEYS=SCHEMA.filter(item=>item.agent).map(item=>item.key);
const step={type:'object',properties:{title:str('Шаг',120),status:{type:'string',enum:['pending','active','done','failed']},substeps:{type:'array',maxItems:6,items:{type:'object',properties:{title:str('Подшаг',100),status:{type:'string',enum:['pending','active','done','failed']}},required:['title','status'],additionalProperties:false}}},required:['title','status'],additionalProperties:false};
export const DESKTOP_TOOLS=[
  tool('plan_update','Показать или обновить план текущей задачи. Передавай весь список шагов целиком; у шага могут быть подшаги. Статус failed — шаг не удался, объясни почему и предложи обход.',{steps:{type:'array',maxItems:16,items:step}},['steps']),
  tool('window_focus','Показать окно поверх остальных (свёрнутое — развернуть из Dock)',{window:winId},['window']),
  tool('window_minimize','Свернуть окно в Dock',{window:winId},['window']),
  tool('window_maximize','Развернуть окно на всю рабочую область',{window:winId},['window']),
  tool('window_restore','Вернуть окну обычный размер после разворачивания или привязки',{window:winId},['window']),
  tool('window_snap','Привязать окно: половина (left, right), четверть (tl, tr, bl, br) или весь экран (maximize)',{window:winId,side:{type:'string',enum:['left','right','tl','tr','bl','br','maximize','restore']}},['window','side']),
  tool('window_bounds','Задать окну точное положение и размер в пикселях рабочей области',{window:winId,left:{type:'integer'},top:{type:'integer'},width:{type:'integer',minimum:280},height:{type:'integer',minimum:240}},['window']),
  tool('window_arrange','Разложить все видимые окна: плиткой (tile), колонками (columns) или каскадом (cascade)',{mode:{type:'string',enum:['tile','columns','cascade']}},['mode']),
  tool('window_minimize_others','Свернуть все окна, кроме указанного (как встряска окна)',{window:winId},['window']),
  tool('window_close','Закрыть одно окно по id',{window:winId},['window']),
  tool('show_desktop','Свернуть все окна и показать рабочий стол; повторный вызов возвращает окна',{}),
  tool('screen_read','Прочитать видимый текст окна, чтобы понять, что на экране. Без window — активное окно.',{window:winId}),
  tool('widget_list','Список виджетов рабочего стола и доступных видов',{}),
  tool('widget_add','Добавить виджет на рабочий стол',{type:str('Вид виджета из widget_list',20),size:{type:'string',enum:['S','M','L']}},['type']),
  tool('widget_update','Изменить размер или положение виджета (клетки сетки)',{id:str('id виджета',60),size:{type:'string',enum:['S','M','L']},x:{type:'integer',minimum:0},y:{type:'integer',minimum:0}},['id']),
  tool('widget_remove','Убрать виджет с рабочего стола',{id:str('id виджета',60)},['id']),
  tool('dock_pin','Закрепить приложение в Dock или открепить его',{app:str('id приложения',20),pinned:{type:'boolean'}},['app','pinned']),
  tool('desktop_shortcut','Добавить значок приложения на рабочий стол или убрать его',{app:str('id приложения',20),visible:{type:'boolean'}},['app','visible']),
  tool('shell_open','Открыть часть оболочки: лаунчер, Центр управления, уведомления, обзор окон или экран блокировки',{part:{type:'string',enum:['launcher','controls','notifications','overview','lock']}},['part']),
  tool('settings_get','Настройки KarrentaOS: ключ, раздел, тип, допустимые и текущие значения. Без section — все.',{section:{type:'string',enum:Object.keys(SECTIONS)}}),
  tool('settings_set','Изменить одну или несколько настроек. changes — объект {ключ: значение}; ключи и допустимые значения — из settings_get.',{changes:{type:'object',description:'Например {"theme":"dark","dockPosition":"left","wallpaper":"aurora"}',propertyNames:{enum:SETTING_KEYS},additionalProperties:true}},['changes']),
  tool('settings_reset','Вернуть настройки раздела к значениям по умолчанию',{section:{type:'string',enum:Object.keys(SECTIONS)}},['section']),
  tool('style_preset_apply','Применить готовое настроение оформления: dawn — Рассвет, zenith — Зенит, cirrus — Перистые, dusk — Сумерки, aurora — Сияние, nebula — Туманность, altitude — Высота',{id:{type:'string',enum:['dawn','zenith','cirrus','dusk','aurora','nebula','altitude']}},['id']),
  tool('schedule_add','Запланировать напоминание или задачу для агента. when — через minutes минут или в момент at (YYYY-MM-DDTHH:MM, часовой пояс пользователя). action notify — показать уведомление с text; agent — в назначенное время запустить агента с text как запросом.',{text:str('Текст напоминания или запрос агенту',600),minutes:{type:'integer',minimum:1,maximum:10080},at:str('YYYY-MM-DDTHH:MM',16),action:{type:'string',enum:['notify','agent']},repeat:{type:'string',enum:['none','daily']}},['text']),
  tool('schedule_list','Список запланированных напоминаний и задач',{}),
  tool('schedule_cancel','Отменить запланированное по id',{id:str('id из schedule_list',40)},['id']),
];
