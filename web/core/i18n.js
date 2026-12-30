// KarrentaOS 7.7 — Localization engine (11 languages: RU / EN / BE / BE-LATN / UK / ES / TT / PL / LA / RU-OLD / FI)
// Lazy-loaded locale packs, recursive parameterized dynamic regex patterns, compound segment fallback,
// lossless multi-language DOM tree translation, and MutationObserver suppression during full-tree passes.

export const SUPPORTED_LANGS = ['ru', 'en', 'be', 'be-latn', 'uk', 'es', 'tt', 'pl', 'la', 'ru-old', 'fi'];

export const LANG_META = Object.freeze({
  ru: { name: 'Русский', short: 'RU', locale: 'ru-RU' },
  en: { name: 'English', short: 'EN', locale: 'en-US' },
  be: { name: 'Беларуская', short: 'BE', locale: 'be-BY' },
  'be-latn': { name: 'Biełaruskaja (Łacinka)', short: 'ŁA', locale: 'be-Latn-BY' },
  uk: { name: 'Українська', short: 'UK', locale: 'uk-UA' },
  es: { name: 'Español', short: 'ES', locale: 'es-ES' },
  tt: { name: 'Татарча', short: 'TT', locale: 'tt-RU' },
  pl: { name: 'Polski', short: 'PL', locale: 'pl-PL' },
  la: { name: 'Latina', short: 'LA', locale: 'la' },
  'ru-old': { name: 'Русскій (дореф.)', short: 'ЯТЬ', locale: 'ru-RU' },
  fi: { name: 'Suomi', short: 'FI', locale: 'fi-FI' },
});

