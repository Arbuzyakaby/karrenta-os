import { brandLogo } from '../ui/brand.js';
import { release } from '../core/release.js';

const palette = [
  ['Сигнал', '#EF4444', 'red', 'Акцент'],
  ['Тушь', '#0A0A0A', 'ink', 'Текст и контуры'],
  ['Бумага', '#FAFAFA', 'bg', 'Основной фон'],
  ['Графит', '#525252', 'ink-2', 'Подписи'],
];
const families = [
  ['Display', 'Заголовки'],
  ['Sans', 'Текст и элементы управления'],
  ['Radius', 'Акцентные надписи'],
  ['Mono', 'Код и числа'],
];
const $ = selector => document.querySelector(selector);
$('#version').textContent = 'KarrentaOS ' + release.label;
let messageTimer;
function notify(text) {
  clearTimeout(messageTimer);
  $('[role=status]').textContent = text;
  messageTimer = setTimeout(() => { $('[role=status]').textContent = ''; }, 2500);
}

const theme = $('#theme');
function setDark(dark) {
  document.documentElement.classList.toggle('dark', dark);
  const label = dark ? 'Светлая тема' : 'Тёмная тема';
  theme.querySelector('span').textContent = label;
  theme.setAttribute('aria-label', label);
  theme.title = label;
}
const mode = new URLSearchParams(location.search).get('theme');
setDark(mode ? mode === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
theme.onclick = () => setDark(!document.documentElement.classList.contains('dark'));

$('#mark').innerHTML = brandLogo(64);
const logoFiles = {};
for (const [variant, title] of [['color', 'Основной'], ['mono', 'Монохромный']]) {
  const logo = brandLogo(64, variant);
  const filename = `KarrentaOS-${variant}.svg`;
  const svg = logo.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  logoFiles[filename] = new TextEncoder().encode(svg);
  $('.logos').insertAdjacentHTML('beforeend', `<article><div>${logo}</div>
    <a download="${filename}" href="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}"
      aria-label="Скачать логотип SVG, ${title}">${title}<svg aria-hidden="true"><use href="#download"/></svg></a></article>`);
}

for (const [name, hex, token, use] of palette) {
  const button = document.createElement('button');
  button.style.background = hex;
  button.style.color = ['ink','ink-2'].includes(token) ? '#FAFAFA' : '#0A0A0A';
  button.innerHTML = `<b>${name}</b>${use}<span>${hex}<svg aria-hidden="true"><use href="#copy"/></svg></span>`;
  button.title = `Скопировать ${hex}`;
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(hex);
      notify(`Скопировано ${hex}`);
    } catch {
      const selection = getSelection();
      selection.selectAllChildren(button.querySelector('span'));
      notify('Код выделен. Скопируйте его вручную.');
    }
  };
  $('.swatches').append(button);
}

const sample = $('#sample');
for (const [name, use] of families) {
  $('.specimens').insertAdjacentHTML('beforeend',
    `<div><b>Karrenta ${name}<small>${use}</small></b><output style="font-family:'Karrenta ${name}'"></output></div>`);
}
function updateSpecimens() {
  for (const output of document.querySelectorAll('output')) output.textContent = sample.value || sample.placeholder;
}
sample.addEventListener('input', updateSpecimens);
updateSpecimens();

const toggle = $('[role=switch]');
toggle.onclick = () => toggle.setAttribute('aria-checked', $('.window').classList.toggle('dark'));

$('#kit').onclick = async function () {
  this.disabled = true;
  try {
    const { zipSync } = await import('../vendor/zip.js');
    const css = palette.map(([, hex, token]) => `  --mos-${token}: ${hex};`).join('\n');
    const files = { ...logoFiles, 'palette.css': new TextEncoder().encode(`:root {\n${css}\n}\n`) };
    const paths = ['styles/base/fonts.css'];
    for (const [name] of families) {
      for (const subset of ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']) {
        paths.push(`assets/fonts/karrenta-${name.toLowerCase()}-${subset}.woff2`);
      }
    }
    await Promise.all(paths.map(async path => {
      const response = await fetch(path);
      if (!response.ok) throw new Error(path);
      files[path] = new Uint8Array(await response.arrayBuffer());
    }));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }));
    link.download = 'KarrentaOS-7.4.zip';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    notify('Не удалось собрать архив. Обновите страницу и попробуйте ещё раз.');
  } finally {
    this.disabled = false;
  }
};
