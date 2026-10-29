// Песочница для JavaScript: код выполняется в отдельном Web Worker. У него нет DOM, localStorage и файлов KarrentaOS,
// а сеть и часть API заменены на undefined. Это не граница безопасности браузера, а защита от случайных сбоев.
function sandboxWorker() {
  const text = value => typeof value === 'string' ? value : (() => { try { return JSON.stringify(value); } catch { return String(value); } })();
  const write = (kind, args) => postMessage({ kind, text: args.map(text).join(' ') });
  self.console = { log: (...args) => write('out', args), info: (...args) => write('out', args), warn: (...args) => write('out', args), error: (...args) => write('err', args) };
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches']) {
    try { Object.defineProperty(self, name, { value: undefined, configurable: true }); } catch { /* В этом браузере свойство не переопределяется. */ }
  }
  onmessage = event => {
    try { (0, eval)(event.data); postMessage({ kind: 'done', error: false }); }
    catch (error) { postMessage({ kind: 'err', text: String(error && error.message || error) }); postMessage({ kind: 'done', error: true }); }
  };
}
export // Python работает в Pyodide внутри того же Web Worker-песочницы. Сам Pyodide загружается с jsdelivr один раз за сеанс вкладки.
// После загрузки сеть и файловые API скрываются от пользовательского кода, как и в песочнице JavaScript.
function pythonWorker() {
  const send = (kind, text) => postMessage({ kind, text: String(text) });
  onmessage = async event => {
    try {
      const { loadPyodide } = await import('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs');
      const python = await loadPyodide({ stdout: line => send('out', line), stderr: line => send('err', line) });
      for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches']) {
        try { Object.defineProperty(self, name, { value: undefined, configurable: true }); } catch { /* В этом браузере свойство не переопределяется. */ }
      }
      await python.runPythonAsync(event.data);
      postMessage({ kind: 'done', error: false });
    } catch (error) {
      send('err', error.message || error);
      postMessage({ kind: 'done', error: true });
    }
  };
}
export function runInSandbox(code, source = sandboxWorker, limit = 3000) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([`(${source})()`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const lines = []; let finished = false;
    const finish = (error, note) => {
      if (finished) return; finished = true;
      clearTimeout(timer); worker.terminate(); URL.revokeObjectURL(url);
      if (note) lines.push(note);
      resolve({ output: lines.join('\n').slice(0, 4000), error });
    };
    const timer = setTimeout(() => finish(true, 'Остановлено: программа работала дольше ' + limit / 1000 + ' секунд.'), limit);
    worker.onmessage = ({ data }) => {
      if (data.kind === 'done') return finish(data.error);
      if (lines.length < 200) lines.push(data.kind === 'err' ? 'Ошибка: ' + data.text : data.text);
    };
    worker.onerror = event => finish(true, 'Ошибка: ' + (event.message || 'не удалось запустить'));
    worker.postMessage(code);
  });
}