async function loadJsonPack(lang) {
  const url = new URL(`./i18n/${lang}.json`, import.meta.url);
  if (typeof fetch === 'function' && url.protocol !== 'file:') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load locale ${lang}: ${res.status}`);
    return res.json();
  }
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(url, 'utf8'));
}

const PACK_LOADERS = {
  en: () => loadJsonPack('en'),
  be: () => loadJsonPack('be'),
  'be-latn': () => loadJsonPack('be-latn'),
  uk: () => loadJsonPack('uk'),
  es: () => loadJsonPack('es'),
  tt: () => loadJsonPack('tt'),
  pl: () => loadJsonPack('pl'),
  la: () => loadJsonPack('la'),
  'ru-old': () => loadJsonPack('ru-old'),
  fi: () => loadJsonPack('fi'),
};

const PACKS = Object.create(null);
const PENDING_LOADS = new Map();

let currentLang = 'ru';
let hasTranslatedDom = false;

export function registerLangPack(lang, pack) {
  if (lang && pack) PACKS[lang] = pack;
}

export function isLangLoaded(lang = getLang()) {
  return lang === 'ru' || Boolean(PACKS[lang]);
}

export async function ensureLangLoaded(lang = getLang()) {
  const resolved = SUPPORTED_LANGS.includes(lang) ? lang : 'ru';
  if (resolved === 'ru') return null;
  if (PACKS[resolved]) return PACKS[resolved];
  if (PENDING_LOADS.has(resolved)) return PENDING_LOADS.get(resolved);
  const loader = PACK_LOADERS[resolved];
  if (!loader) return null;
  const p = loader()
    .then(mod => {
      PACKS[resolved] = mod;
      PENDING_LOADS.delete(resolved);
      return mod;
    })
    .catch(err => {
      PENDING_LOADS.delete(resolved);
      throw err;
    });
  PENDING_LOADS.set(resolved, p);
  return p;
}

export async function loadAllLangs() {
  await Promise.all(Object.keys(PACK_LOADERS).map(l => ensureLangLoaded(l)));
  return PACKS;
}

export function setLang(lang) {
  currentLang = SUPPORTED_LANGS.includes(lang) ? lang : 'ru';
  if (currentLang !== 'ru' && !PACKS[currentLang]) {
    const target = currentLang;
    ensureLangLoaded(target).then(() => {
      if (currentLang === target && typeof document === 'object' && document.body) {
        translateTree(document.body);
      }
    }).catch(() => {});
  }
  return currentLang;
}

export function getLang() {
  return currentLang;
}

export function localeTag(lang = getLang()) {
  return LANG_META[lang]?.locale || 'ru-RU';
}

// Built-in calendar words for translating Russian date fragments in all 10 non-Russian locales.
const RU_MONTHS_NOM = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const RU_MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const RU_MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const RU_WEEKDAYS_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const RU_WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const EXTRA_CALENDAR = Object.freeze({
  en: Object.freeze({
    monthsNom: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    monthsGen: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    weekdaysLong: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    alwaysCap: true,
    yearSuffix: '',
  }),
  uk: Object.freeze({
    monthsNom: ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень'],
    monthsGen: ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'],
    monthsShort: ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'],
    weekdaysLong: ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'],
    weekdaysShort: ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
    alwaysCap: false,
    yearSuffix: ' р.',
  }),
  es: Object.freeze({
    monthsNom: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    monthsGen: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    monthsShort: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    weekdaysLong: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
    weekdaysShort: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
    alwaysCap: false,
    yearSuffix: '',
  }),
  pl: Object.freeze({
    monthsNom: ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'],
    monthsGen: ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'],
    monthsShort: ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'],
    weekdaysLong: ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'],
    weekdaysShort: ['ndz', 'pon', 'wt', 'śr', 'czw', 'pt', 'sob'],
    alwaysCap: false,
    yearSuffix: '',
  }),
});

const CALENDAR_YEAR_SUFFIX = Object.freeze({
  be: ' г.',
  'be-latn': ' h.',
  tt: ' ел',
  la: '',
  'ru-old': ' г.',
  fi: '',
});

const DATE_TOKEN_RE = /(?<![А-Яа-яЁёA-Za-z])(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря|январь|февраль|март|апрель|май|июнь|июль|август|сентябрь|октябрь|ноябрь|декабрь|воскресенье|понедельник|вторник|среда|четверг|пятница|суббота|янв\.?|фев\.?|мар\.?|апр\.?|июн\.?|июл\.?|авг\.?|сен\.?|окт\.?|ноя\.?|дек\.?|вс|пн|вт|ср|чт|пт|сб)(?![А-Яа-яЁёA-Za-z])/gi;

function matchWordCase(src, target, alwaysCap) {
  if (!target) return target;
  if (src === src.toUpperCase() && src !== src.toLowerCase()) return target.toUpperCase();
  if (alwaysCap || (src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase())) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

function translateRussianDateFragment(str, lang) {
  const cal = BUILTIN_CALENDAR[lang] || EXTRA_CALENDAR[lang];
  if (!cal) return str;
  const alwaysCap = Boolean(cal.alwaysCap || lang === 'la');
  const yearSuffix = cal.yearSuffix !== undefined ? cal.yearSuffix : (CALENDAR_YEAR_SUFFIX[lang] ?? '');

  let changed = false;
  let result = str.replace(DATE_TOKEN_RE, (full, word) => {
    const hasDot = word.endsWith('.');
    const base = (hasDot ? word.slice(0, -1) : word).toLowerCase();
    let idx;
    let rep = null;
    if ((idx = RU_MONTHS_GEN.indexOf(base)) !== -1) rep = cal.monthsGen[idx];
    else if ((idx = RU_MONTHS_NOM.indexOf(base)) !== -1) rep = cal.monthsNom[idx];
    else if ((idx = RU_WEEKDAYS_LONG.indexOf(base)) !== -1) rep = cal.weekdaysLong[idx];
    else if ((idx = RU_MONTHS_SHORT.indexOf(base)) !== -1) rep = cal.monthsShort[idx] + (hasDot && lang !== 'en' && lang !== 'la' ? '.' : '');
    else if ((idx = RU_WEEKDAYS_SHORT.indexOf(base)) !== -1) {
      // Only translate 2-letter short weekdays when standalone or in date context (comma/space/digits)
      if (/^(?:вс|пн|вт|ср|чт|пт|сб)$/i.test(str.trim()) || /(?:^|[\s,])(?:вс|пн|вт|ср|чт|пт|сб)(?:[\s,.]|$)/i.test(str)) {
        rep = cal.weekdaysShort[idx];
      }
    }
    if (!rep) return full;
    changed = true;
    return matchWordCase(base === word.toLowerCase() ? word : word.slice(0, -1), rep, alwaysCap);
  });

  if (changed && /\b\d{4}\s*г\.?(?=$|\s|[,;)])/.test(result)) {
    result = result.replace(/(\b\d{4})\s*г\.?(?=$|\s|[,;)])/g, `$1${yearSuffix}`);
  }
  return changed ? result : str;
}

// Built-in calendar data for locales absent from or non-standard in Chromium/Edge ICU.
const BUILTIN_CALENDAR = Object.freeze({
  be: Object.freeze({
    monthsNom: ['студзень', 'люты', 'сакавік', 'красавік', 'май', 'чэрвень', 'ліпень', 'жнівень', 'верасень', 'кастрычнік', 'лістапад', 'снежань'],
    monthsGen: ['студзеня', 'лютага', 'сакавіка', 'красавіка', 'мая', 'чэрвеня', 'ліпеня', 'жніўня', 'верасня', 'кастрычніка', 'лістапада', 'снежня'],
    monthsShort: ['студз', 'лют', 'сак', 'крас', 'май', 'чэрв', 'ліп', 'жн', 'вер', 'каст', 'ліст', 'снеж'],
    weekdaysLong: ['нядзеля', 'панядзелак', 'аўторак', 'серада', 'чацвер', 'пятніца', 'субота'],
    weekdaysShort: ['нд', 'пн', 'аў', 'ср', 'чц', 'пт', 'сб'],
    weekdaysNarrow: ['Н', 'П', 'А', 'С', 'Ч', 'П', 'С'],
  }),
  'be-latn': Object.freeze({
    monthsNom: ['studzień', 'luty', 'sakavik', 'krasavik', 'maj', 'červień', 'lipień', 'žnivień', 'vierasień', 'kastryčnik', 'listapad', 'sniežań'],
    monthsGen: ['studzienia', 'lutaha', 'sakavika', 'krasavika', 'maja', 'červienia', 'lipienia', 'žniŭnia', 'vierasnia', 'kastryčnika', 'listapada', 'sniežnia'],
    monthsShort: ['studz', 'lut', 'sak', 'kras', 'maj', 'červ', 'lip', 'žn', 'vier', 'kast', 'list', 'sniež'],
    weekdaysLong: ['niadziela', 'paniadziełak', 'aŭtorak', 'sierada', 'čacvier', 'piatnica', 'subota'],
    weekdaysShort: ['nd', 'pn', 'aŭ', 'sr', 'čc', 'pt', 'sb'],
    weekdaysNarrow: ['N', 'P', 'A', 'S', 'Č', 'P', 'S'],
  }),
  tt: Object.freeze({
    monthsNom: ['гыйнвар', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
    monthsGen: ['гыйнвар', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
    monthsShort: ['гыйн', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
    weekdaysLong: ['якшәмбе', 'дүшәмбе', 'сишәмбе', 'чәршәмбе', 'пәнҗешәмбе', 'җомга', 'шимбә'],
    weekdaysShort: ['яш', 'дш', 'сш', 'чш', 'пш', 'җм', 'шб'],
    weekdaysNarrow: ['Я', 'Д', 'С', 'Ч', 'П', 'Җ', 'Ш'],
  }),
  la: Object.freeze({
    monthsNom: ['Ianuarius', 'Februarius', 'Martius', 'Aprilis', 'Maius', 'Iunius', 'Iulius', 'Augustus', 'September', 'October', 'November', 'December'],
    monthsGen: ['Ianuarii', 'Februarii', 'Martii', 'Aprilis', 'Maii', 'Iunii', 'Iulii', 'Augusti', 'Septembris', 'Octobris', 'Novembris', 'Decembris'],
    monthsShort: ['Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun', 'Iul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    weekdaysLong: ['dies Solis', 'dies Lunae', 'dies Martis', 'dies Mercurii', 'dies Iovis', 'dies Veneris', 'dies Saturni'],
    weekdaysShort: ['Sol', 'Lun', 'Mar', 'Mer', 'Iov', 'Ven', 'Sat'],
    weekdaysNarrow: ['S', 'L', 'M', 'M', 'I', 'V', 'S'],
  }),
  'ru-old': Object.freeze({
    monthsNom: ['январь', 'февраль', 'мартъ', 'апрѣль', 'май', 'іюнь', 'іюль', 'августъ', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
    monthsGen: ['января', 'февраля', 'марта', 'апрѣля', 'мая', 'іюня', 'іюля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
    monthsShort: ['янв', 'фев', 'мар', 'апр', 'май', 'іюн', 'іюл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
    weekdaysLong: ['воскресенье', 'понедѣльникъ', 'вторникъ', 'среда', 'четвергъ', 'пятница', 'суббота'],
    weekdaysShort: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
    weekdaysNarrow: ['В', 'П', 'В', 'С', 'Ч', 'П', 'С'],
  }),
  fi: Object.freeze({
    monthsNom: ['tammikuu', 'helmikuu', 'maaliskuu', 'huhtikuu', 'toukokuu', 'kesäkuu', 'heinäkuu', 'elokuu', 'syyskuu', 'lokakuu', 'marraskuu', 'joulukuu'],
    monthsGen: ['tammikuuta', 'helmikuuta', 'maaliskuuta', 'huhtikuuta', 'toukokuuta', 'kesäkuuta', 'heinäkuuta', 'elokuuta', 'syyskuuta', 'lokakuuta', 'marraskuuta', 'joulukuuta'],
    monthsShort: ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu'],
    weekdaysLong: ['sunnuntai', 'maanantai', 'tiistai', 'keskiviikko', 'torstai', 'perjantai', 'lauantai'],
    weekdaysShort: ['su', 'ma', 'ti', 'ke', 'to', 'pe', 'la'],
    weekdaysNarrow: ['S', 'M', 'T', 'K', 'T', 'P', 'L'],
  }),
});

const EN_WEEKDAY_IDX = Object.freeze({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 });

function extractDateParts(d, timeZone) {
  const base = {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  };
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', timeZone ? { ...base, timeZone } : base).formatToParts(d);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', base).formatToParts(d);
  }
  const map = Object.create(null);
  for (let i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: EN_WEEKDAY_IDX[map.weekday] ?? d.getDay(),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function formatBuiltinDate(d, opts, cal, includeTimeDefault) {
  const o = { ...(opts || {}) };
  if (o.dateStyle) {
    if (o.dateStyle === 'full') Object.assign(o, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    else if (o.dateStyle === 'long') Object.assign(o, { day: 'numeric', month: 'long', year: 'numeric' });
    else if (o.dateStyle === 'medium') Object.assign(o, { day: 'numeric', month: 'short', year: 'numeric' });
    else Object.assign(o, { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  if (o.timeStyle) {
    if (o.timeStyle === 'short') Object.assign(o, { hour: '2-digit', minute: '2-digit' });
    else Object.assign(o, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  const hasDateField = Boolean(o.year || o.month || o.day || o.weekday);
  const hasTimeField = Boolean(o.hour || o.minute || o.second);
  if (!hasDateField && !hasTimeField) {
    Object.assign(o, { day: '2-digit', month: '2-digit', year: 'numeric' });
    if (includeTimeDefault) Object.assign(o, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  const p = extractDateParts(d, o.timeZone);
  const pad2 = n => String(n).padStart(2, '0');
  const hasDay = Boolean(o.day);
  const hasMonth = Boolean(o.month);
  const hasYear = Boolean(o.year);
  const hasWeekday = Boolean(o.weekday);
  const hasTime = Boolean(o.hour || o.minute || o.second);

  let dateStr = '';
  const numericMonth = o.month === 'numeric' || o.month === '2-digit';
  if (numericMonth && (hasDay || hasYear)) {
    const segs = [];
    if (hasDay) segs.push(o.day === '2-digit' ? pad2(p.day) : String(p.day));
    if (hasMonth) segs.push(o.month === '2-digit' ? pad2(p.month) : String(p.month));
    if (hasYear) segs.push(o.year === '2-digit' ? pad2(p.year % 100) : String(p.year));
    dateStr = segs.join('.');
  } else if (hasDay || hasMonth || hasYear) {
    const segs = [];
    if (hasDay) segs.push(o.day === '2-digit' ? pad2(p.day) : String(p.day));
    if (hasMonth) {
      const idx = Math.max(0, Math.min(11, p.month - 1));
      if (o.month === 'long') segs.push(hasDay ? cal.monthsGen[idx] : cal.monthsNom[idx]);
      else if (o.month === 'short') segs.push(cal.monthsShort[idx]);
      else if (o.month === 'narrow') segs.push(cal.monthsNom[idx].charAt(0).toUpperCase());
      else if (o.month === '2-digit') segs.push(pad2(p.month));
      else segs.push(String(p.month));
    }
    if (hasYear) segs.push(o.year === '2-digit' ? pad2(p.year % 100) : String(p.year));
    dateStr = segs.join(' ');
  }

  let weekdayStr = '';
  if (hasWeekday) {
    const w = Math.max(0, Math.min(6, p.weekday));
    if (o.weekday === 'narrow') weekdayStr = cal.weekdaysNarrow[w];
    else if (o.weekday === 'short') weekdayStr = cal.weekdaysShort[w];
    else weekdayStr = cal.weekdaysLong[w];
  }

  const fullDate = weekdayStr && dateStr ? `${weekdayStr}, ${dateStr}` : (weekdayStr || dateStr);

  let timeStr = '';
  if (hasTime) {
    const is12 = o.hour12 === true;
    const tSegs = [];
    let suffix = '';
    if (o.hour) {
      let hVal = p.hour;
      if (is12) {
        suffix = hVal >= 12 ? ' PM' : ' AM';
        hVal = hVal % 12 || 12;
      }
      tSegs.push(o.hour === '2-digit' ? pad2(hVal) : String(hVal));
    }
    if (o.minute) tSegs.push(pad2(p.minute));
    if (o.second) tSegs.push(pad2(p.second));
    timeStr = tSegs.join(':') + suffix;
  }

  if (fullDate && timeStr) return `${fullDate}, ${timeStr}`;
  return fullDate || timeStr;
}

// Reuse formatters across rows and windows, keeping the locale and time zone distinct.
const formatters = new Map();
function dateFormatter(tag, opts) {
  const key = tag + JSON.stringify(opts);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(tag, opts);
    if (formatters.size >= 64) formatters.delete(formatters.keys().next().value);
    formatters.set(key, formatter);
  }
  return formatter;
}

export function formatDateLocale(date, opts = {}, lang = getLang()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const resolved = SUPPORTED_LANGS.includes(lang) ? lang : getLang();
  const cal = BUILTIN_CALENDAR[resolved];
  if (cal) return formatBuiltinDate(d, opts, cal, false);
  const tag = localeTag(resolved);
  try {
    return dateFormatter(tag, opts).format(d);
  } catch {
    const { timeZone: _tz, ...rest } = opts || {};
    return dateFormatter(tag, rest).format(d);
  }
}

export function formatDateTimeLocale(date, opts = {}, lang = getLang()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const resolved = SUPPORTED_LANGS.includes(lang) ? lang : getLang();
  const cal = BUILTIN_CALENDAR[resolved];
  if (cal) return formatBuiltinDate(d, opts, cal, true);
  const tag = localeTag(resolved);
  const hasExplicit = Boolean(opts && (opts.dateStyle || opts.timeStyle || opts.year || opts.month || opts.day || opts.weekday || opts.hour || opts.minute || opts.second));
  try {
    if (!hasExplicit) return d.toLocaleString(tag, opts?.timeZone ? { timeZone: opts.timeZone } : undefined);
    return dateFormatter(tag, opts).format(d);
  } catch {
    const { timeZone: _tz, ...rest } = opts || {};
    if (!hasExplicit) return d.toLocaleString(tag);
    return dateFormatter(tag, rest).format(d);
  }
}

export function t(ru, enOrMap) {
  const lang = getLang();
  if (lang === 'ru') return ru;
  if (enOrMap && typeof enOrMap === 'object') {
    return enOrMap[lang] ?? translateText(ru, lang);
  }
  if (lang === 'en' && enOrMap !== undefined) return enOrMap;
  return translateText(ru, lang);
}

function fmt(tpl, ...args) {
  if (!tpl) return '';
  return tpl.replace(/\{(\d+)\}/g, (_, i) => args[Number(i)] ?? '');
}

function formatUptimeLocalized(up, p) {
  const unitOf = (tpl, fallback) => {
    const m = tpl?.match(/^\{0\}(.+)$/);
    return m ? m[1] : fallback;
  };
  return up
    .replace(/\s*с(?=$|\s)/g, unitOf(p.n_s, ' s'))
    .replace(/\s*мин(?=$|\s)/g, unitOf(p.n_min, ' min'))
    .replace(/\s*ч(?=$|\s)/g, unitOf(p.n_h, ' h'))
    .replace(/\s*д(?=$|\s)/g, unitOf(p.n_d, ' d'));
}

// ——— Parameterized dynamic regex templates (order matters: more specific first) ———
// Helper for recursive translation of captured sub-expressions without risking infinite loops.
const rec = (s, lang, depth) => translateText(String(s ?? '').trim(), lang, depth + 1);

const DICT_PATTERNS = [
  [/^Здравствуйте,\s+(.+)$/, (m, d, p) => fmt(p.hello, m[1].trim() === 'Гость' ? (d['Гость'] || m[1]) : m[1])],
  [/^Светлая тема$/, (_m, _d, p) => p.light_theme],
  [/^Тёмная тема$/, (_m, _d, p) => p.dark_theme],
  [/^Студия\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.studio_ver, rec(m[1], lang, depth))],
  [/^Студия$/, (_m, _d, p) => p.studio],
  [/^Студия кода на Rust$/, (_m, _d, p) => p.rust_code_studio],
  [/^Редактор с подсветкой, поиском, форматтером, диагностикой и запуском JS, Python, Rust и HTML\.$/, (_m, _d, p) => p.ide_desc],
  [/^Русский и English$/, (_m, _d, p) => p.ru_and_en],
  [/^Полная английская локализация всей системы, всех 18 приложений, меню, дат и времени\.$/, (_m, _d, p) => p.ru_and_en_desc],
  [/^Игры и Браузер$/, (_m, _d, p) => p.games_and_browser],
  [/^Змейка, Тетрис, Сапёр и 2048 плюс встроенный браузер на Rust прямо внутри окна\.$/, (_m, _d, p) => p.games_and_browser_desc],
  [/^Агент 6\.0 и Prism-K$/, (_m, _d, p) => p.agent_and_prism],
  [/^Новый логотип ОС и агент, который умеет писать, проверять и запускать код в IDE\.$/, (_m, _d, p) => p.agent_and_prism_desc],
  [/^Свободный день$/, (_m, _d, p) => p.free_day],
  [/^минут$/, (_m, _d, p) => p.minutes_word],
  [/^4 игры · сыграйте партию$/, (_m, _d, p) => p.four_games_play],
  [/^Rust IDE · (\d+) файлов$/, (m, _d, p) => fmt(p.rust_ide_files, m[1])],
  [/^KarrentaOS\s+(.+?)\s*·\s*(Мозаика(?:\s+[0-9.]+)?)\s*·\s*(светлая тема|тёмная тема)\s*·\s*изменено:\s*(\d+)$/, (m, _d, p, lang, depth) => fmt(p.kos_design_theme_mod, m[1], rec(m[2], lang, depth), rec(m[3], lang, depth), m[4])],
  [/^KarrentaOS\s+(.+?)\s*·\s*(Мозаика(?:\s+[0-9.]+)?)\s*·\s*(светлая тема|тёмная тема)$/, (m, _d, p, lang, depth) => fmt(p.kos_design_theme, m[1], rec(m[2], lang, depth), rec(m[3], lang, depth))],
  [/^(Мозаика(?:\s+[0-9.]+)?)\s*·\s*(светлая тема|тёмная тема)\s*·\s*изменено:\s*(\d+)$/, (m, _d, p, lang, depth) => fmt(p.design_theme_mod, rec(m[1], lang, depth), rec(m[2], lang, depth), m[3])],
  [/^(Мозаика(?:\s+[0-9.]+)?)\s*·\s*(светлая тема|тёмная тема)$/, (m, _d, _p, lang, depth) => `${rec(m[1], lang, depth)} · ${rec(m[2], lang, depth)}`],
  [/^Мозаика\s+([0-9.]+)$/, (m, d) => `${d['Мозаика'] || 'Mosaic'} ${m[1]}`],
  [/^МОЗАИКА\s+([0-9.]+)$/, (m, d) => `${(d['Мозаика'] || 'Mosaic').toUpperCase()} ${m[1]}`],
  [/^Блокнот\s+([0-9.]+)$/, (m, d) => `${d['Блокнот'] || 'Notes'} ${m[1]}`],
  [/^Для разработчиков\s+([0-9.]+)$/, (m, d) => `${d['Для разработчиков'] || 'Developer'} ${m[1]}`],
  [/^Панель управления\s*·\s*KarrentaOS\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.control_panel_kos, rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\.\s*Все 18 приложений адаптированы под «Мозаику»\.$/, (m, _d, p, lang, depth) => fmt(p.release_from_18 || 'Выпуск от {0}.', rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\s*·\s*три оформления, 18 приложений и Студия кода на Rust$/, (m, _d, p, lang, depth) => fmt(p.release_from_3, rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\s*·\s*четыре оформления, Музей и Студия кода на Rust$/, (m, _d, p, lang, depth) => fmt(p.release_from_4_museum, rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\.\s*Добавлены Музей, Архиватор и Студия тем\.$/, (m, _d, p, lang, depth) => fmt(p.release_from_museum_arch, rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\s*·\s*6 языков, 4 оформления, Музей и Студия кода на Rust$/, (m, _d, p, lang, depth) => fmt(p.release_from_intl, rec(m[1], lang, depth))],
  [/^Выпуск от (.+?)\.\s*6 языков системы, обновлённая шапка Настроек и 60 FPS для обоев с орбитами\.$/, (m, _d, p, lang, depth) => fmt(p.release_from_intl_short, rec(m[1], lang, depth))],
  [/^Rust\s*·\s*CPU\s+([0-9.]+%)\s*·\s*(\d+)\s*яд\.\s*\/\s*(\d+)\s*пот\.\s*·\s*RAM\s+([0-9.]+)\s*ГБ\s*\/\s*([0-9.]+)\s*ГБ\s*·\s*Uptime\s+(.+)$/, (m, _d, p) => fmt(p.rust_telemetry_ct, m[1], m[2], m[3], m[4], m[5], formatUptimeLocalized(m[6], p))],
  [/^Rust\s*·\s*CPU\s+([0-9.]+%)\s*·\s*(\d+)\s*яд\.\s*·\s*RAM\s+([0-9.]+)\s*ГБ\s*\/\s*([0-9.]+)\s*ГБ\s*·\s*Uptime\s+(.+)$/, (m, _d, p) => fmt(p.rust_telemetry_c, m[1], m[2], m[3], m[4], formatUptimeLocalized(m[5], p))],
  [/^Язык переключён на\s+(.+)$/, (m, _d, p) => fmt(p.lang_switched_to, m[1])],
  [/^Закрыть вкладку\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.close_tab, rec(m[1], lang, depth))],
  [/^Добавить ярлык\s+(.+?)\s+на рабочий стол$/, (m, _d, p, lang, depth) => fmt(p.add_shortcut, rec(m[1], lang, depth))],
  [/^Записей\s*·\s*(\d+)$/, (m, _d, p) => fmt(p.notes_count, m[1])],
  [/^Осталось\s*·\s*(\d+)$/, (m, _d, p) => fmt(p.left_count, m[1])],
  [/^Поиск:\s*(.+)$/, (m, _d, p) => fmt(p.search_query, m[1])],
  [/^Найдено:\s*(\d+)$/, (m, _d, p) => fmt(p.found_count, m[1])],
  [/^Ищем «(.+)»…$/, (m, _d, p) => fmt(p.searching_q, m[1])],
  [/^Рекорд\s+(\d+)$/, (m, _d, p) => fmt(p.best_num, m[1])],
  [/^Лучшее\s+(.+)$/, (m, _d, p) => fmt(p.best_val, m[1])],
  [/^4 встроенные игры · партий:\s*(\d+)$/, (m, _d, p) => fmt(p.four_games_played, m[1])],
  [/^(\d+)\s*партий$/, (m, _d, p) => fmt(p.n_games, m[1])],
  [/^(\d+)\s*д\s+(\d+)\s*ч$/, (m, _d, p) => fmt(p.uptime_dh, m[1], m[2])],
  [/^(\d+)\s*ч\s+(\d+)\s*мин$/, (m, _d, p) => fmt(p.uptime_hm, m[1], m[2])],
  [/^(\d+)\s*мин\s+(\d+)\s*с$/, (m, _d, p) => fmt(p.uptime_ms, m[1], m[2])],
  [/^(\d+)\s*дн\.\s+(\d{2}:\d{2}:\d{2})$/, (m, _d, p) => fmt(p.days_hms, m[1], m[2])],
  [/^~(\d+)\s*мин\.?$/, (m, _d, p) => `~${fmt(p.n_min, m[1])}`],
  [/^(\d+)\s*мин\.?$/, (m, _d, p) => fmt(p.n_min, m[1])],
  [/^(\d+)\s*с$/, (m, _d, p) => fmt(p.n_s, m[1])],
  [/^(\d+)\s*дн\.$/, (m, _d, p) => fmt(p.n_d, m[1])],
  [/^(\d+)\/(\d+)\s*задач(?:и|а)?$/, (m, d, p) => p.tasks_a_of_b ? fmt(p.tasks_a_of_b, m[1], m[2]) : `${m[1]}/${m[2]} ${(d['Задачи'] || 'tasks').toLowerCase()}`],
  [/^(\d+)\s*сл\.$/, (m, _d, p) => fmt(p.n_words, m[1])],
  [/^(\d+)\s*ключей$/, (m, d, p) => p.n_keys ? fmt(p.n_keys, m[1]) : `${m[1]} ${(d['Ключи'] || 'keys').toLowerCase()}`],
  [/^(\d+)\s*композиц(?:ия|ии|ий)$/, (m, d, p) => p.n_tracks ? fmt(p.n_tracks, m[1]) : `${m[1]} ${(d['Треки'] || 'tracks').toLowerCase()}`],
  [/^Открытых окон:\s*(\d+)$/, (m, d, p) => p.open_windows_n ? fmt(p.open_windows_n, m[1]) : `${d['Открытых окон'] || 'Open windows'}: ${m[1]}`],
  [/^Осталось на сегодня:\s*(\d+)$/, (m, d, p) => p.left_today_n ? fmt(p.left_today_n, m[1]) : `${d['Осталось на сегодня'] || 'Left today'}: ${m[1]}`],
  [/^(\d+)\s*шт\.\s*·\s*всё можно вернуть на место$/, (m, _d, p) => fmt(p.trash_count_restorable, m[1])],
  [/^(\d+)\s*шт\.\s*·\s*([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))$/, (m, _d, p, lang, depth) => fmt(p.items_dot_size, m[1], rec(m[2], lang, depth))],
  [/^(\d+)\s*шт\.$/, (m, _d, p) => fmt(p.n_items, m[1])],
  [/^(\d+)\s*из\s*(\d+)$/, (m, _d, p) => fmt(p.a_of_b, m[1], m[2])],
  [/^(\d+)\s*объектов в KNFS · (\d+)\s*заметок$/, (m, _d, p) => fmt(p.knfs_notes_summary, m[1], m[2])],
  [/^(\d+)\s*объектов\s*·\s*(\d+)\s*заметок$/, (m, _d, p) => fmt(p.knfs_notes_short, m[1], m[2])],
  [/^По запросу «(.+)» ничего не нашлось\.$/, (m, _d, p) => fmt(p.no_results_for, m[1])],
  [/^Установлена актуальная версия\s+(.+?)\.?$/, (m, _d, p) => fmt(p.latest_version, m[1])],
  [/^Доступна версия\s+(.+?)\.\s*Ваши данные сохранятся\.$/, (m, _d, p) => fmt(p.update_avail_ver, m[1])],
  [/^(\d+)\s*файлов$/, (m, _d, p) => fmt(p.n_files, m[1])],
  [/^(\d+)\s*строк$/, (m, _d, p) => fmt(p.n_lines, m[1])],
  [/^(\d+)\s*слов$/, (m, _d, p) => fmt(p.n_words, m[1])],
  [/^Браузер\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.browser_ver, rec(m[1], lang, depth))],
  [/^KarrentaOS\s+(.+?)\s*·\s*(Мозаика(?:\s+[0-9.]+)?)$/, (m, _d, p, lang, depth) => fmt(p.kos_design, m[1], rec(m[2], lang, depth))],
  [/^(Мозаика(?:\s+[0-9.]+)?)\s*·\s*(Светлая|Тёмная|Как в системе|По солнцу)$/, (m, _d, _p, lang, depth) => `${rec(m[1], lang, depth)} · ${rec(m[2], lang, depth)}`],
  // Telemetry live patterns
  [/^(\d+(?:\.\d+)?)%\s*·\s*(\d+)\s*яд\.\s*\/\s*(\d+)\s*пот\.$/, (m, _d, p) => fmt(p.cpu_pct_ct, m[1], m[2], m[3])],
  [/^(\d+(?:\.\d+)?)%\s*·\s*(\d+)\s*яд\.$/, (m, _d, p) => fmt(p.cpu_pct_c, m[1], m[2])],
  [/^([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))\s*\/\s*([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))$/, (m, _d, _p, lang, depth) => `${rec(m[1], lang, depth)} / ${rec(m[2], lang, depth)}`],
  [/^KNFS 2\s*·\s*([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))\s*\/\s*([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))$/, (m, _d, _p, lang, depth) => `KNFS 2 · ${rec(m[1], lang, depth)} / ${rec(m[2], lang, depth)}`],
  [/^RSS\s+([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))\s*·\s*([0-9.,]+)\s*мс$/, (m, _d, p, lang, depth) => fmt(p.rss_ms, rec(m[1], lang, depth), m[2])],
  [/^Uptime\s+(.+?)\s*·\s*(\d+)\s*запр\.$/, (m, _d, p) => fmt(p.uptime_req, formatUptimeLocalized(m[1], p), m[2])],
  [/^(\d+)\s*окон\s*·\s*(\d+)\s*KNFS\s*·\s*(\d+)\s*ош\.$/, (m, _d, p) => fmt(p.ui_win_knfs_err, m[1], m[2], m[3])],
  [/^UI\s+(\d+)\s*FPS\s*·\s*(\d+)\s*окон$/, (m, _d, p) => fmt(p.ui_fps_windows, m[1], m[2])],
  [/^(CPU|RAM)\s*·\s*(\d+)с$/, (m, _d, p) => fmt(p.metric_sec, m[1], m[2])],
  [/^FPS\s*\/\s*задержка\s*·\s*(\d+)с$/, (m, _d, p) => fmt(p.fps_latency_sec, m[1])],
  [/^(\d+)\s*FPS\s*·\s*([0-9.,]+)\s*мс$/, (m, _d, p) => fmt(p.fps_dot_ms, m[1], m[2])],
  [/^([0-9.,]+)\s*мс\s*·\s*Heap\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.ms_dot_heap, m[1], rec(m[2], lang, depth))],
  [/^([0-9.,]+)\s*мс$/, (m, _d, p) => fmt(p.n_ms, m[1])],
  [/^Rust SSE\s*·\s*(\d+)с$/, (m, _d, p) => fmt(p.rust_sse_sec, m[1])],
  [/^(\d+)\s*яд\.\s*\/\s*(\d+)\s*пот\.$/, (m, _d, p) => fmt(p.cores_threads_short, m[1], m[2])],
  [/^(\d+)\s*яд\.$/, (m, _d, p) => fmt(p.n_cores, m[1])],
  [/^(\d+)\s*пот\.$/, (m, _d, p) => fmt(p.n_threads, m[1])],
  [/^(\d+)\s+(?:ядро|ядра|ядер)\s*·\s*(\d+)\s+(?:поток|потока|потоков)$/, (m, _d, p) => fmt(p.cores_and_threads, m[1], m[2])],
  [/^(\d+)\s*(?:ядро|ядра|ядер)$/, (m, _d, p) => fmt(p.n_cores, m[1])],
  [/^(\d+)\s*(?:поток|потока|потоков)$/, (m, _d, p) => fmt(p.n_threads, m[1])],
  [/^Поток\s+(\d+)$/, (m, _d, p) => fmt(p.thread_n, m[1])],
  [/^Ядро\s+(\d+)$/, (m, _d, p) => fmt(p.core_n, m[1])],
  [/^([0-9.,]+)\s*ТБ$/, (m, _d, p) => fmt(p.size_tb, m[1])],
  [/^([0-9.,]+)\s*ГБ$/, (m, _d, p) => fmt(p.size_gb, m[1])],
  [/^([0-9.,]+)\s*МБ$/, (m, _d, p) => fmt(p.size_mb, m[1])],
  [/^([0-9.,]+)\s*КБ$/, (m, _d, p) => fmt(p.size_kb, m[1])],
  [/^([0-9.,]+)\s*Б$/, (m, _d, p) => fmt(p.size_b, m[1])],
  [/^(\d+)\s*совп\.$/, (m, _d, p) => fmt(p.n_matches, m[1])],
  [/^(\d+)\s*запросов$/, (m, _d, p) => fmt(p.n_requests, m[1])],
  [/^Последние\s+(\d+)$/, (m, _d, p) => fmt(p.last_n, m[1])],
  [/^Счёт:\s*(\d+)$/, (m, _d, p) => fmt(p.score_n, m[1])],
  [/^Выполнить\s+(.+)$/, (m, _d, p) => fmt(p.run_cmd, m[1])],
  [/^Свободно\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.free_amount, rec(m[1], lang, depth))],
  [/^Код завершения:\s*(-?\d+)$/, (m, _d, p) => fmt(p.exit_code, m[1])],
  [/^Цвет\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.color_val, rec(m[1], lang, depth))],
  [/^(\d+)\s*объект(?:а|ов)?\s+в\s+корзине$/, (m, _d, p) => fmt(m[1] === '1' ? p.trash_items_one : p.trash_items_many, m[1])],
  [/^([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б|TB|GB|MB|KB|B))\s+занято$/, (m, _d, p, lang, depth) => fmt(p.size_used, rec(m[1], lang, depth))],

  // Calendar, Files, Notes, Window Chrome & Dock dynamic patterns (ALL recursive on captured groups!)
  [/^(.+?)\s*·\s*сегодня$/, (m, _d, p, lang, depth) => fmt(p.dot_today, rec(m[1], lang, depth))],
  [/^на\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.on_date, rec(m[1], lang, depth))],
  [/^(.+?),\s*событий:\s*(\d+)$/, (m, _d, p, lang, depth) => fmt(p.date_events_n, rec(m[1], lang, depth), m[2])],
  [/^ещё\s+(\d+)$/, (m, _d, p) => fmt(p.more_n, m[1])],
  [/^Удалить событие\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.delete_event_named, rec(m[1], lang, depth))],
  [/^Удалить чат\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.delete_chat_named, rec(m[1], lang, depth))],
  [/^Удалить задачу\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.delete_task_named, rec(m[1], lang, depth))],
  [/^Завершить\s+(.+)$/, (m, d, p) => p.complete_target ? fmt(p.complete_target, m[1]) : `${d['Завершить'] || 'Complete'} ${m[1]}`],
  [/^Важность\s+(.+)$/, (m, d, p) => p.priority_target ? fmt(p.priority_target, m[1]) : `${d['Важность'] || 'Priority'} ${m[1]}`],
  [/^Karrenta \(K:\)\s*·\s*(\d+)\s*объект(?:а|ов)?$/, (m, _d, p) => `Karrenta (K:) · ${fmt(m[1] === '1' ? p.objects_one : p.objects_many, m[1])}`],
  [/^(\d+)\s*объект(?:а|ов)?$/, (m, _d, p) => fmt(m[1] === '1' ? p.objects_one : p.objects_many, m[1])],
  [/^Выбрано:\s*(\d+)\s*элемент(?:а|ов)?$/, (m, _d, p) => fmt(p.selected_elements, fmt(m[1] === '1' ? p.elements_one : p.elements_many, m[1]))],
  [/^В буфере:\s*(\d+)\s*элемент(?:а|ов)?$/, (m, _d, p) => fmt(p.in_clipboard_elements, fmt(m[1] === '1' ? p.elements_one : p.elements_many, m[1]))],
  [/^(\d+)\s*элемент(?:а|ов)?$/, (m, _d, p) => fmt(m[1] === '1' ? p.elements_one : p.elements_many, m[1])],
  [/^([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))\s+из\s+([0-9.,]+\s*(?:ТБ|ГБ|МБ|КБ|Б))$/, (m, _d, p, lang, depth) => fmt(p.size_of_size, rec(m[1], lang, depth), rec(m[2], lang, depth))],
  [/^Действия с\s+«(.+)»$/, (m, _d, p) => fmt(p.actions_for_quoted, m[1])],
  [/^(\d+)\s*сл\.\s*·\s*(\d+)\s*симв\.\s*·\s*(\d+)\s*мин чтения$/, (m, _d, p) => fmt(p.note_stats, m[1], m[2], m[3])],
  [/^Меню окна\s+«(.+)»$/, (m, _d, p, lang, depth) => fmt(p.window_menu_of, rec(m[1], lang, depth))],
  [/^(.+?),\s*открыто$/, (m, _d, p, lang, depth) => fmt(p.app_open, rec(m[1], lang, depth))],
  [/^(.+?),\s*окон:\s*(\d+)$/, (m, _d, p, lang, depth) => fmt(p.app_windows_n, rec(m[1], lang, depth), m[2])],
  [/^Уведомления,\s*новых:\s*(\d+)$/, (m, _d, p) => fmt(p.notifications_new_n, m[1])],
  [/^Убрать\s+(.+?)\s+из Dock$/, (m, _d, p, lang, depth) => fmt(p.remove_from_dock, rec(m[1], lang, depth))],
  [/^Оформление, светлый и тёмный режимы, обои, шрифты и акценты\.\s*Изменено:\s*(\d+)\.$/, (m, _d, p) => fmt(p.personalization_intro_mod, m[1])],
  [/^Просрочено\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.overdue_dot, rec(m[1], lang, depth))],
  [/^(\d+)\s*изображ\.\s*·\s*(\d+)\s*в избранном$/, (m, _d, p) => fmt(p.images_favs, m[1], m[2])],
  [/^(\d+)\s*изображ\.$/, (m, _d, p) => fmt(p.n_images, m[1])],

  // Settings 6.1–7.7 dynamic strings
  [/^изменено:\s*(\d+)$/, (m, _d, p) => fmt(p.modified_n, m[1])],
  [/^Изменено параметров:\s*(\d+)$/, (m, _d, p) => fmt(p.modified_params_n, m[1])],
  [/^Отличается от стандарта:\s*(\d+)\s+из\s+(\d+)\s+параметров\.$/, (m, _d, p) => fmt(p.differs_from_default, m[1], m[2])],
  [/^изменено из\s+(\d+)$/, (m, _d, p) => fmt(p.modified_of_n, m[1])],
  [/^Все\s+(\d+)\s+параметров KarrentaOS используют исходные значения\. Попробуйте выбрать быстрый профиль или изменить тему\.$/, (m, _d, p) => fmt(p.all_defaults_msg, m[1])],
  [/^Скопировать все\s+(\d+)\s+параметров в буфер обмена$/, (m, _d, p) => fmt(p.copy_all_n_settings, m[1])],
  [/^из ~5 МБ localStorage\s*\(([0-9.,]+%)\)\s*·\s*(\d+)\s*ключей$/, (m, _d, p) => fmt(p.ls_quota_summary, m[1], m[2])],
  [/^Сброшено:\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.reset_item, rec(m[1], lang, depth))],
  [/^Профиль «(.+)» применён$/, (m, _d, p, lang, depth) => fmt(p.preset_applied, rec(m[1], lang, depth))],
  [/^Стиль «(.+)» применён$/, (m, _d, p, lang, depth) => fmt(p.style_applied, rec(m[1], lang, depth))],
  [/^Импортировано настроек:\s*(\d+)$/, (m, _d, p) => fmt(p.imported_n_settings, m[1])],
  [/^Скругление\s+(\d+)\s*px$/, (m, _d, p) => fmt(p.rounding_px, m[1])],
  [/^Стекло\s+(\d+)\s*%$/, (m, _d, p) => fmt(p.glass_pct, m[1])],
  [/^Текст\s+(\d+)\s*%$/, (m, _d, p) => fmt(p.text_pct, m[1])],
  [/^Плотность:\s*(.+?)\s*·\s*(#[0-9A-Fa-f]{6})$/, (m, _d, p, lang, depth) => fmt(p.density_hex, rec(m[1], lang, depth), m[2])],
  [/^Плотность\s+(.+)$/, (m, d, _p, lang, depth) => `${d['Плотность'] || 'Density'} ${rec(m[1], lang, depth)}`],
  [/^Сборка\s+([A-Za-z0-9._-]+)$/, (m, d) => `${d['Сборка'] || 'Build'} ${m[1]}`],
  [/^в реестре KOS\s+(.+)$/, (m, d) => `${d['в реестре KOS'] || 'in KOS registry'} ${m[1]}`],
  [/^11 языков:\s*(.+)$/, (m, d) => `${d['11 языков'] || '11 languages'}: ${m[1]}`],
  [/^10 языков:\s*(.+)$/, (m, d) => `${d['10 языков'] || '10 languages'}: ${m[1]}`],
  [/^Сейчас\s+(\d+)\s*%\s*·\s*экран\s+(\d+)\s*×\s*(\d+)$/, (m, _d, p) => fmt(p.scale_now, m[1], m[2], m[3])],
  [/^Авто\s*\((\d+)\s*%\)$/, (m, _d, p) => fmt(p.scale_auto, m[1])],
  [/^(\d+)\s*%\s*—\s*без масштаба$/, (m, _d, p) => fmt(p.scale_none, m[1])],
  [/^(\d+)\s*%\s*—\s*не помещается$/, (m, _d, p) => fmt(p.scale_nofit, m[1])],
  [/^(\d+)\s*команд$/, (m, _d, p) => fmt(p.n_commands, m[1])],
  [/^(\d+)\s*эл\.$/, (m, _d, p) => fmt(p.n_elements, m[1])],
  [/^(\d+)\s*записей$/, (m, _d, p) => fmt(p.n_entries, m[1])],
  [/^Акцент\s+(#[0-9a-fA-F]{6})$/, (m, _d, p) => fmt(p.accent_hex, m[1])],
  [/^Обзор\s+([0-9.]+(?:\s+GA)?)$/, (m, _d, p) => fmt(p.whats_new_ver, m[1])],
  [/^Обзор KarrentaOS\s+(.+)$/, (m, _d, p) => fmt(p.overview_kos_ver, m[1])],
  [/^(.+?)\s*·\s*KNFS 2, 168 виджетов и 4 дизайн-языка\.$/, (m, _d, p, lang, depth) => fmt(p.about_summary_knfs, rec(m[1], lang, depth))],

  // Desktop Native, Security, Progress, OOBE dynamic patterns
  [/^Загрузка обновления:\s*(\d+)%$/, (m, d) => `${d['Загрузка обновления'] || 'Downloading update'}: ${m[1]}%`],
  [/^Доступна новая версия\s+(.+?)\s*\(текущая:\s*(.+?)\)$/, (m, d) => `${d['Доступна новая версия'] || 'New version available'} ${m[1]} (${d['текущая'] || 'current'}: ${m[2]})`],
  [/^Автоматическая проверка из GitHub\s*\((.+)\)$/, (m, d) => `${d['Автоматическая проверка из GitHub'] || 'Automatic check from GitHub'} (${m[1]})`],
  [/^Установить\s+([0-9.]+)$/, (m, d) => `${d['Установить'] || 'Install'} ${m[1]}`],
  [/^Пространство настроено,\s*(.+)$/, (m, d) => `${d['Пространство настроено'] || 'Space configured'}, ${m[1].trim() === 'Гость' ? (d['Гость'] || m[1]) : m[1]}`],
  [/^ревизия #(\d+)$/, (m, d) => `${d['ревизия'] || 'revision'} #${m[1]}`],

  // Widgets & Anniversary apps
  [/^Выполнено\s+(\d+)\s+из\s+(\d+)$/, (m, _d, p) => fmt(p.done_a_of_b, m[1], m[2])],
  [/^(\d+)%\s+завершено$/, (m, _d, p) => fmt(p.pct_done, m[1])],
  [/^(\d+)\s*симв\.$/, (m, _d, p) => fmt(p.n_chars, m[1])],
  [/^Поколение\s+(\d+\.\d+)$/, (m, _d, p) => fmt(p.generation_n, m[1])],
  [/^Эпоха\s+(\d+\.\d+)\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.era_n, m[1], rec(m[2], lang, depth))],
  [/^Далее:\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.next_label, rec(m[1], lang, depth))],
  [/^◐\s*Тон\s+(\d+)\/(\d+)$/, (m, _d, p) => fmt(p.tone_a_b, m[1], m[2])],
  [/^Полная хронология всех\s+(\d+)\s+релизов — от 1\.0\.0 до (.+)$/, (m, _d, p) => fmt(p.museum_chronology, m[1], m[2])],
  [/^Выпуск\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.release_v, rec(m[1], lang, depth))],
  [/^выпусков:\s*(\d+)$/, (m, _d, p) => fmt(p.releases_n, m[1])],
  [/^Запустить\s+([0-9.]+)$/, (m, _d, p) => fmt(p.launch_v, m[1])],
  [/^Применить\s+([0-9.]+)$/, (m, _d, p) => fmt(p.apply_v, m[1])],
  [/^Плитка\s+(\d+)$/, (m, _d, p) => fmt(p.tile_n, m[1])],
  [/^Ходов:\s*(\d+)$/, (m, _d, p) => fmt(p.moves_n, m[1])],
  [/^Демонстрация KarrentaOS\s+(.+)$/, (m, _d, p) => fmt(p.demo_kos, m[1])],
  [/^Снимков:\s*(\d+)\s*\/\s*(\d+)$/, (m, _d, p) => fmt(p.snapshots_a_b, m[1], m[2])],
  [/^Снимков:\s*(\d+)$/, (m, d) => `${d['Снимки'] || 'Snapshots'}: ${m[1]}`],
  [/^Версий файлов:\s*(\d+)$/, (m, _d, p) => fmt(p.file_versions_n, m[1])],
  [/^Документы в снимке\s*\((\d+)\)$/, (m, _d, p) => fmt(p.docs_in_snapshot, m[1])],
  [/^За\s+месяц$/, (_m, _d, p) => p.for_month],
  [/^За\s+год$/, (_m, _d, p) => p.for_year],
  [/^готово:\s*(\d+)$/, (m, _d, p) => fmt(p.ready_n, m[1])],
  [/^Капсулы времени\s*\((\d+)\)$/, (m, _d, p) => fmt(p.capsules_n, m[1])],
  [/^Записей:\s*(\d+)$/, (m, _d, p) => fmt(p.entries_n, m[1])],
  [/^Запечатана до\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.sealed_until, rec(m[1], lang, depth))],
  [/^Файлов:\s*(\d+);\s*папок:\s*(\d+)$/, (m, _d, p) => fmt(p.files_folders_n, m[1], m[2])],
  [/^Файлов:\s*(\d+)$/, (m, _d, p) => fmt(p.files_colon_n, m[1])],
  [/^Установлена KarrentaOS\s+(.+)$/, (m, _d, p) => fmt(p.installed_kos, m[1])],
  [/^Столов:\s*(\d+)$/, (m, _d, p) => fmt(p.spaces_n, m[1])],
  [/^Шаблонов:\s*(\d+)$/, (m, _d, p) => fmt(p.templates_n, m[1])],
  [/^(.+?)\s*·\s*окон:\s*(\d+)$/, (m, _d, p, lang, depth) => fmt(p.windows_n_pair, rec(m[1], lang, depth), m[2])],
  [/^Папки Dock\s*\((\d+)\)$/, (m, _d, p) => fmt(p.dock_folders_n, m[1])],
  [/^Сценариев:\s*(\d+)$/, (m, _d, p) => fmt(p.routines_n, m[1])],
  [/^Каждый день\s+(\d{2}:\d{2})$/, (m, _d, p) => fmt(p.daily_at, m[1])],
  [/^Фокус\s+(\d+)\s*мин$/, (m, _d, p) => fmt(p.focus_n_min, m[1])],
  [/^Запущен сценарий «(.+)»$/, (m, _d, p) => fmt(p.routine_ran, m[1])],
  [/^Орбита\s+(\d+)$/, (m, _d, p) => fmt(p.orbit_n, m[1])],
  [/^Пространство\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.space_dot, rec(m[1], lang, depth))],
  [/^Оформление\s*·\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.design_dot, rec(m[1], lang, depth))],
  [/^Круг\s*#(\d+)$/, (m, _d, p) => fmt(p.lap_n, m[1])],
  [/^\+(\d+)\s*мин$/, (m, _d, p) => fmt(p.plus_n_min, m[1])],
  [/^Таймер\s*·\s*(\d+)\s*мин$/, (m, _d, p) => fmt(p.timer_n_min, m[1])],
  [/^Таймер на\s+(\d+)\s*мин запущен$/, (m, _d, p) => fmt(p.timer_started, m[1])],
  [/^Пора открыть капсулу «(.+)»$/, (m, _d, p) => fmt(p.capsule_ready_msg, m[1])],
  [/^Документы KNFS 2\s*\((\d+)\)$/, (m, _d, p) => fmt(p.knfs_docs_n, m[1])],
  [/^«(.+)» импортирован в Загрузки KNFS 2$/, (m, _d, p) => fmt(p.imported_to_downloads, m[1])],
  [/^(\d+)\s*·\s*связей:\s*(\d+)$/, (m, _d, p) => fmt(p.nodes_edges, m[1], m[2])],
  [/^Все\s*\((\d+)\)$/, (m, _d, p) => fmt(p.all_n, m[1])],
  [/^Новых\s*·\s*(\d+)$/, (m, _d, p) => fmt(p.new_n, m[1])],
  [/^Свойства:\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.properties_of, rec(m[1], lang, depth))],
  [/^Версий:\s*(\d+)$/, (m, _d, p) => fmt(p.versions_n, m[1])],
  [/^(\d+);\s*символов:\s*(\d+)$/, (m, _d, p) => fmt(p.lines_chars_n, m[1], m[2])],
  [/^Откатить к\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.revert_to, rec(m[1], lang, depth))],
  [/^([0-9.,\s]+(?:ТБ|ГБ|МБ|КБ|Б|TB|GB|MB|KB|B))\s*свободно из\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.free_of_total, rec(m[1], lang, depth), rec(m[2], lang, depth))],
  [/^(.+?)\s*\(([0-9\s.,]+)\s*байт\)$/, (m, _d, p, lang, depth) => fmt(p.bytes_paren, rec(m[1], lang, depth), m[2])],
  [/^Отменено:\s*(.+)$/, (m, _d, p, lang, depth) => fmt(p.undone_action, rec(m[1], lang, depth))],
  // Fallback action target patterns (checked AFTER exact dictionary and specific patterns)
  [/^Открыть\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.open_target, rec(m[1], lang, depth))],
  [/^Действия с\s+(.+)$/, (m, _d, p) => fmt(p.actions_for, m[1])],
  [/^Вернуть\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.restore_target, rec(m[1], lang, depth))],
  [/^Удалить\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.delete_target, rec(m[1], lang, depth))],
  [/^Сбросить\s+(.+)$/, (m, _d, p, lang, depth) => fmt(p.reset_target, rec(m[1], lang, depth))],
  // Generic section header with count: e.g. "Персонализация (3)"
  [/^(.+?)\s*\((\d+)\)$/, (m, _d, _p, lang, depth) => {
    const inner = rec(m[1], lang, depth);
    return inner !== m[1].trim() ? `${inner} (${m[2]})` : m[0];
  }],
];

