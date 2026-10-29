import { icon, esc } from '../ui/icons.js';
import { pathRef } from '../core/knfs.js';
export const agentDefaults={access:'auto',model:'',temperature:.6,maxTokens:2048,maxRounds:25,maxCalls:10,contextMessages:30,readChunk:4000,attachmentLimit:8,historyLimit:30,saveHistory:true,autoScroll:true,enterSend:true,showActions:true,autoOpen:true,allowFiles:true,allowNotes:true,allowTasks:true,allowCalendar:true,allowTerminal:true,allowFocus:true,instructions:''};
const ranges={temperature:[0,1.5],maxTokens:[256,8000],maxRounds:[1,50],maxCalls:[1,10],contextMessages:[4,36],readChunk:[500,6000],attachmentLimit:[1,8],historyLimit:[1,50]};
export function agentSettings(state){
  const input=state.agentSettings||{},s={...agentDefaults};
  if(['manual','auto','full'].includes(input.access))s.access=input.access;
  for(const key of Object.keys(ranges)){const n=Number(input[key]);if(Number.isFinite(n))s[key]=Math.max(ranges[key][0],Math.min(ranges[key][1],key==='temperature'?n:Math.round(n)));}
  for(const [key,value] of Object.entries(agentDefaults))if(typeof value==='boolean'&&typeof input[key]==='boolean')s[key]=input[key];
  s.model=typeof input.model==='string'?input.model.slice(0,200):'';s.instructions=typeof input.instructions==='string'?input.instructions.slice(0,2000):'';return s;
}
export const accessLabel=mode=>({manual:'Ручной',auto:'Авто',full:'Полный Доступ'})[mode]||'Авто';
export function toolCapability(name){if(name.startsWith('file_'))return 'allowFiles';if(name.startsWith('note_'))return 'allowNotes';if(name.startsWith('task_'))return 'allowTasks';if(name.startsWith('calendar_'))return 'allowCalendar';if(name==='terminal_run')return 'allowTerminal';if(name==='focus_start')return 'allowFocus';return null;}
export function approvalRequired(prefs,name,args,fs){
  const read=new Set(['file_list','file_search','file_read','file_open','note_list','note_search','note_read','task_list','calendar_list','system_status','calc_type','calc_evaluate','open_app','plan_update','memory_save','memory_forget','window_list','browser_open','music_control','notify','app_close']);
  if(read.has(name))return false;
  if(name==='terminal_run'){
    const word=String(args.command||'').trim().split(/\s+/)[0]?.toLowerCase();
    if(['help','ls','pwd','cd','cat','head','grep','wc','date','whoami','calc'].includes(word))return false;
    if(word==='echo'&&!String(args.command).includes('>'))return false;
    if(prefs.access==='full')return false;
    if(prefs.access==='manual')return true;
    // Shell writes may replace data; the direct file tools provide precise checks.
    return ['write','echo','mv','rm','trash','run'].includes(word);
  }
  if(prefs.access==='full')return false;
  if(prefs.access==='manual')return true;
  if(['file_move','file_trash','calendar_delete','task_remove'].includes(name))return true;
  if(name==='note_write')return args.mode!=='append';
  if(name==='file_write'&&!args.append){try{return fs.get(pathRef(args.path)).type==='text';}catch(e){if(e.code==='ENOENT')return false;throw e;}}
  return false;
}
export function renderAgentSettings(api){
  const s=agentSettings(api.state),models=api.agentModels?.models||[];
  const range=(key,label,step=1)=>`<label class="agent-setting-range"><span>${label}<output data-agent-output="${key}">${s[key]}</output></span><input type="range" min="${ranges[key][0]}" max="${ranges[key][1]}" step="${step}" value="${s[key]}" data-agent-setting="${key}" aria-label="${label}"></label>`;
  const toggle=(key,label,help)=>`<label class="agent-setting-toggle"><span>${label}<small>${help}</small></span><input type="checkbox" role="switch" aria-label="${label}" data-agent-setting="${key}" ${s[key]?'checked':''}></label>`;
  return `<div class="agent-settings-page"><header><span class="settings-agent-mark">k.</span><div><h1>Агент</h1><p class="settings-description">Как он работает, что видит и когда спрашивает.</p></div></header><section class="agent-settings-section"><h2>Режим доступа</h2><div class="agent-access-options">${[['manual','Ручной','Чтение свободно. Каждое изменение — после вашего подтверждения.'],['auto','Авто','Создаёт и редактирует самостоятельно. Перезапись, перенос и удаление — после подтверждения.'],['full','Полный Доступ','Выполняет доступные действия KarrentaOS самостоятельно, включая перенос файлов в корзину.']].map(([value,label,help])=>`<label class="agent-access-option ${s.access===value?'selected':''}"><input type="radio" name="agent-access" value="${value}" data-agent-setting="access" ${s.access===value?'checked':''}><span><b>${label}</b><small>${help}</small></span>${s.access===value?icon('check'):''}</label>`).join('')}</div><p class="settings-help">Режим управляет инструментами KarrentaOS. Файлы Windows доступны через общую папку в локальной версии.</p></section><section class="agent-settings-section"><h2>Модель и ответы</h2><label class="agent-setting-select">Модель по умолчанию<select data-agent-setting="model" aria-label="Модель агента"><option value="">Автоматически</option>${models.map(m=>`<option value="${esc(m.id)}" ${s.model===m.id?'selected':''}>${esc(m.label)}</option>`).join('')}</select></label><div class="agent-settings-grid">${range('temperature','Вариативность ответа',.1)}${range('maxTokens','Максимум токенов ответа',256)}</div><label class="agent-instructions">Ваши инструкции<textarea data-agent-setting="instructions" maxlength="2000" rows="4" placeholder="Например: отвечай кратко, сохраняй рабочие файлы в Мои проекты">${esc(s.instructions)}</textarea></label></section><section class="agent-settings-section"><h2>Работа и контекст</h2><div class="agent-settings-grid">${range('maxRounds','Шагов подряд')}${range('maxCalls','Действий за шаг')}${range('contextMessages','Сообщений в контексте')}${range('readChunk','Символов за чтение',100)}${range('attachmentLimit','Вложений в сообщении')}${range('historyLimit','Сохранённых чатов')}</div><p class="settings-help">При достижении лимита шагов агент сохраняет прогресс и предлагает продолжить.</p></section><section class="agent-settings-section"><h2>Доступные инструменты</h2>${toggle('allowFiles','Файлы KNFS','Поиск, чтение, создание, изменение и корзина')}${toggle('allowNotes','Заметки','Чтение и запись в Блокноте')}${toggle('allowTasks','Мои планы','Создание, выполнение и изменение задач')}${toggle('allowCalendar','Календарь','Просмотр, создание и изменение событий')}${toggle('allowTerminal','Терминал','Команды KNFS и запуск кода в песочнице')}${toggle('allowFocus','Фокус','Запуск таймера фокуса')}</section><section class="agent-settings-section"><h2>Чаты и интерфейс</h2>${toggle('saveHistory','Сохранять переписку','При выключении новые изменения чатов остаются только в текущем сеансе')}${toggle('showActions','Показывать журнал действий','Результаты инструментов и ссылки на файлы')}${toggle('autoOpen','Открывать приложения при работе','Показывать созданные заметки, задачи и календарь')}${toggle('autoScroll','Следовать за ответом','Прокручивать вниз, пока вы не листаете историю')}${toggle('enterSend','Отправлять по Enter','Shift+Enter добавляет новую строку; при выключении отправляйте кнопкой')}</section><footer class="agent-settings-footer"><button class="soft-button" data-action="agent-settings-reset">Сбросить настройки агента</button><button class="soft-button danger" data-action="agent-history-clear">Очистить историю чатов</button></footer></div>`;
}
