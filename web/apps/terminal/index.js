import { api, local, activeFiles } from '../shared.js';
import { esc, apps } from '../../ui/icons.js';
import { pathRef } from '../../core/knfs.js';
import { runInSandbox, pythonWorker } from './sandbox.js';
import { tokenize, shellCommand } from './shell.js';
import { openFile } from '../files/index.js';
import { calculate } from '../calculator.js';
import { release } from '../../core/release.js';

function terminalCwd(){try{api.fs.get(local.terminal.cwd);}catch{local.terminal.cwd='home';}return local.terminal.cwd;}
export function renderTerminal() {
  return `<div class="terminal-layout"><div class="terminal-output" aria-live="polite">${local.terminal.lines.map(line => `<div class="terminal-line ${line.kind || ''}">${esc(line.text)}</div>`).join('')}</div><form class="terminal-prompt" data-form="terminal"><span>guest@karrenta</span><span class="terminal-path">${esc(api.fs.path(terminalCwd()).replace('/home/guest','~'))}</span><span>❯</span><input name="command" aria-label="Команда терминала" autocomplete="off" spellcheck="false"></form></div>`;
}
async function runTerminalFile(name) {
  const s = local.terminal;
  let target;try { target=api.fs.get(pathRef(name),s.cwd); } catch { /* Report below. */ }
  let output, error = false;
  if (!target || target.type !== 'text') { output = 'Файл не найден: ' + name; error = true; }
  else if (!/\.(js|py)$/i.test(target.name)) { output = 'В песочнице запускаются только .js и .py файлы'; error = true; }
  else { ({ output, error } = /\.py$/i.test(target.name) ? await runInSandbox(target.content, pythonWorker, 30000) : await runInSandbox(target.content)); output ||= '(нет вывода)'; }
  s.lines.push({ text: output, kind: error ? 'error' : '' });
  s.lines = s.lines.slice(-120);
  api.refresh('terminal');
  return output;
}
export function terminalRun(command) {
  const s=local.terminal,raw=command.trim();if(!raw)return '';terminalCwd();
  s.history.push(raw);s.cursor=s.history.length;s.lines.push({text:api.fs.path(s.cwd)+' ❯ '+raw,kind:'command'});
  let output='',error=false;
  try {
    const [word,...args]=tokenize(raw),cmd=word.toLowerCase();
    if(cmd==='run')return runTerminalFile(args[0]);
    const result=shellCommand(api.fs,s,raw);
    if(result!==undefined)output=result;
    else if(cmd==='help')output='KNFS · '+api.fs.path(s.cwd)+'\n\nls [путь] · cd [папка] · pwd · cat путь\ntouch путь · mkdir путь · write путь текст\necho текст > путь · echo текст >> путь\ncp откуда куда · mv откуда куда · rm путь · restore id\nhead путь [число] · grep текст путь · wc путь\nopen приложение|путь · run файл.js|файл.py\ncalc выражение · theme · date · whoami · neofetch · clear\n\nПути: /home/guest, ~, .., вложенные папки. Имена с пробелами заключайте в кавычки.';
    else if(cmd==='open'){const name=args.join(' ');if(apps[name])api.open(name);else openFile(api.fs.get(name,s.cwd).id);output='Открыто: '+name;}
    else if(cmd==='calc')output=String(calculate(args.join(' ')));
    else if(cmd==='clear')s.lines=[];
    else if(cmd==='theme'){api.state.settings.theme=api.state.settings.dark?'light':'dark';api.persist();api.applySettings();output='Оформление изменено';}
    else if(cmd==='date')output=new Date().toLocaleString('ru-RU',{timeZone:api.state.settings.clockZone||'Europe/Minsk'});
    else if(cmd==='whoami')output=api.state.settings.name+' (guest)';
    else if(cmd==='neofetch')output='k.  KarrentaOS '+release.version+'\nKNFS · '+release.codename+'\nФайлов: '+activeFiles().length+'\n'+api.fs.path(s.cwd);
    else throw new Error('Команда не найдена: '+word+'. Введите help.');
  } catch(e) {output=e.message;error=true;}
  if(output)s.lines.push({text:output,kind:error?'error':''});s.lines=s.lines.slice(-120);api.refresh('terminal');
  if(error)throw new Error(output);return output;
}