const COMPOUND_SEPARATORS = [' · ', ' — ', ' | ', ' / ', ', '];

function translateCompound(trimmed, lang, depth) {
  if (depth >= 4) return undefined;

  // 1. Directional arrow suffix: "Имя ↑" -> "Name ↑"
  const arrowM = /^(.+?)\s*([↑↓▲▼←→])$/.exec(trimmed);
  if (arrowM) {
    const base = translateText(arrowM[1].trim(), lang, depth + 1);
    if (base !== arrowM[1].trim()) return `${base} ${arrowM[2]}`;
  }

  // 2. Parenthetical suffix: "Поиск и замена (Ctrl+F / Ctrl+H)", "Плотный (1.3)", "Язык и время (10 языков)"
  const parenM = /^(.+?)\s*\(([^()]+)\)$/.exec(trimmed);
  if (parenM) {
    const rawBase = parenM[1].trim();
    const rawInner = parenM[2].trim();
    const tBase = translateText(rawBase, lang, depth + 1);
    const tInner = translateText(rawInner, lang, depth + 1);
    if (tBase !== rawBase || tInner !== rawInner) {
      return `${tBase} (${tInner})`;
    }
  }

  // 3. Multi-segment separators (middle dot, em dash, pipe, slash, comma)
  for (let i = 0; i < COMPOUND_SEPARATORS.length; i++) {
    const sep = COMPOUND_SEPARATORS[i];
    if (!trimmed.includes(sep)) continue;
    const parts = trimmed.split(sep);
    let changed = false;
    const mapped = parts.map(part => {
      const tPart = translateText(part, lang, depth + 1);
      if (tPart !== part) changed = true;
      return tPart;
    });
    if (changed) return mapped.join(sep);
  }

  // 4. Colon-space label prefix: "Сортировка: Обновлено / А–Я / Создано" -> split on first ": "
  const colonIdx = trimmed.indexOf(': ');
  if (colonIdx > 0 && colonIdx < trimmed.length - 2) {
    const left = trimmed.slice(0, colonIdx);
    const right = trimmed.slice(colonIdx + 2);
    const tLeft = translateText(left, lang, depth + 1);
    const tRight = translateText(right, lang, depth + 1);
    if (tLeft !== left || tRight !== right) {
      return `${tLeft}: ${tRight}`;
    }
  }

  return undefined;
}

