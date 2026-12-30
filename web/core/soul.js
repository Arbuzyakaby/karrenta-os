// KarrentaOS 7.8 «How Welcome is Your Love» — thin client bridge to Rust Soul Engine (/system/soul/*).
const cache = { greeting: null, frog: null, stats: null, quotes: Object.create(null) };
let loveTotal = 78;
let frogPets = 0;

const FALLBACK = {
  desktop: 'Порядок в форме, тепло в деле.',
  notes: 'Тишина, курсор и твоя мысль — ничего лишнего.',
  focus: 'Один шаг в тишине стоит громкой суеты.',
  music: 'Для тихого вечера с тёплым чаем и выключенным шумом.',
  trash: 'Здесь тихо и легко — ничего лишнего не держит прошлое.',
  files: 'В этой папке пока тихо — перетащи файл или создай что-то новое.',
  browser: 'Куда заглянем сегодня? Сеть огромна, но дома уютнее.',
  games: 'Ещё один раунд — и рекорд точно будет твоим!',
  terminal: 'Командная строка тоже умеет быть тёплой. Попробуй love и frog.',
  calendar: 'Впереди свободный день — оставь немного места и для отдыха.',
  tasks: 'Список чист — можно просто перевести дух.',
  about: 'Сделано с любовью небольшой командой из Минска — чтобы за экраном было тепло.',
  frog: 'Ква! Лягушка-мастер на смене и бережёт уют системы.',
};

const canFetch = () =>
  typeof window === 'object' &&
  typeof fetch === 'function' &&
  typeof location === 'object' &&
  /^https?:/.test(location?.protocol || '');

export function getSoulPhrase(app = 'desktop') {
  return cache.quotes[app] || FALLBACK[app] || FALLBACK.desktop;
}

export function getSoulState() {
  return { loveTotal, frogPets, frog: cache.frog, greeting: cache.greeting };
}

export async function fetchSoulGreeting(name = '') {
  if (!canFetch()) return { phrase: FALLBACK.desktop, greeting: 'Добрый день', period: 'day' };
  const hour = new Date().getHours();
  const qs = new URLSearchParams({ hour: String(hour), name: String(name || '') });
  try {
    const res = await fetch(`/system/soul/greeting?${qs}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      cache.greeting = data;
      if (data?.phrase) cache.quotes.desktop = data.phrase;
      return data;
    }
  } catch {}
  return { phrase: FALLBACK.desktop, greeting: 'Добрый день', period: 'day' };
}

export async function fetchSoulQuote(app = 'desktop') {
  if (!canFetch()) return { app, phrase: getSoulPhrase(app) };
  try {
    const res = await fetch(`/system/soul/quote?app=${encodeURIComponent(app)}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data?.phrase) cache.quotes[app] = data.phrase;
      return data;
    }
  } catch {}
  return { app, phrase: getSoulPhrase(app) };
}

export async function petFrogMaster() {
  frogPets += 1;
  if (!canFetch()) {
    return { name: 'Лягушка-мастер', pets: frogPets, rank: 'Добрый знакомый', quote: FALLBACK.frog };
  }
  try {
    const res = await fetch('/system/soul/frog/pet', { method: 'POST', cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      frogPets = Number(data?.pets) || frogPets;
      cache.frog = data;
      cache.quotes.frog = data?.quote || FALLBACK.frog;
      return data;
    }
  } catch {}
  return { name: 'Лягушка-мастер', pets: frogPets, rank: 'Добрый знакомый', quote: FALLBACK.frog };
}

export async function sendSystemLove() {
  loveTotal += 1;
  if (!canFetch()) {
    return { count: loveTotal, message: 'Тепло долетело до Минска! Команда Karrenta Nova Studios улыбается.' };
  }
  try {
    const res = await fetch('/system/soul/love', { method: 'POST', cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      loveTotal = Number(data?.count) || loveTotal;
      return data;
    }
  } catch {}
  return { count: loveTotal, message: 'Тепло долетело до Минска! Команда Karrenta Nova Studios улыбается.' };
}

export function calcSoulHint(value) {
  const clean = String(value ?? '').trim().replace(',', '.').replace(/\s+/g, '');
  if (clean === '42') return 'Ответ на главный вопрос жизни, вселенной и всего такого.';
  if (clean === '7.8' || clean === '7.80') return 'KarrentaOS 7.8 «How Welcome is Your Love» ♥';
  if (clean === '143') return '1-4-3 — «I love you» на старом добром языке пейджеров ♥';
  if (clean === '404') return 'Ошибка 404: плохое настроение не найдено.';
  if (clean === '1337') return 'Лягушка-мастер одобряет этот расчёт!';
  return '';
}

export function frogBadgeHtml(cls = '', label = 'Лягушка-мастер') {
  const extra = cls ? ` ${cls}` : '';
  return `<button type="button" class="kos-frog-btn${extra}" data-frog-pet="1" title="${label}" aria-label="${label}"><img src="./assets/frog.svg" alt="${label}" decoding="async"></button>`;
}
