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
export const fileSummary=(fs,f)=>({id:f.id,name:f.name,type:f.type,path:fs.path(f.id)});