export function translateText(text, lang = getLang(), depth = 0) {
  if (lang === 'ru' || typeof text !== 'string' || !text) return text;
  const pack = PACKS[lang];
  if (!pack) return text;
  const trimmed = text.trim();
  if (!trimmed) return text;

  let out = pack.exact[trimmed];
  if (out === undefined) {
    for (let i = 0; i < DICT_PATTERNS.length; i++) {
      const [re, repl] = DICT_PATTERNS[i];
      const match = re.exec(trimmed);
      if (match) {
        out = repl(match, pack.exact, pack.phrases, lang, depth);
        break;
      }
    }
  }
  if (out === undefined) {
    out = translateCompound(trimmed, lang, depth);
  }
  if (out === undefined) {
    const dated = translateRussianDateFragment(trimmed, lang);
    if (dated !== trimmed) out = dated;
  }
  if (out === undefined || out === trimmed) return text;

  const start = text.indexOf(trimmed);
  const end = start + trimmed.length;
  return text.slice(0, start) + out + text.slice(end);
}

// ——— Safe, lossless multi-language DOM translation ———
const SKIP_TEXT_ONLY_SELECTOR = 'textarea, .note-body';
const SKIP_TEXT_SELECTOR =
  'script, style, textarea, code, pre, [data-no-i18n], .terminal-output, .ide-code-layer, .ide-highlight, .note-body, .br-frame';
