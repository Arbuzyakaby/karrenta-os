// A small KNFS shell parser; this never delegates commands to the host OS.
import { pathRef } from '../../core/knfs.js';
export function tokenize(source) {
  const result=[];let value='',quote='',started=false;
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(c==='\\'&&quote!=="'"&&i+1<source.length&&/[\s"'\\]/.test(source[i+1])){value+=source[++i];started=true;continue;}
    if(quote){if(c===quote)quote='';else value+=c;started=true;continue;}
    if(c==='"'||c==="'"){quote=c;started=true;continue;}
    if(/\s/.test(c)){if(started){result.push(value);value='';started=false;}continue;}
    if(c==='>'){if(started){result.push(value);value='';started=false;}result.push(source[i+1]==='>'?(i++,'>>'):'>');continue;}
    value+=c;started=true;
  }
  if(quote)throw new Error('Закройте кавычки');if(started)result.push(value);return result;
}
export function shellCommand(fs,session,source){
  const [word,...args]=tokenize(source),cmd=word?.toLowerCase(),cwd=session.cwd||'home';
  const referenceCommands=new Set(['ls','cd','cat','touch','mkdir','write','cp','mv','rm','trash','head','wc']);
  if(referenceCommands.has(cmd)&&args[0])args[0]=pathRef(args[0]);
  if(['cp','mv','grep'].includes(cmd)&&args[1])args[1]=pathRef(args[1]);
  const arg=()=>{if(!args[0])throw new Error('Укажите путь');return args[0];};
  switch(cmd){
    case 'pwd':return fs.path(cwd);
    case 'ls':return fs.list(args[0]||cwd,cwd).map(f=>(f.type==='folder'?'▸ ':'  ')+f.name).join('\n')||'Папка пуста';
    case 'cd':{const f=fs.get(args[0]||'~',cwd);if(f.type!=='folder')throw new Error('Это не папка');session.cwd=f.id;return '';}
    case 'cat':return fs.read(arg(),cwd);
    case 'touch':{try{fs.get(arg(),cwd);return 'Уже существует: '+args[0];}catch(e){if(e.code!=='ENOENT')throw e;}return 'Создано: '+fs.path(fs.create(args[0],{},cwd).id);}
    case 'mkdir':return 'Создано: '+fs.path(fs.create(arg(),{type:'folder'},cwd).id);
    case 'write':return 'Записано: '+fs.path(fs.write(arg(),args.slice(1).join(' ').replace(/\\n/g,'\n'),{cwd}).id);
    case 'echo':{const at=args.findIndex(a=>a==='>'||a==='>>');if(at<0)return args.join(' ').replace(/\\n/g,'\n');if(at!==args.length-2)throw new Error('Использование: echo текст > путь');return 'Записано: '+fs.path(fs.write(pathRef(args[at+1]),args.slice(0,at).join(' ').replace(/\\n/g,'\n')+'\n',{cwd,append:args[at]==='>>'}).id);}
    case 'cp':case 'mv':if(args.length!==2)throw new Error('Укажите исходный и новый путь');return fs.path(fs[cmd==='cp'?'copy':'move'](args[0],args[1],cwd).id);
    case 'rm':case 'trash':{const f=fs.trash(arg(),cwd);return 'В корзине: '+f.name+' · id: '+f.id;}
    case 'restore':return fs.path(fs.restore(arg()).id);
    case 'head':return fs.read(arg(),cwd).split('\n').slice(0,Math.max(1,Number(args[1])||10)).join('\n');
    case 'grep':if(args.length<2)throw new Error('Использование: grep текст путь');return fs.read(args[1],cwd).split('\n').flatMap((line,i)=>line.includes(args[0])?[`${i+1}: ${line}`]:[]).join('\n')||'Совпадений нет';
    case 'wc':{const text=fs.read(arg(),cwd);return `${text?text.split('\n').length:0} строк, ${text.split(/\s+/).filter(Boolean).length} слов, ${text.length} симв.`;}
    default:return undefined;
  }
}
