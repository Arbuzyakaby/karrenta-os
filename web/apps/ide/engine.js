// KarrentaOS 6.0 — Чистый движок «Студии кода» (без зависимостей от DOM).
// Определение языка, быстрая однопроходная подсветка синтаксиса, извлечение символов,
// отступы/автоотступ и подсчёт строк/позиции курсора.

export function escHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    ch === '&' ? '&amp;'
      : ch === '<' ? '&lt;'
        : ch === '>' ? '&gt;'
          : ch === '"' ? '&quot;'
            : '&#39;'
  ));
}

const EXT_LANG = {
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  jsx: 'js',
  ts: 'ts',
  tsx: 'ts',
  rs: 'rust',
  py: 'python',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
  md: 'markdown',
  markdown: 'markdown',
  sh: 'sh',
  bash: 'sh',
};

const LANG_BADGES = {
  js: { label: 'JS', color: '#ca8a04' },
  ts: { label: 'TS', color: '#2563eb' },
  rust: { label: 'RS', color: '#c2410c' },
  python: { label: 'PY', color: '#2b6cb0' },
  html: { label: 'HTML', color: '#dc4c2e' },
  css: { label: 'CSS', color: '#1d64d8' },
  json: { label: 'JSON', color: '#0d9488' },
  markdown: { label: 'MD', color: '#475569' },
  sh: { label: 'SH', color: '#15803d' },
  text: { label: 'TXT', color: '#64748b' },
};

export function detectLang(path) {
  const clean = String(path ?? '').trim().replace(/\\/g, '/');
  const base = clean.split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return 'text';
  const ext = base.slice(dot + 1).toLowerCase();
  return EXT_LANG[ext] || 'text';
}

export function langBadge(lang) {
  return LANG_BADGES[lang] || LANG_BADGES.text;
}

const wrap = (cls, text) => `<span class="${cls}">${escHtml(text)}</span>`;

function readQuoted(src, i, quote, allowMultiline = false) {
  let j = i + 1;
  while (j < src.length) {
    const ch = src[j];
    if (ch === '\\' && j + 1 < src.length) {
      j += 2;
      continue;
    }
    if (!allowMultiline && ch === '\n') break;
    if (ch === quote) {
      j++;
      break;
    }
    j++;
  }
  return j;
}

function readBlockComment(src, i, endSeq = '*/') {
  const end = src.indexOf(endSeq, i + 2);
  return end === -1 ? src.length : end + endSeq.length;
}

function readLineComment(src, i) {
  const nl = src.indexOf('\n', i);
  return nl === -1 ? src.length : nl;
}

function readIdent(src, i) {
  let j = i;
  while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
  return j;
}

function isIdentStart(ch) {
  return ch !== undefined && /[A-Za-z_$]/.test(ch);
}

function isDigit(ch) {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

const JS_KW = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'from', 'function', 'get', 'if', 'implements',
  'import', 'in', 'instanceof', 'interface', 'let', 'namespace', 'new', 'null',
  'of', 'package', 'private', 'protected', 'public', 'readonly', 'return',
  'satisfies', 'set', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
  'abstract', 'as', 'declare', 'infer', 'keyof', 'override',
]);

const JS_TYPES = new Set([
  'any', 'unknown', 'never', 'string', 'number', 'boolean', 'bigint', 'symbol',
  'object', 'Array', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Record',
  'Date', 'RegExp', 'Error', 'JSON', 'Math', 'Object', 'Number', 'String',
  'Boolean', 'Symbol', 'Console', 'Document', 'Window',
]);

const RUST_KW = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
  'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop',
  'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self',
  'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where',
  'while',
]);

const RUST_TYPES = new Set([
  'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
  'u8', 'u16', 'u32', 'u64', 'u128', 'usize',
  'f32', 'f64', 'bool', 'char', 'str', 'String',
  'Vec', 'Option', 'Result', 'Box', 'Arc', 'Rc', 'RefCell', 'Cell',
  'HashMap', 'HashSet', 'BTreeMap', 'BTreeSet', 'Path', 'PathBuf',
  'Some', 'None', 'Ok', 'Err',
]);

const PY_KW = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'case', 'class', 'continue',
  'def', 'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from',
  'global', 'if', 'import', 'in', 'is', 'lambda', 'match', 'None', 'nonlocal',
  'not', 'or', 'pass', 'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
]);