const SKIP_ATTR_SELECTOR =
  'script, style, code, pre, [data-no-i18n], .terminal-output, .ide-code-layer, .ide-highlight, .br-frame';
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tooltip'];
const observers = new WeakMap();
const activeObservers = new Set();
const originalText = new WeakMap();
const lastTranslatedText = new WeakMap();
const originalAttrs = new WeakMap();
const lastTranslatedAttrs = new WeakMap();
let originalDocTitle = null;
let lastTranslatedDocTitle = null;

function translateDocumentTitle(lang = getLang()) {
  if (typeof document !== 'object' || !document || typeof document.title !== 'string' || !document.title) return;
  const val = document.title;
  let source;
  if (originalDocTitle !== null && lastTranslatedDocTitle === val) {
    source = originalDocTitle;
  } else {
    source = val;
    originalDocTitle = source;
  }
  const next = lang === 'ru' ? source : translateText(source, lang);
  if (next !== val) document.title = next;
  lastTranslatedDocTitle = next;
}

function discardObserverRecords() {
  for (const obs of activeObservers) obs.takeRecords();
}

function shouldSkipText(el) {
  if (!el || el.nodeType !== 1) return false;
  if (typeof el.matches === 'function' && el.matches(SKIP_TEXT_SELECTOR)) return true;
  if (typeof el.closest === 'function' && el.closest(SKIP_TEXT_SELECTOR)) return true;
  return false;
}

