import { renderWindowsView } from './view.js';
import { api, ui } from '../extras-shared.js';

let bridgeToken = '';
export function renderWindows() {return renderWindowsView(api,ui.windows);}
async function bridge(path,options={}) {
  const res=await fetch('/bridge/'+path,{...options,headers:{'Content-Type':'application/json','X-Karrenta-Token':bridgeToken,...options.headers},signal:AbortSignal.timeout(10000)});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Не удалось подключиться');return data;
}
export async function loadBridge() {ui.windows.status=await bridge('status');ui.windows.files=(await bridge('files?path='+encodeURIComponent(ui.windows.path||''))).files;}
export async function windowsClick(action, key) {
  if(action.startsWith('bridge-')) {
    const w=ui.windows;w.error='';
    try {
      if(action==='bridge-connect'){w.busy=true;api.refresh('windows');const session=await (await fetch('/bridge/session',{signal:AbortSignal.timeout(5000)})).json();bridgeToken=session.token;await loadBridge();w.connected=true;}
      if(action==='bridge-refresh')await loadBridge();
      if(action==='bridge-nav'){const old=w.path;w.path=key;try{await loadBridge();}catch(error){w.path=old;throw error;}}
      if(action==='bridge-native-folder')await bridge('open-folder',{method:'POST',body:JSON.stringify({path:w.path||''})});
      if(action==='bridge-native-file')await bridge('open-file',{method:'POST',body:JSON.stringify({path:key})});
      if(action==='bridge-disconnect'){bridgeToken='';Object.assign(w,{connected:false,status:null,files:[],clipboard:''});}
      if(action==='bridge-open'){await bridge('open',{method:'POST',body:JSON.stringify({app:key})});api.toast('Приложение открыто в Windows');}
      if(action==='bridge-paste')w.clipboard=(await bridge('clipboard')).text;
      if(action==='bridge-copy'){await bridge('clipboard',{method:'POST',body:JSON.stringify({text:w.clipboard})});api.toast('Текст скопирован в Windows');}
      if(action==='bridge-import'){
        const f=await bridge('file?name='+encodeURIComponent(key));
        api.fs.importFile({name:f.name,type:f.type.startsWith('image/')?'image':'text',...(f.type.startsWith('image/')?{src:`data:${f.type};base64,${f.content}`}:{content:f.content})},'downloads');api.refresh('files');api.refresh('gallery');api.toast('Файл добавлен в Загрузки KNFS');
      }
    }catch(error){w.error=error.name==='TimeoutError'?'Сервер не отвечает. Запустите Start-Karrenta.cmd.':error.message;}
    finally{w.busy=false;api.refresh('windows');}
  }
}
export async function windowsSubmit(form, data) {
  if(form==='bridge-mkdir'){
    try{const name=String(data.get('name')||'').trim();if(/[\/\\]/.test(name)||!name)throw new Error('Укажите имя папки без разделителей');await bridge('folder',{method:'POST',body:JSON.stringify({path:[ui.windows.path,name].filter(Boolean).join('/')})});await loadBridge();api.refresh('windows');}catch(e){ui.windows.error=e.message;api.refresh('windows');}return;
  }
  if(form==='bridge-export'){
    try{
      const file=api.fs.get(String(data.get('file')));let content=file.content,encoding;
      if(file.type==='image'){
        let src=file.src;if(!src.startsWith('data:')){const blob=await(await fetch(src)).blob();src=await new Promise((yes,no)=>{const r=new FileReader();r.onload=()=>yes(r.result);r.onerror=no;r.readAsDataURL(blob);});}
        content=src.split(',')[1];encoding='base64';
      }
      let name=file.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,130);if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='Файл-'+name;
      const result=await bridge('export',{method:'POST',body:JSON.stringify({name:[ui.windows.path,name].filter(Boolean).join('/'),content,encoding})});await loadBridge();api.toast('Отправлено в Windows: '+result.name);
    }catch(e){ui.windows.error=e.message;}api.refresh('windows');
  }
}