const PY_TYPES = new Set([
  'int', 'float', 'str', 'bool', 'bytes', 'list', 'dict', 'set', 'tuple',
  'object', 'Any', 'Optional', 'List', 'Dict', 'Set', 'Tuple', 'Union',
]);

const SH_KW = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done',
  'case', 'esac', 'in', 'function', 'return', 'exit', 'export', 'local',
  'readonly', 'source', 'echo', 'printf', 'cd', 'ls', 'mkdir', 'rm', 'cp', 'mv',
  'cat', 'grep', 'sed', 'awk', 'true', 'false', 'set', 'unset', 'test', 'read',
]);

function readNumber(src, i) {
  let j = i;
  if (src[j] === '0' && /[xXbBoO]/.test(src[j + 1] || '')) {
    j += 2;
    while (j < src.length && /[0-9a-fA-F_]/.test(src[j])) j++;
    return j;
  }
  while (j < src.length && /[0-9_]/.test(src[j])) j++;
  if (src[j] === '.' && isDigit(src[j + 1])) {
    j++;
    while (j < src.length && /[0-9_]/.test(src[j])) j++;
  }
  if ((src[j] === 'e' || src[j] === 'E')) {
    let k = j + 1;
    if (src[k] === '+' || src[k] === '-') k++;
    if (isDigit(src[k])) {
      j = k;
      while (j < src.length && /[0-9_]/.test(src[j])) j++;
    }
  }
  while (j < src.length && /[a-zA-Z0-9_]/.test(src[j])) {
    if (src[j] === 'n' || /^[uif](8|16|32|64|128|size)$/.test(src.slice(j, j + 5))) {
      j += src[j] === 'n' ? 1 : (src.slice(j, j + 5).match(/^[uif](8|16|32|64|128|size)/)?.[0].length || 1);
      break;
    }
    break;
  }
  return j;
}

function nextNonSpaceChar(src, i) {
  let j = i;
  while (j < src.length && (src[j] === ' ' || src[j] === '\t')) j++;
  return src[j] || '';
}