function shouldSkipAttrs(el) {
  if (!el || el.nodeType !== 1) return false;
  if (typeof el.matches === 'function' && el.matches(SKIP_ATTR_SELECTOR)) return true;
  if (typeof el.closest === 'function' && el.closest(SKIP_ATTR_SELECTOR)) return true;
  return false;
}

function translateElementAttrsFast(el, lang = getLang()) {
  let origMap = originalAttrs.get(el);
  let lastMap = lastTranslatedAttrs.get(el);
  for (let i = 0; i < TRANSLATED_ATTRS.length; i++) {
    const attr = TRANSLATED_ATTRS[i];
    const val = el.getAttribute?.(attr);
    if (!val) continue;
    let source;
    if (origMap && origMap.has(attr) && lastMap && lastMap.get(attr) === val) {
      source = origMap.get(attr);
    } else {
      source = val;
      if (!origMap) {
        origMap = new Map();
        originalAttrs.set(el, origMap);
      }
      origMap.set(attr, source);
    }
    const next = lang === 'ru' ? source : translateText(source, lang);
    if (next !== val) el.setAttribute(attr, next);
    if (!lastMap) {
      lastMap = new Map();
      lastTranslatedAttrs.set(el, lastMap);
    }
    lastMap.set(attr, next);
  }
}

