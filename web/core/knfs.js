// KNFS: one tree shared by applications, the shell and the agent.
export const ROOT = '/home/guest';
export const pathRef = ref => typeof ref==='string'&&!ref.startsWith('/')&&!ref.startsWith('~')?'./'+ref:ref;
const TYPES = new Set(['folder', 'text', 'image', 'art']);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const titleOf = name => name.replace(/\.(txt|md)$/i, '');
export function validName(name) {
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 180 && !/[\/\\\x00-\x1f]/.test(name) && !['.', '..'].includes(name);
}
export function migrateKNFS(state, uuid = () => crypto.randomUUID()) {
  state.files ||= []; state.notes ||= [];
  const old = (Number(state.schemaVersion) || 1) < 3;
  for (const note of state.notes) {
    let file = state.files.find(f => f.id === note.fileId && f.type === 'text');
    if (file && old && typeof note.body === 'string' && note.body !== (file.content || '')) {
      file = null; // Keep both versions of a formerly divergent note.
    }
    if (!file) {
      const parent = state.files.some(f => f.id === 'docs' && !f.deleted) ? 'docs' : 'home';
      let name = (String(note.title || 'Заметка').replace(/[\/\\\x00-\x1f]/g, '_').trim().slice(0,150) || 'Заметка') + '.txt';
      const base = name; let n = 1;
      while (state.files.some(f => f.parent === parent && !f.deleted && f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) name = base.replace(/\.txt$/, ` (${n++}).txt`);
      file = { id: uuid(), name, parent, type: 'text', content: String(note.body || ''), updated: note.updated || Date.now() };
      state.files.push(file); note.fileId = file.id;
    }
  }
  return state;
}
export function createKNFS(state, { persist = () => true, changed = () => {}, uuid = () => crypto.randomUUID() } = {}) {
  const all = () => state.files;
  const get = (ref, cwd = 'home', deleted = false) => {
    if (ref === 'home') return { id:'home', name:'guest', parent:null, type:'folder' };
    const direct = all().find(f => f.id === ref);
    if (direct) { if (!deleted && direct.deleted) fail('ENOENT','Объект находится в корзине'); return direct; }
    if (typeof ref !== 'string' || !ref.length) fail('ENOENT','Укажите путь');
    let input = ref.replace(/^~(?=\/|$)/, ROOT);
    let current = input.startsWith('/') ? 'home' : cwd;
    if (input === '/' || input === '/home' || input === ROOT) return get('home');
    if (input.startsWith('/')) {
      if (!input.startsWith(ROOT + '/')) fail('EACCES','Путь должен находиться в /home/guest');
      input = input.slice(ROOT.length + 1);
    }
    for (const part of input.split('/').filter(Boolean)) {
      if (part === '.') continue;
      if (part === '..') { current = current === 'home' ? 'home' : (get(current, 'home', deleted).parent || 'home'); continue; }
      const parent = get(current, 'home', deleted);
      if (parent.type !== 'folder') fail('ENOTDIR','Это не папка');
      const found = all().find(f => f.parent === current && (deleted || !f.deleted) && f.name.toLocaleLowerCase() === part.toLocaleLowerCase());
      if (!found) fail('ENOENT','Не найдено: ' + part);
      current = found.id;
    }
    return get(current, 'home', deleted);
  };
  function path(ref) {
    const parts = [], seen = new Set(); let f = get(ref,'home',true);
    while (f.id !== 'home') {
      if (seen.has(f.id)) fail('EINVAL','Цикл в пути');
      seen.add(f.id); parts.unshift(f.name); f = get(f.parent,'home',true);
    }
    return ROOT + (parts.length ? '/' + parts.join('/') : '');
  }
  function parentFor(ref, cwd) {
    const split = String(ref).lastIndexOf('/');
    const name = split < 0 ? ref : ref.slice(split+1);
    if (!validName(name)) fail('EINVAL','Недопустимое имя файла');
    const parent = get(split < 0 ? cwd : ref.slice(0,split) || '/',cwd);
    if (parent.type !== 'folder') fail('ENOTDIR','Это не папка');
    return { parent:parent.id, name };
  }
  function available(parent, name, except) {
    if (all().some(f => !f.deleted && f.id !== except && f.parent === parent && f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) fail('EEXIST','Такое имя уже есть в папке');
  }
  function bindNotes() {
    for (const n of state.notes) {
      if (!all().some(f => f.id === n.fileId)) continue;
      Object.defineProperties(n, {
        body:{ enumerable:true, configurable:true, get:() => all().find(f=>f.id===n.fileId)?.content || '', set:value=>{const f=get(n.fileId,'home',true);f.content=String(value);f.updated=Date.now();} },
        title:{ enumerable:true, configurable:true, get:() => titleOf(all().find(f=>f.id===n.fileId)?.name || ''), set:value=>{ const f=get(n.fileId,'home',true); const ext=f.name.match(/\.[^.]+$/)?.[0] || '.txt'; const raw=String(value||'Без названия').replace(/[\/\\\x00-\x1f]/g,'_').trim().slice(0,150) || 'Без названия',name=raw.toLocaleLowerCase().endsWith(ext.toLocaleLowerCase())?raw:raw+ext;available(f.parent,name,f.id);f.name=name;} },
        deleted:{ enumerable:false, configurable:true, get:()=>Boolean(all().find(f=>f.id===n.fileId)?.deleted) },
      });
    }
  }
  let transaction = false;
  function commit(fn) {
    if (transaction) return fn();
    const snapshot = JSON.parse(JSON.stringify({ files:state.files, notes:state.notes }));
    try {
      transaction = true;
      const result = fn(); bindNotes();
      if (persist() === false) fail('ENOSPC','Не удалось сохранить. Освободите место или скачайте резервную копию.');
      changed(); return result;
    } catch (error) { state.files=snapshot.files;state.notes=snapshot.notes;bindNotes();throw error; } finally { transaction = false; }
  }
  function create(ref, data = {}, cwd = 'home') {
    return commit(()=>{const {parent,name}=parentFor(ref,cwd);available(parent,name);if(!TYPES.has(data.type||'text'))fail('EINVAL','Неизвестный тип');const file={...data,id:uuid(),parent,name,type:data.type||'text',created:Date.now(),updated:Date.now(),deleted:false};if(file.type==='text')file.content=String(file.content||'');all().push(file);return file;});
  }
  function inside(folder, target) { let id=target;const seen=new Set();while(id&&id!=='home'&&!seen.has(id)){if(id===folder)return true;seen.add(id);id=get(id,'home',true).parent;}return false; }
  function move(ref, destination, cwd='home') {
    return commit(()=>{const f=get(ref,cwd);if(f.id===state.desktopFolder)fail('EACCES','Это папка рабочего стола');if(f.id==='home')fail('EACCES','Корень нельзя переместить');let target;try{target=get(destination,cwd);}catch(e){if(e.code!=='ENOENT')throw e;}const dest=target?.type==='folder'?{parent:target.id,name:f.name}:parentFor(destination,cwd);if(target&&target.type!=='folder'&&target.id!==f.id)fail('EEXIST','Такое имя уже есть');if(inside(f.id,dest.parent))fail('EINVAL','Нельзя переместить папку в себя');available(dest.parent,dest.name,f.id);Object.assign(f,dest,{updated:Date.now()});return f;});
  }
  function subtree(id) { const result=[],queue=[id],seen=new Set();while(queue.length){const next=queue.shift();if(seen.has(next))continue;seen.add(next);const f=get(next,'home',true);result.push(f);queue.push(...all().filter(x=>x.parent===next).map(x=>x.id));}return result; }
  function trash(ref,cwd='home') { return commit(()=>{const f=get(ref,cwd);if(f.id===state.desktopFolder)fail('EACCES','Это папка рабочего стола');if(f.id==='home')fail('EACCES','Корень нельзя удалить');const group=uuid();for(const item of subtree(f.id))if(!item.deleted){item.deleted=true;item.trashGroup=group;item.deletedAt=Date.now();}return f;}); }
  function restore(ref) { return commit(()=>{const f=get(ref,'home',true);if(!f.deleted)return f;const group=f.trashGroup;if(!all().some(x=>x.id===f.parent&&!x.deleted&&x.type==='folder'))f.parent='home';f.name=uniqueName(f.parent,f.name);for(const x of subtree(f.id))if(x===f||!group||x.trashGroup===group){x.deleted=false;delete x.trashGroup;delete x.deletedAt;}return f;}); }
  function uniqueName(parent,name) { let out=name,n=1;const at=name.lastIndexOf('.'),base=at>0?name.slice(0,at):name,ext=at>0?name.slice(at):'';while(all().some(f=>!f.deleted&&f.parent===parent&&f.name.toLocaleLowerCase()===out.toLocaleLowerCase()))out=`${base} (${n++})${ext}`;return out; }
  function copy(ref,destination,cwd='home') {return commit(()=>{const f=get(ref,cwd);let target;try{target=get(destination,cwd);}catch(e){if(e.code!=='ENOENT')throw e;}const dest=target?.type==='folder'?{parent:target.id,name:f.name}:parentFor(destination,cwd);available(dest.parent,dest.name);if(inside(f.id,dest.parent))fail('EINVAL','Нельзя скопировать папку в себя');const mapping=new Map();let first;const live=[];const queue=[f.id],seen=new Set();while(queue.length){const next=queue.shift();if(seen.has(next))continue;seen.add(next);const item=get(next,'home',true);if(item.deleted)continue;live.push(item);queue.push(...all().filter(x=>x.parent===next&&!x.deleted).map(x=>x.id));}for(const item of live){const id=uuid();mapping.set(item.id,id);const clone={...item,id,parent:item.id===f.id?dest.parent:mapping.get(item.parent),name:item.id===f.id?dest.name:item.name,created:Date.now(),updated:Date.now()};all().push(clone);first ||= clone;}return first;});}
  function ensureNote(ref) { const f=get(ref);if(f.type!=='text')fail('EINVAL','Выберите текстовый файл');let n=state.notes.find(x=>x.fileId===f.id);if(!n){n={id:uuid(),fileId:f.id,updated:Date.now()};state.notes.push(n);bindNotes();}return n; }
  bindNotes();
  return {
    get,path,create,move,copy,trash,restore,uniqueName,ensureNote,bindNotes,
    toDesktop(ids, mode='copy') {
      const parent = state.desktopFolder, selected = [...new Set(ids)];
      return commit(()=>selected.filter(id=>!selected.some(other=>other!==id && inside(other,id))).map(id=>{
        const f = get(id);
        if (mode==='move' && f.parent===parent) return f;
        const dest = path(parent)+'/'+uniqueName(parent,f.name);
        return mode==='move' ? move(id,dest) : copy(id,dest);
      }));
    },
    list(ref='home',cwd='home'){const f=get(ref,cwd);if(f.type!=='folder')fail('ENOTDIR','Это не папка');return all().filter(x=>!x.deleted&&x.parent===f.id);},
    search(query){const q=String(query).toLocaleLowerCase();return all().filter(f=>!f.deleted&&`${f.name}\n${f.content||''}`.toLocaleLowerCase().includes(q));},
    read(ref,cwd='home'){const f=get(ref,cwd);if(f.type!=='text')fail('EISDIR','Выберите текстовый файл');return f.content||'';},
    write(ref,content,{cwd='home',append=false}={}){let f;try{f=get(ref,cwd);}catch(e){if(e.code!=='ENOENT')throw e;}if(!f)return create(ref,{content:String(content)},cwd);return commit(()=>{if(f.type!=='text')fail('EINVAL','Это не текстовый файл');f.content=(append?f.content||'':'')+String(content);f.updated=Date.now();for(const n of state.notes)if(n.fileId===f.id)n.updated=f.updated;return f;});},
    createNote(title='Новая заметка',body=''){const parent=all().some(f=>f.id==='docs'&&!f.deleted)?'docs':'home';const raw=String(title||'Новая заметка').replace(/[\/\\\x00-\x1f]/g,'_').trim().slice(0,150)||'Новая заметка';const name=uniqueName(parent,raw+'.txt');return commit(()=>{const f={id:uuid(),parent,name,type:'text',content:String(body??''),updated:Date.now()};all().push(f);return ensureNote(f.id);});},
    emptyTrash(){return commit(()=>{state.files=all().filter(f=>!f.deleted);state.notes=state.notes.filter(n=>state.files.some(f=>f.id===n.fileId));});},
    importFile(data,parent='downloads'){return create(uniqueName(parent,data.name),data,parent);},
  };
}