function highlightCLike(src, kwSet, typeSet, mode) {
  const out = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push(escHtml(plain));
      plain = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    // Comments
    if (ch === '/' && next === '/') {
      flush();
      const end = readLineComment(src, i);
      out.push(wrap('tok-com', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      flush();
      const end = readBlockComment(src, i, '*/');
      out.push(wrap('tok-com', src.slice(i, end)));
      i = end;
      continue;
    }

    // Rust attributes #[...] / #![...]
    if (mode === 'rust' && ch === '#' && (next === '[' || (next === '!' && src[i + 2] === '['))) {
      flush();
      let end = i + (next === '!' ? 3 : 2);
      let depth = 1;
      while (end < src.length && depth > 0) {
        if (src[end] === '[') depth++;
        else if (src[end] === ']') depth--;
        end++;
      }
      out.push(wrap('tok-attr', src.slice(i, end)));
      i = end;
      continue;
    }

    // Rust raw string r#"..."#
    if (mode === 'rust' && ch === 'r' && (next === '"' || next === '#')) {
      let h = i + 1;
      while (h < src.length && src[h] === '#') h++;
      if (src[h] === '"') {
        flush();
        const hashes = '#'.repeat(h - i - 1);
        const closer = '"' + hashes;
        const idx = src.indexOf(closer, h + 1);
        const end = idx === -1 ? src.length : idx + closer.length;
        out.push(wrap('tok-str', src.slice(i, end)));
        i = end;
        continue;
      }
    }

    // Strings
    if (ch === '"' || (ch === '`' && mode === 'js')) {
      flush();
      const end = readQuoted(src, i, ch, ch === '`');
      out.push(wrap('tok-str', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '\'') {
      if (mode === 'rust') {
        // Distinguish char literal ('a', '\n') from lifetime ('static, 'a)
        const m = src.slice(i).match(/^'(?:\\.|[^'\\\n])'/);
        if (m) {
          flush();
          out.push(wrap('tok-str', m[0]));
          i += m[0].length;
          continue;
        }
        const lf = src.slice(i).match(/^'[A-Za-z_][A-Za-z0-9_]*/);
        if (lf) {
          flush();
          out.push(wrap('tok-type', lf[0]));
          i += lf[0].length;
          continue;
        }
      } else {
        flush();
        const end = readQuoted(src, i, '\'', false);
        out.push(wrap('tok-str', src.slice(i, end)));
        i = end;
        continue;
      }
    }

    // Numbers
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      flush();
      const end = readNumber(src, i);
      out.push(wrap('tok-num', src.slice(i, end)));
      i = end;
      continue;
    }

    // Identifiers
    if (isIdentStart(ch)) {
      const end = readIdent(src, i);
      const word = src.slice(i, end);
      const after = nextNonSpaceChar(src, end);
      flush();
      if (kwSet.has(word)) {
        out.push(wrap('tok-kw', word));
      } else if (mode === 'rust' && src[end] === '!') {
        out.push(wrap('tok-fn', word + '!'));
        i = end + 1;
        continue;
      } else if (after === '(') {
        out.push(wrap('tok-fn', word));
      } else if (typeSet.has(word) || (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1)) {
        out.push(wrap('tok-type', word));
      } else {
        out.push(escHtml(word));
      }
      i = end;
      continue;
    }

    plain += ch;
    i++;
  }
  flush();
  return out.join('');
}

function highlightPython(src) {
  const out = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push(escHtml(plain));
      plain = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '#') {
      flush();
      const end = readLineComment(src, i);
      out.push(wrap('tok-com', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '@') {
      const m = src.slice(i).match(/^@[A-Za-z_][A-Za-z0-9_.]*/);
      if (m) {
        flush();
        out.push(wrap('tok-attr', m[0]));
        i += m[0].length;
        continue;
      }
    }
    // Prefixed strings f"...", r'...', triple quotes
    let strPrefix = '';
    if (/[fFbBrRuU]/.test(ch) && (src[i + 1] === '"' || src[i + 1] === '\'')) {
      strPrefix = ch;
    }
    const qStart = strPrefix ? i + 1 : i;
    const qc = src[qStart];
    if (qc === '"' || qc === '\'') {
      flush();
      const triple = src.slice(qStart, qStart + 3) === qc.repeat(3);
      let end;
      if (triple) {
        const idx = src.indexOf(qc.repeat(3), qStart + 3);
        end = idx === -1 ? src.length : idx + 3;
      } else {
        end = readQuoted(src, qStart, qc, false);
      }
      out.push(wrap('tok-str', src.slice(i, end)));
      i = end;
      continue;
    }
    if (isDigit(ch)) {
      flush();
      const end = readNumber(src, i);
      out.push(wrap('tok-num', src.slice(i, end)));
      i = end;
      continue;
    }
    if (isIdentStart(ch)) {
      const end = readIdent(src, i);
      const word = src.slice(i, end);
      const after = nextNonSpaceChar(src, end);
      flush();
      if (PY_KW.has(word)) out.push(wrap('tok-kw', word));
      else if (after === '(') out.push(wrap('tok-fn', word));
      else if (PY_TYPES.has(word) || (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1)) out.push(wrap('tok-type', word));
      else out.push(escHtml(word));
      i = end;
      continue;
    }
    plain += ch;
    i++;
  }
  flush();
  return out.join('');
}

function highlightJson(src) {
  const out = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push(escHtml(plain));
      plain = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '"') {
      flush();
      const end = readQuoted(src, i, '"', false);
      const after = nextNonSpaceChar(src, end);
      const cls = after === ':' ? 'tok-attr' : 'tok-str';
      out.push(wrap(cls, src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '-' && isDigit(src[i + 1]) || isDigit(ch)) {
      flush();
      let end = ch === '-' ? i + 1 : i;
      end = readNumber(src, end);
      out.push(wrap('tok-num', src.slice(i, end)));
      i = end;
      continue;
    }
    if (isIdentStart(ch)) {
      const end = readIdent(src, i);
      const word = src.slice(i, end);
      flush();
      if (word === 'true' || word === 'false' || word === 'null') {
        out.push(wrap('tok-kw', word));
      } else {
        out.push(escHtml(word));
      }
      i = end;
      continue;
    }
    plain += ch;
    i++;
  }
  flush();
  return out.join('');
}

function highlightCss(src) {
  const out = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push(escHtml(plain));
      plain = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '/' && src[i + 1] === '*') {
      flush();
      const end = readBlockComment(src, i, '*/');
      out.push(wrap('tok-com', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '"' || ch === '\'') {
      flush();
      const end = readQuoted(src, i, ch, false);
      out.push(wrap('tok-str', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '@') {
      const m = src.slice(i).match(/^@[A-Za-z-]+/);
      if (m) {
        flush();
        out.push(wrap('tok-kw', m[0]));
        i += m[0].length;
        continue;
      }
    }
    if (ch === '!' && src.slice(i, i + 10).toLowerCase() === '!important') {
      flush();
      out.push(wrap('tok-kw', src.slice(i, i + 10)));
      i += 10;
      continue;
    }
    if (ch === '#') {
      const m = src.slice(i).match(/^#[0-9a-fA-F]{3,8}\b/);
      if (m) {
        flush();
        out.push(wrap('tok-num', m[0]));
        i += m[0].length;
        continue;
      }
    }
    if (isDigit(ch) || (ch === '.' && isDigit(src[i + 1]))) {
      const m = src.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:px|rem|em|vh|vw|vmin|vmax|cqi|cqb|%|s|ms|deg|rad|fr|ch|ex)?/);
      if (m) {
        flush();
        out.push(wrap('tok-num', m[0]));
        i += m[0].length;
        continue;
      }
    }
    if (/[A-Za-z-]/.test(ch)) {
      const m = src.slice(i).match(/^(?:--)?[A-Za-z_][A-Za-z0-9_-]*/);
      if (m) {
        const word = m[0];
        const end = i + word.length;
        const after = nextNonSpaceChar(src, end);
        flush();
        if (after === '(') out.push(wrap('tok-fn', word));
        else if (after === ':') out.push(wrap('tok-attr', word));
        else if (word.startsWith('--')) out.push(wrap('tok-type', word));
        else out.push(escHtml(word));
        i = end;
        continue;
      }
    }
    plain += ch;
    i++;
  }
  flush();
  return out.join('');
}

function highlightHtml(src) {
  const out = [];
  let i = 0;

  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      out.push(escHtml(src.slice(i)));
      break;
    }
    if (lt > i) {
      // Escape text nodes and highlight HTML entities safely
      const text = src.slice(i, lt);
      out.push(text.replace(/&[A-Za-z0-9#]+;|[&<>"']/g, tok => (
        tok.length > 1 && tok[0] === '&' && tok[tok.length - 1] === ';'
          ? wrap('tok-num', tok)
          : escHtml(tok)
      )));
    }
    if (src.startsWith('<!--', lt)) {
      const end = readBlockComment(src, lt, '-->');
      out.push(wrap('tok-com', src.slice(lt, end)));
      i = end;
      continue;
    }
    if (/^<!doctype/i.test(src.slice(lt))) {
      const gt = src.indexOf('>', lt);
      const end = gt === -1 ? src.length : gt + 1;
      out.push(wrap('tok-kw', src.slice(lt, end)));
      i = end;
      continue;
    }
    // Opening / closing tag
    const tagMatch = src.slice(lt).match(/^<(\/?)([A-Za-z][A-Za-z0-9:-]*)/);
    if (!tagMatch) {
      out.push(escHtml('<'));
      i = lt + 1;
      continue;
    }
    out.push(escHtml('<' + tagMatch[1]));
    out.push(wrap('tok-tag', tagMatch[2]));
    i = lt + tagMatch[0].length;

    while (i < src.length) {
      const ch = src[i];
      if (ch === '>') {
        out.push(escHtml('>'));
        i++;
        break;
      }
      if (ch === '/' && src[i + 1] === '>') {
        out.push(escHtml('/>'));
        i += 2;
        break;
      }
      if (/\s/.test(ch)) {
        out.push(ch);
        i++;
        continue;
      }
      if (ch === '"' || ch === '\'') {
        const end = readQuoted(src, i, ch, true);
        out.push(wrap('tok-str', src.slice(i, end)));
        i = end;
        continue;
      }
      if (ch === '=') {
        out.push('=');
        i++;
        continue;
      }
      const attrM = src.slice(i).match(/^[^\s=/>"'<]+/);
      if (attrM) {
        out.push(wrap('tok-attr', attrM[0]));
        i += attrM[0].length;
        continue;
      }
      out.push(escHtml(ch));
      i++;
    }
  }
  return out.join('');
}

function highlightMarkdown(src) {
  const lines = src.split('\n');
  let inFence = false;
  return lines.map(line => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return wrap('tok-type', line);
    }
    if (inFence) return wrap('tok-com', line);
    if (/^\s{0,3}#{1,6}\s/.test(line)) return wrap('tok-kw', line);
    if (/^\s*>/.test(line)) return wrap('tok-com', line);

    let html = '';
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (i === 0) {
        const bullet = line.match(/^\s*(?:[-*+]|\d+\.)\s+/);
        if (bullet) {
          html += wrap('tok-num', bullet[0]);
          i += bullet[0].length;
          continue;
        }
      }
      if (ch === '`') {
        const end = line.indexOf('`', i + 1);
        if (end !== -1) {
          html += wrap('tok-str', line.slice(i, end + 1));
          i = end + 1;
          continue;
        }
      }
      if (line.startsWith('**', i)) {
        const end = line.indexOf('**', i + 2);
        if (end !== -1) {
          html += wrap('tok-fn', line.slice(i, end + 2));
          i = end + 2;
          continue;
        }
      }
      if (ch === '[') {
        const m = line.slice(i).match(/^\[([^\]]+)\]\(([^)]+)\)/);
        if (m) {
          html += '[' + wrap('tok-attr', m[1]) + '](' + wrap('tok-str', m[2]) + ')';
          i += m[0].length;
          continue;
        }
      }
      html += escHtml(ch);
      i++;
    }
    return html;
  }).join('\n');
}

