import {test} from 'node:test';
import assert from 'node:assert/strict';
import { createKNFS, migrateKNFS } from '../web/core/knfs.js';
import { shellCommand, tokenize } from '../web/apps/terminal/shell.js';
import { agentSettings, approvalRequired } from '../web/agent/settings.js';
import { runWorkspaceTool } from '../web/agent/actions.js';
import { workArea, fitBounds, resizeBounds } from '../web/system/geometry.js';
import { genieFrames } from '../web/system/motion.js';
import { todayIso, validDate, addEvent, updateEvent, calendarAction } from '../web/apps/calendar.js';
import { mergeBackup } from '../web/core/backup.js';
function fixture(persist=()=>true){const state={schemaVersion:3,files:[{id:'docs',name:'Документы',parent:'home',type:'folder'},{id:'downloads',name:'Загрузки',parent:'home',type:'folder'}],notes:[],tasks:[],events:[]};let n=0;const fs=createKNFS(state,{persist,uuid:()=>`id-${++n}`});return {state,fs,persist,refresh(){},widgets(){},openFile(){}};}
test('KNFS shell resolves nested paths, parent directories, quoted Russian names and redirection',()=>{
  const {fs}=fixture(),session={cwd:'home'};
  shellCommand(fs,session,'mkdir "Мой проект"');shellCommand(fs,session,'cd "Мой проект"');shellCommand(fs,session,'mkdir src');shellCommand(fs,session,'echo "Привет мир" > "src/текст.txt"');shellCommand(fs,session,'echo Ещё >> "src/текст.txt"');
  assert.equal(fs.read('/home/guest/Мой проект/src/текст.txt'),'Привет мир\nЕщё\n');shellCommand(fs,session,'cd src');shellCommand(fs,session,'cd ..');assert.equal(fs.path(session.cwd),'/home/guest/Мой проект');
  assert.equal(fs.get('~/Мой проект/src/../src').name,'src');assert.throws(()=>fs.get('/etc/passwd'),/home\/guest/);assert.throws(()=>tokenize('"не закрыто'),/кавычки/);
});
test('notes and files share text and names through terminal and agent edits',()=>{
  const api=fixture(),note=api.fs.createNote('План','Первое');const id=note.fileId;
  shellCommand(api.fs,{cwd:'docs'},'write План.txt Второе');assert.equal(note.body,'Второе');
  note.body='Из редактора';assert.equal(api.fs.read(id),'Из редактора');api.fs.move(id,'/home/guest/Документы/Идея.txt');assert.equal(note.title,'Идея');
  runWorkspaceTool(api,'file_write',{path:api.fs.path(id),text:'Из агента'});assert.equal(note.body,'Из агента');
  const code=api.fs.create('app.js',{content:'42'});api.fs.ensureNote(code.id).title='updated.js';assert.equal(api.fs.get(code.id).name,'updated.js');
});
test('shell and agent paths cannot be confused with internal folder IDs',()=>{
  const api=fixture(),session={cwd:'home'};shellCommand(api.fs,session,'write docs my-data');assert.equal(shellCommand(api.fs,session,'cat docs'),'my-data');assert.equal(api.fs.get('docs').type,'folder');
  runWorkspaceTool(api,'file_write',{path:'downloads',text:'file named downloads'});assert.equal(runWorkspaceTool(api,'file_read',{path:'downloads'}).result.text,'file named downloads');
});
test('KNFS guards collisions and cycles, copies trees, and restores recoverable deletion',()=>{
  const {fs,state}=fixture(),a=fs.create('A',{type:'folder'}),b=fs.create('B',{type:'folder'},a.id),file=fs.create('x.txt',{content:'x'},b.id);
  assert.throws(()=>fs.move(a.id,b.id),/в себя/);assert.throws(()=>fs.create('a',{type:'folder'}),/имя/);
  fs.copy(a.id,'C');assert.equal(fs.read('C/B/x.txt'),'x');fs.trash(a.id);assert.throws(()=>fs.get(file.id),/корзине/);fs.restore(a.id);assert.equal(fs.read(file.id),'x');
  fs.trash(file.id);fs.trash(a.id);fs.restore(a.id);assert.equal(state.files.find(x=>x.id===file.id).deleted,true);
  fs.restore(file.id);assert.equal(fs.read(file.id),'x');
});
test('KNFS rolls back failed persistence instead of reporting success',()=>{
  let saved=true;const {fs,state}=fixture(()=>saved);const note=fs.createNote('Keep','old');saved=false;
  assert.throws(()=>fs.write(note.fileId,'new'),/сохранить/);assert.equal(fs.read(note.fileId),'old');assert.throws(()=>fs.create('lost.txt'),/сохранить/);assert.equal(state.files.some(f=>f.name==='lost.txt'),false);
});
test('legacy migration preserves divergent file/note versions and is repeatable',()=>{
  const state={files:[{id:'a',name:'Plan.txt',parent:'home',type:'text',content:'file text'}],notes:[{id:'n',title:'Plan',body:'note text',fileId:'a'}]};let n=0;
  migrateKNFS(state,()=>`new-${++n}`);state.schemaVersion=3;const fs=createKNFS(state),count=state.files.length;
  assert.equal(fs.read('a'),'file text');assert.equal(state.notes[0].body,'note text');migrateKNFS(state);assert.equal(state.files.length,count);
  const serialized=JSON.parse(JSON.stringify(state));migrateKNFS(serialized);createKNFS(serialized);assert.equal(serialized.files.length,count);
});
test('schema 3 backup imports standalone old notes into KNFS once',()=>{
  const api=fixture(),backup={files:[],notes:[{title:'Из копии',body:'текст'}],events:[{title:'Встреча',date:'2026-10-30',time:'10:00'}]};
  mergeBackup(api.state,backup);api.fs.bindNotes();const count=api.state.files.length;mergeBackup(api.state,backup);api.fs.bindNotes();assert.equal(api.state.files.length,count);assert.equal(api.state.events.length,1);assert.equal(api.fs.read(api.state.notes[0].fileId),'текст');
});
test('manual, auto and full permission policies cover direct tools and shell overwrite paths',()=>{
  const {fs}=fixture();fs.create('x.txt',{content:'keep'});
  const manual=agentSettings({agentSettings:{access:'manual'}}),auto=agentSettings({}),full=agentSettings({agentSettings:{access:'full'}});
  assert.equal(approvalRequired(manual,'file_read',{path:'x.txt'},fs),false);assert.equal(approvalRequired(manual,'file_write',{path:'new.txt'},fs),true);
  assert.equal(approvalRequired(auto,'file_write',{path:'new.txt'},fs),false);assert.equal(approvalRequired(auto,'file_write',{path:'x.txt'},fs),true);assert.equal(approvalRequired(auto,'file_write',{path:'x.txt',append:true},fs),false);
  assert.equal(approvalRequired(auto,'file_move',{},fs),true);assert.equal(approvalRequired(auto,'terminal_run',{command:'echo x > x.txt'},fs),true);assert.equal(approvalRequired(full,'file_trash',{},fs),false);
  assert.equal(agentSettings({agentSettings:{maxRounds:999,maxCalls:-5,access:'root'}}).maxRounds,100);assert.equal(agentSettings({agentSettings:{maxCalls:-5}}).maxCalls,1);
});
test('agent file reads paginate, task changes validate and calendar updates preserve IDs',()=>{
  const api=fixture();api.fs.create('long.txt',{content:'abcdefgh'});const r=runWorkspaceTool(api,'file_read',{path:'long.txt',offset:2,limit:3});assert.equal(r.result.text,'cde');assert.equal(r.result.next,5);
  api.state.tasks.push({id:'task',title:'Old',due:'',done:false});assert.throws(()=>runWorkspaceTool(api,'task_update',{id:'task',due:'2026-02-30'}),/дата/);runWorkspaceTool(api,'task_update',{id:'task',title:'New',done:true});assert.equal(api.state.tasks[0].title,'New');
  const e=addEvent(api,{date:'2026-10-30',title:'Встреча'});runWorkspaceTool(api,'calendar_update',{id:e.id,time:'12:30'});assert.equal(api.state.events[0].id,e.id);assert.equal(api.state.events[0].time,'12:30');
});
test('workspace geometry adapts all resize edges to Dock position',()=>{
  for(const side of ['bottom','top','left','right']){
    const vp={width:1440,height:900};vp.area=workArea(vp,{dockPosition:side,dockSize:48},{width:48,height:48});
    const r=fitBounds({left:0,top:0,width:2000,height:2000},vp);assert.equal(r.left,vp.area.left);assert.equal(r.top,vp.area.top);assert.ok(r.left+r.width<=vp.area.right);assert.ok(r.top+r.height<=vp.area.bottom);
    for(const edge of ['n','s','e','w','ne','nw','se','sw']){const resized=resizeBounds(r,edge,2000,-2000,vp);assert.ok(resized.left>=vp.area.left);assert.ok(resized.top>=vp.area.top);assert.ok(resized.left+resized.width<=vp.area.right);assert.ok(resized.top+resized.height<=vp.area.bottom);}
  }
  const left=workArea({width:1440,height:900},{dockPosition:'left',dockSize:56});assert.equal(left.left,74);
});
test('genie keyframes reverse with monotonic timing for all Dock sides',()=>{
  const rect={left:200,top:100,width:600,height:400},target={x:30,y:450};
  for(const side of ['left','right','bottom','top']){const a=genieFrames(rect,target,side),b=genieFrames(rect,target,side,true);assert.equal(a[0].opacity,1);assert.equal(b.at(-1).opacity,1);assert.equal(a.at(-1).transform,b[0].transform);assert.ok(b.every((f,i)=>i===0||f.offset>=b[i-1].offset));}
});
test('calendar uses selected time zone, rejects nonexistent days and navigates weeks across years',()=>{
  const now=new Date('2026-12-31T22:30:00Z');assert.equal(todayIso('Europe/Minsk',now),'2027-01-01');assert.equal(todayIso('UTC',now),'2026-12-31');assert.equal(validDate('2026-02-30'),false);
  const api=fixture(),view={year:2026,month:11,day:29,mode:'week'};calendarAction(api,view,'calendar-next');assert.deepEqual({year:view.year,month:view.month,day:view.day},{year:2027,month:0,day:5});
  const e=addEvent(api,{date:'2026-10-30',title:'First'});assert.throws(()=>updateEvent(api,e.id,{date:'2026-02-30'}));assert.equal(api.state.events[0].date,'2026-10-30');
});