function translateElementAttrs(el, lang = getLang()) {
  if (!el || el.nodeType !== 1 || shouldSkipAttrs(el)) return;
  translateElementAttrsFast(el, lang);
}

function translateTextNodeFast(node, lang = getLang()) {
  const val = node.nodeValue;
  if (!val || !val.trim()) return;
  let source;
  if (originalText.has(node) && lastTranslatedText.get(node) === val) {
    source = originalText.get(node);
  } else {
    source = val;
    originalText.set(node, source);
  }
  const next = lang === 'ru' ? source : translateText(source, lang);
  if (next !== val) node.nodeValue = next;
  lastTranslatedText.set(node, next);
}

function translateTextNode(node, lang = getLang()) {
  if (!node || node.nodeType !== 3) return;
  if (shouldSkipText(node.parentElement)) return;
  translateTextNodeFast(node, lang);
}

export function translateTree(root) {
  const lang = getLang();
  if (!root) return;
  if (lang === 'ru' && !hasTranslatedDom) return;
  if (lang !== 'ru') {
    if (!PACKS[lang]) return;
    hasTranslatedDom = true;
  }

  if (typeof document === 'object' && document && (root === document || root === document.body || root === document.documentElement)) {
    translateDocumentTitle(lang);
  }

  if (root.nodeType === 3) {
    translateTextNode(root, lang);
    discardObserverRecords();
    return;
  }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) {
    if (shouldSkipAttrs(root)) return;
    translateElementAttrsFast(root, lang);
    if (shouldSkipText(root)) {
      discardObserverRecords();
      return;
    }
  }

  const doc = root.ownerDocument || (typeof document === 'object' ? document : null);
  if (doc && typeof doc.createTreeWalker === 'function') {
    const walker = doc.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */, {
      acceptNode(node) {
        if (node.nodeType === 1) {
          if (typeof node.matches === 'function' && node.matches(SKIP_ATTR_SELECTOR)) return 2 /* FILTER_REJECT */;
          return 1 /* FILTER_ACCEPT */;
        }
        if (node.nodeType === 3) {
          const parent = node.parentElement;
          if (parent && typeof parent.matches === 'function' && parent.matches(SKIP_TEXT_ONLY_SELECTOR)) return 2;
          return 1;
        }
        return 1;
      },
    });
    let current = walker.nextNode();
    while (current) {
      if (current.nodeType === 1) translateElementAttrsFast(current, lang);
      else if (current.nodeType === 3) translateTextNodeFast(current, lang);
      current = walker.nextNode();
    }
    discardObserverRecords();
    return;
  }

  // Minimal fallback walker for non-standard DOM stubs.
  const kids = root.childNodes;
  if (!kids) return;
  for (let i = 0; i < kids.length; i++) translateTree(kids[i]);
  discardObserverRecords();
}