function highlightShell(src) {
  const out = [];
  let i = 0;
  let plain = '';
  const flush = () => {
    if (plain) {
      out.push(escHtml(plain));
      plain = '';
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === '#' && (i === 0 || /\s/.test(src[i - 1]))) {
      flush();
      const end = readLineComment(src, i);
      out.push(wrap('tok-com', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '"' || ch === '\'') {
      flush();
      const end = readQuoted(src, i, ch, false);
      out.push(wrap('tok-str', src.slice(i, end)));
      i = end;
      continue;
    }
    if (ch === '$') {
      const m = src.slice(i).match(/^\$(?:\{[^}]+\}|[A-Za-z_][A-Za-z0-9_]*|[0-9?$#@*])/);
      if (m) {
        flush();
        out.push(wrap('tok-type', m[0]));
        i += m[0].length;
        continue;
      }
    }
    if (ch === '-' && (i === 0 || /\s/.test(src[i - 1])) && /[A-Za-z-]/.test(src[i + 1] || '')) {
      const m = src.slice(i).match(/^--?[A-Za-z0-9_-]+/);
      if (m) {
        flush();
        out.push(wrap('tok-attr', m[0]));
        i += m[0].length;
        continue;
      }
    }
    if (isDigit(ch)) {
      flush();
      const end = readNumber(src, i);
      out.push(wrap('tok-num', src.slice(i, end)));
      i = end;
      continue;
    }
    if (isIdentStart(ch)) {
      const end = readIdent(src, i);
      const word = src.slice(i, end);
      flush();
      if (SH_KW.has(word)) out.push(wrap('tok-kw', word));
      else if (src.slice(end, end + 2) === '()') out.push(wrap('tok-fn', word));
      else out.push(escHtml(word));
      i = end;
      continue;
    }
    plain += ch;
    i++;
  }
  flush();
  return out.join('');
}

export function highlightCode(code, lang = 'text') {
  const src = String(code ?? '');
  if (!src) return '';
  switch (lang) {
    case 'js':
    case 'ts':
      return highlightCLike(src, JS_KW, JS_TYPES, 'js');
    case 'rust':
      return highlightCLike(src, RUST_KW, RUST_TYPES, 'rust');
    case 'python':
      return highlightPython(src);
    case 'json':
      return highlightJson(src);
    case 'css':
      return highlightCss(src);
    case 'html':
      return highlightHtml(src);
    case 'markdown':
      return highlightMarkdown(src);
    case 'sh':
      return highlightShell(src);
    default:
      return escHtml(src);
  }
}

export function extractSymbols(code, lang = 'text') {
  const lines = String(code ?? '').split('\n');
  const symbols = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    if (lang === 'js' || lang === 'ts') {
      let m;
      if ((m = line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[<(]/))) {
        symbols.push({ name: m[1], kind: 'function', line: lineNo });
      } else if ((m = line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/))) {
        symbols.push({ name: m[1], kind: 'class', line: lineNo });
      } else if ((m = line.match(/^\s*(?:export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=/))) {
        symbols.push({ name: m[1], kind: 'const', line: lineNo });
      } else if (lang === 'ts' && (m = line.match(/^\s*(?:export\s+)?interface\s+([A-Za-z_$][A-Za-z0-9_$]*)/))) {
        symbols.push({ name: m[1], kind: 'interface', line: lineNo });
      } else if (lang === 'ts' && (m = line.match(/^\s*(?:export\s+)?type\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*[=<]/))) {
        symbols.push({ name: m[1], kind: 'type', line: lineNo });
      }
    } else if (lang === 'rust') {
      let m;
      if ((m = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'fn', line: lineNo });
      } else if ((m = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'struct', line: lineNo });
      } else if ((m = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'enum', line: lineNo });
      } else if ((m = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:unsafe\s+)?trait\s+([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'trait', line: lineNo });
      } else if ((m = line.match(/^\s*impl(?:<[^>]*>)?\s+(?:[A-Za-z_][A-Za-z0-9_:]*\s+for\s+)?([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'impl', line: lineNo });
      }
    } else if (lang === 'python') {
      let m;
      if ((m = line.match(/^\s*(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/))) {
        symbols.push({ name: m[1], kind: 'def', line: lineNo });
      } else if ((m = line.match(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)/))) {
        symbols.push({ name: m[1], kind: 'class', line: lineNo });
      }
    } else if (lang === 'markdown') {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const m = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*$/);
      if (m) {
        symbols.push({ name: m[2], kind: `h${m[1].length}`, line: lineNo });
      }
    }
  }
  return symbols;
}

export function indentSelection(value, start, end, outdent = false) {
  const src = String(value ?? '');
  const s = Math.max(0, Math.min(start ?? 0, src.length));
  const e = Math.max(s, Math.min(end ?? s, src.length));
  const unit = '  ';

  if (s === e && !outdent) {
    return {
      value: src.slice(0, s) + unit + src.slice(e),
      start: s + unit.length,
      end: e + unit.length,
    };
  }

  const lineStart = src.lastIndexOf('\n', s - 1) + 1;
  // Don't touch an empty trailing line after a newline at selection end
  const effectiveEnd = e > s && src[e - 1] === '\n' ? e - 1 : e;
  const lineEndIdx = src.indexOf('\n', effectiveEnd);
  const blockEnd = lineEndIdx === -1 ? src.length : lineEndIdx;
  const block = src.slice(lineStart, blockEnd);
  const lines = block.split('\n');

  let firstDelta = 0;
  let totalDelta = 0;
  const nextLines = lines.map((line, idx) => {
    if (!outdent) {
      if (idx === 0) firstDelta = unit.length;
      totalDelta += unit.length;
      return unit + line;
    }
    let removed = 0;
    if (line.startsWith('  ')) removed = 2;
    else if (line.startsWith(' ') || line.startsWith('\t')) removed = 1;
    if (idx === 0) firstDelta = -removed;
    totalDelta -= removed;
    return line.slice(removed);
  });

  const nextValue = src.slice(0, lineStart) + nextLines.join('\n') + src.slice(blockEnd);
  const nextStart = Math.max(lineStart, s + firstDelta);
  const nextEnd = Math.max(nextStart, e + totalDelta);
  return { value: nextValue, start: nextStart, end: nextEnd };
}

export function autoIndentNewline(value, pos) {
  const src = String(value ?? '');
  const p = Math.max(0, Math.min(pos ?? src.length, src.length));
  const lineStart = src.lastIndexOf('\n', p - 1) + 1;
  const before = src.slice(lineStart, p);
  const baseIndent = (before.match(/^[ \t]*/) || [''])[0];
  const trimmed = before.trimEnd();
  const extra = /[({:]$/.test(trimmed) ? '  ' : '';
  const insert = '\n' + baseIndent + extra;
  return {
    value: src.slice(0, p) + insert + src.slice(p),
    pos: p + insert.length,
  };
}

export function countLines(code) {
  const src = String(code ?? '');
  if (!src.length) return 1;
  let count = 1;
  for (let i = 0; i < src.length; i++) {
    if (src.charCodeAt(i) === 10) count++;
  }
  return count;
}

export function cursorLineCol(value, pos) {
  const src = String(value ?? '');
  const p = Math.max(0, Math.min(pos ?? 0, src.length));
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < p; i++) {
    if (src.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, col: p - lastNl };
}

export function formatSimple(code, lang = 'text') {
  const src = String(code ?? '').replace(/\r\n/g, '\n');
  if (lang === 'json') {
    const parsed = JSON.parse(src);
    return JSON.stringify(parsed, null, 2) + '\n';
  }
  const normalized = src
    .split('\n')
    .map(line => line.replace(/\t/g, '  ').replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  return normalized.endsWith('\n') ? normalized : normalized + '\n';
}