test('KNFS lookup index follows renames, deleted names, restore and rollback', () => {
  let save = true;
  const {fs,state} = fixture(() => save);
  const old = fs.create('Пример.txt');
  assert.equal(fs.get('~/ПРИМЕР.txt').id, old.id);
  fs.move(old.id, 'Moved.txt');
  assert.equal(fs.exists('~/пример.txt'), false);
  fs.trash(old.id);
  const fresh = fs.create('moved.TXT');
  assert.equal(fs.get('~/Moved.txt').id, fresh.id);
  assert.equal(fs.get('~/Moved.txt', 'home', true).id, old.id);
  fs.restore(old.id);
  assert.equal(fs.get('~/Moved (1).txt').id, old.id);
  save = false;
  assert.throws(() => fs.move(fresh.id, 'rollback.txt'), {code:'ENOSPC'});
  assert.equal(fs.get('~/Moved.txt').id, fresh.id);
  assert.equal(fs.exists('~/rollback.txt'), false);
  state.files = state.files.map(f => f.id === fresh.id ? {...f,name:'external.txt'} : f);
  assert.equal(fs.get('~/external.txt').id, fresh.id);
});

test('Migration retains existing notes and fills gaps in case-insensitive duplicate names', () => {
  const {state} = fixture();
  state.files.push({id:'existing',parent:'docs',type:'text',name:'Memo (2).txt',content:'keep'});
  state.notes = [{fileId:'existing'}, ...['Memo','memo','MEMO'].map(title=>({title,body:title}))];
  migrateKNFS(state);
  assert.deepEqual(state.files.slice(-4).map(f=>f.name),['Memo (2).txt','Memo.txt','memo (1).txt','MEMO (3).txt']);
  assert.deepEqual(state.files.slice(-4).map(f=>f.content),['keep','Memo','memo','MEMO']);
  migrateKNFS(state);
  assert.equal(state.files.length,6);
});
