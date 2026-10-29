import { assetPath } from './assets.js';
import { migrateKNFS } from './knfs.js';
export function mergeBackup(state,data,uuid=()=>crypto.randomUUID()) {
  if(!Array.isArray(data?.notes)||!Array.isArray(data?.files)||data.files.length>3000||data.notes.length>3000)throw new Error('Это не резервная копия KarrentaOS');
  const files=data.files.filter(f=>typeof f?.id==='string'&&typeof f.name==='string'&&['folder','text','image','art'].includes(f.type));
  const source=new Map(files.map(f=>[f.id,f]));const ids=new Map();const imported=[];
  function mapFile(id,ancestors=new Set()) {
    if(ids.has(id))return ids.get(id);
    if(ancestors.has(id))return 'downloads';
    const f=source.get(id);if(!f)return ['home','docs','pictures','downloads','projects'].includes(id)?id:'downloads';
    const next=new Set(ancestors);next.add(id);
    const parent=source.has(f.parent)?mapFile(f.parent,next):['home','docs','pictures','downloads','projects'].includes(f.parent)?f.parent:'downloads';
    const item={name:f.name.slice(0,180),parent,type:f.type,content:typeof f.content==='string'?f.content:undefined,src:f.type==='image'&&/^(data:image\/(png|jpeg|webp|gif);base64,|\.\/(assets\/)?wallpaper\.png$)/.test(f.src||'')?assetPath(f.src):undefined,art:['landscape','abstract'].includes(f.art)?f.art:undefined,deleted:!!f.deleted,favorite:!!f.favorite};
    const same=[...state.files,...imported].find(x=>x.name===item.name&&x.parent===parent&&x.type===item.type&&x.content===item.content&&x.src===item.src&&x.art===item.art&&!!x.deleted===item.deleted);
    const mapped=same?.id||uuid();ids.set(id,mapped);if(!same)imported.push({id:mapped,...item});return mapped;
  }
  for(const id of source.keys())mapFile(id);
  state.files.push(...imported);
  for(const n of data.notes){if(typeof n?.title!=='string'||typeof n.body!=='string'||state.notes.some(x=>x.title===n.title&&x.body===n.body))continue;state.notes.push({id:uuid(),title:n.title,body:n.body,updated:Date.now(),fileId:ids.get(n.fileId)});}
  for(const t of Array.isArray(data.tasks)?data.tasks:[]){if(typeof t?.title==='string'&&!state.tasks.some(x=>x.title===t.title))state.tasks.push({id:uuid(),title:t.title.slice(0,180),done:!!t.done,priority:!!t.priority,due:/^\d{4}-\d{2}-\d{2}$/.test(t.due)?t.due:''});}
  state.events ||= [];
  for(const event of Array.isArray(data.events)?data.events:[])if(typeof event?.title==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(event.date)&&!state.events.some(x=>x.title===event.title&&x.date===event.date&&x.time===(event.time||'')))state.events.push({id:uuid(),title:event.title.slice(0,200),date:event.date,time:event.time||''});
  if(state.schemaVersion>=3)migrateKNFS(state,uuid);
  return imported.length;
}
