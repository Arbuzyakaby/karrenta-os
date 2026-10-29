export function mergeBackup(state,data,uuid=()=>crypto.randomUUID()) {
  if(!Array.isArray(data?.notes)||!Array.isArray(data?.files)||data.files.length>3000||data.notes.length>3000)throw new Error('Это не резервная копия KarrentaOS');
  const files=data.files.filter(f=>typeof f?.id==='string'&&typeof f.name==='string'&&['folder','text','image','art'].includes(f.type));
  const ids=new Map();const entries=[];
  for(const file of files) {
    const existing=state.files.find(f=>f.id===file.id);
    const same=existing&&existing.name===file.name&&existing.type===file.type&&existing.content===file.content&&existing.src===file.src&&existing.parent===file.parent;
    ids.set(file.id,same?existing.id:uuid());
    if(!same)entries.push(file);
  }
  const imported=entries.map(f=>({id:ids.get(f.id),name:f.name.slice(0,180),parent:ids.get(f.parent)||(['home','docs','pictures','downloads','projects'].includes(f.parent)?f.parent:'downloads'),type:f.type,content:typeof f.content==='string'?f.content:undefined,src:f.type==='image'&&/^(data:image\/(png|jpeg|webp|gif);base64,|\.\/wallpaper.png$)/.test(f.src||'')?f.src:undefined,art:['landscape','abstract'].includes(f.art)?f.art:undefined,deleted:!!f.deleted,favorite:!!f.favorite}));
  for(const file of imported){const visited=new Set([file.id]);let parent=file.parent;while(parent&&parent!=='home'){if(visited.has(parent)){file.parent='downloads';break;}visited.add(parent);parent=imported.find(f=>f.id===parent)?.parent;}}
  state.files.push(...imported);
  for(const n of data.notes){if(typeof n?.title!=='string'||typeof n.body!=='string'||state.notes.some(x=>x.title===n.title&&x.body===n.body))continue;state.notes.push({id:uuid(),title:n.title,body:n.body,updated:Date.now(),fileId:ids.get(n.fileId)});}
  for(const t of Array.isArray(data.tasks)?data.tasks:[]){if(typeof t?.title==='string'&&!state.tasks.some(x=>x.title===t.title))state.tasks.push({id:uuid(),title:t.title.slice(0,180),done:!!t.done,priority:!!t.priority,due:/^\d{4}-\d{2}-\d{2}$/.test(t.due)?t.due:''});}
  return imported.length;
}