export function installDomI18n(root) {
  const target = root || (typeof document === 'object' ? document.body || document.documentElement : null);
  if (!target || typeof MutationObserver !== 'function') return null;
  if (observers.has(target)) return observers.get(target);

  let scheduled = false;
  const pendingNodes = new Set();
  const pendingAttrs = new Set();

  const flush = () => {
    scheduled = false;
    const lang = getLang();
    if (lang === 'ru' || !PACKS[lang]) {
      pendingNodes.clear();
      pendingAttrs.clear();
      return;
    }
    const attrs = [...pendingAttrs];
    const nodes = [...pendingNodes];
    pendingAttrs.clear();
    pendingNodes.clear();
    for (let i = 0; i < attrs.length; i++) translateElementAttrs(attrs[i], lang);
    for (let i = 0; i < nodes.length; i++) translateTree(nodes[i]);
    observer.takeRecords();
  };

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flush);
  };

  const observer = new MutationObserver(mutations => {
    if (getLang() === 'ru') return;
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === 'characterData') {
        if (m.target) pendingNodes.add(m.target);
      } else if (m.type === 'attributes') {
        if (m.target) pendingAttrs.add(m.target);
      } else if (m.type === 'childList' && m.addedNodes) {
        for (let j = 0; j < m.addedNodes.length; j++) {
          pendingNodes.add(m.addedNodes[j]);
        }
      }
    }
    if (pendingNodes.size || pendingAttrs.size) schedule();
  });

  observer.observe(target, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: TRANSLATED_ATTRS,
  });

  observers.set(target, observer);
  activeObservers.add(observer);
  if (getLang() !== 'ru') translateTree(target);
  return observer;
}
