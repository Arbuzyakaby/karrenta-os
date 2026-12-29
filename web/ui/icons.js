// KarrentaOS 7.0 Мозаика — строгие геометрические векторные значки.
// Без градиентов, без сторонних пакетов иконок, минимальный размер DOM.
import { BRAND_MARK_PATH } from './brand.js';

const paths = {
  // ——— Альбом 2.0 ———
  marker: '<path d="m15 4.5 4.5 4.5L11 17.5H6.5V13L15 4.5Z"/><path d="m12.5 7 4.5 4.5"/><path d="M4.5 20.5h8"/>',
  spray: '<rect x="4.5" y="10" width="7.5" height="10"/><path d="M6.2 10V7.6h4.1V10M8.2 7.6V5.4h2.6"/><circle cx="16" cy="5.5" r=".7" fill="currentColor" stroke="none"/><circle cx="19" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.8" r=".7" fill="currentColor" stroke="none"/><circle cx="19.4" cy="12" r=".7" fill="currentColor" stroke="none"/>',
  eraser: '<path d="M9 19.5h10.5"/><path d="m4.8 14.4 9.4-9.4 4.8 4.8-7.4 7.4H7.9l-3.1-2.8Z"/><path d="m8.6 10.6 4.8 4.8"/>',
  bucket: '<path d="M4.9 11.6 11.4 5.1l7 7-7.1 7.1-6.4-6.4Z"/><path d="M5.2 12.2h13"/><path d="M9.2 7.3 6.7 4.8"/><path d="M20.2 15.4s1.5 1.9 1.5 2.9a1.5 1.5 0 0 1-3 0c0-1 1.5-2.9 1.5-2.9Z"/>',
  eyedropper: '<path d="M16.6 4.4 19.6 7.4l-2.3 2.3-3-3 2.3-2.3Z"/><path d="m13 6.6 4.4 4.4"/><path d="m14.6 8.3-8.7 8.7-.9 3.5 3.5-.9 8.7-8.7"/>',
  line: '<path d="M6 18 18 6"/><circle cx="5" cy="19" r="1.5"/><circle cx="19" cy="5" r="1.5"/>',
  square: '<rect x="4.5" y="5.5" width="15" height="13"/>',
  circle: '<ellipse cx="12" cy="12" rx="7.8" ry="6.9"/>',
  type: '<path d="M5.5 7.2V5.5h13v1.7"/><path d="M12 5.5v13"/><path d="M9.3 18.5h5.4"/>',
  move: '<path d="M12 3.5v17M3.5 12h17"/><path d="m9.5 6 2.5-2.5L14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5"/>',
  hand: '<path d="M8 12.6V6.8h2.8v4.7M10.8 11V5.4h2.8V11M13.6 11V6.4h2.8v5.1M16.4 11.6V9h2.8v5.5a6 6 0 0 1-6 6h-2L6 15.5l2-1.8"/>',
  eyeOff: '<path d="m4 4 16 16"/><path d="M10.6 6.1A8.8 8.8 0 0 1 12 6c5 0 8.5 4.6 9 6-.3.8-1.2 2.2-2.6 3.6M6.4 7.6C4.6 8.9 3.4 10.7 3 12c.6 1.6 4 6 9 6a8.6 8.6 0 0 0 4.3-1.2"/>',
  zoomIn: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5M8.25 10.75h5M10.75 8.25v5"/>',
  zoomOut: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5M8.25 10.75h5"/>',
  flipH: '<path d="M12 3.5v17" stroke-dasharray="2 2.6"/><path d="M9 7.5 4 17h5V7.5ZM15 7.5l5 9.5h-5V7.5Z"/>',
  flipV: '<path d="M3.5 12h17" stroke-dasharray="2 2.6"/><path d="M7.5 9 17 4v5H7.5ZM7.5 15l9.5 5v-5H7.5Z"/>',
  rotateLeft: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4.2h4.2"/>',
  rotateRight: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  swap: '<path d="M7 4.5 4.5 7 7 9.5"/><path d="M4.5 7h14v5"/><path d="m17 19.5 2.5-2.5-2.5-2.5"/><path d="M19.5 17h-14v-5"/>',
  merge: '<path d="M7 4.5v4l5 5v6M17 4.5v4l-5 5"/><path d="m9 17 3 3 3-3"/>',
  // ——— Навигация и действия ———
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  chevron: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  chevronDown: '<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>',
  chevronUp: '<path d="m5.5 14.5 6.5-6.5 6.5 6.5"/>',
  up: '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>',
  arrowRight: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5.5 12h13"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  more: '<rect x="4.5" y="10.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="10.8" y="10.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="17.1" y="10.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
  moreV: '<rect x="10.8" y="4.5" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="10.8" y="10.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/><rect x="10.8" y="17.1" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  external: '<path d="M13.5 4.5h6v6M19.5 4.5l-8 8"/><path d="M17.5 13.5v6h-13v-13h6"/>',
  link: '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5"/><path d="M4.5 16.5V20h15v-3.5"/>',
  upload: '<path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9"/><path d="M4.5 16.5V20h15v-3.5"/>',
  update: '<path d="M12 4v10m-4-4 4 4 4-4"/><path d="M5 15.5V20h14v-4.5"/><rect x="17" y="4" width="3" height="3" fill="currentColor" stroke="none"/>',
  // ——— Окна ———
  maximize: '<rect x="5.5" y="5.5" width="13" height="13"/>',
  restore: '<rect x="4.5" y="8.5" width="11" height="11"/><path d="M8.5 5.5h10v10"/>',
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M9.5 4.5v15M6 8.5h1.2M6 11.5h1.2"/>',
  layout: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M12 4.5v15M12 12h8.5"/>',
  pane: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M3.5 9h17"/>',
  tabs: '<path d="M3.5 19.5v-13h6l1.5 2.5h9.5v10.5"/><path d="M3 19.5h18"/>',
  details: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M14.5 4.5v15M6.5 9h5M6.5 12h5M6.5 15h3"/>',
  preview: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M13.5 4.5v15"/><path d="m15.5 15 1.6-2 1.4 1.7"/>',
  // ——— Виды и сортировка ———
  grid: '<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>',
  gridLarge: '<rect x="4" y="4" width="16" height="16"/><path d="m4.5 16 4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5"/>',
  gridSmall: '<path d="M4.5 4.5h3v3h-3zM10.5 4.5h3v3h-3zM16.5 4.5h3v3h-3zM4.5 10.5h3v3h-3zM10.5 10.5h3v3h-3zM16.5 10.5h3v3h-3zM4.5 16.5h3v3h-3zM10.5 16.5h3v3h-3zM16.5 16.5h3v3h-3z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><rect x="4" y="5" width="2" height="2" fill="currentColor" stroke="none"/><rect x="4" y="11" width="2" height="2" fill="currentColor" stroke="none"/><rect x="4" y="17" width="2" height="2" fill="currentColor" stroke="none"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="M3.5 9h17M3.5 14h17M9.5 9v10.5"/>',
  tiles: '<rect x="3.5" y="4.5" width="7.5" height="6.5"/><path d="M13.5 6h7M13.5 9.5h4.5"/><rect x="3.5" y="13" width="7.5" height="6.5"/><path d="M13.5 14.5h7M13.5 18h4.5"/>',
  content: '<rect x="3.5" y="4.5" width="6" height="6"/><path d="M12 6h8.5M12 9h5.5"/><rect x="3.5" y="13.5" width="6" height="6"/><path d="M12 15h8.5M12 18h5.5"/>',
  sort: '<path d="M7 4.5v15m-3.5-3.5L7 19.5l3.5-3.5"/><path d="M13.5 6.5h7M13.5 11h5M13.5 15.5h3"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.2v5.8l-3.6 1.5v-7.3Z"/>',
  group: '<rect x="3.5" y="4" width="17" height="5"/><path d="M6.5 13h11M6.5 17h8"/>',
  sliders: '<path d="M4.5 7h5m4 0h6M4.5 17h9m4 0h2"/><rect x="9.5" y="5" width="4" height="4"/><rect x="13.5" y="15" width="4" height="4"/>',
  data: '<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5v11c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-11"/><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"/>',
  contrast: '<rect x="4" y="4" width="16" height="16"/><path d="M12 4h8v16h-8Z" fill="currentColor" stroke="none"/>',
  zap: '<path d="M13 3.5 5.5 13h6l-1 7.5L18.5 11h-6Z"/>',
  feather: '<path d="M19.5 4.5c-4.5.3-9 2.8-12 6.8L5 19l7.7-2.5c4-3 6.5-7.5 6.8-12Z"/><path d="M5 19 14.5 9.5"/>',
  // ——— Буфер обмена и правка ———
  cut: '<circle cx="6.5" cy="17" r="2.6"/><circle cx="17.5" cy="17" r="2.6"/><path d="M8.6 15.4 17 4.5M15.4 15.4 7 4.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11"/><path d="M15.5 8.5v-4h-11v11h4"/>',
  camera: '<path d="M3.5 7.5h4l1.5-2h6l1.5 2h4v11.5h-17V7.5Z"/><circle cx="12" cy="13" r="3.2"/>',
  paste: '<path d="M8.5 5.5H5v15h14v-15h-3.5"/><rect x="8.5" y="3.5" width="7" height="4"/><path d="M9 12.5h6M9 16h4"/>',
  clipboard: '<path d="M8.5 5.5H5v15h14v-15h-3.5"/><rect x="8.5" y="3.5" width="7" height="4"/>',
  rename: '<rect x="3.5" y="7.5" width="13" height="9"/><path d="M19.5 5v14M17.5 5h4M17.5 19h4M7 12h5"/>',
  edit: '<path d="M14.5 5.5 18.5 9.5 9 19H5v-4Z"/><path d="m12.5 7.5 4 4"/>',
  pencil: '<path d="M5 19h3.5L19 8.5 15.5 5 5 15.5Z"/><path d="m13.5 7 3.5 3.5"/>',
  share: '<path d="M12 15V4.5M8 8.5l4-4 4 4"/><path d="M8 11.5H5v8.5h14v-8.5h-3"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6.5V4h5v2.5"/><path d="m6.5 6.5.8 13.5h9.4l.8-13.5M10 10.5v6M14 10.5v6"/>',
  restoreItem: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4.2h4.2"/><path d="M12 8.5V12l2.5 1.5"/>',
  save: '<path d="M4.5 4h11.5l3.5 3.5V20h-15V4Z"/><path d="M8 4v4.5h7V4M8 20v-6h8v6"/>',
  properties: '<rect x="4" y="3.5" width="16" height="17"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  pin: '<path d="M14.5 3.5 20.5 9.5l-2.5.8-3.4 3.4.3 3.6-1.5 1.5-3.6-3.6L5 20M8.2 11.2l-1.5-1.5 1.5-1.5 3.6.3 3.4-3.4Z"/>',
  unpin: '<path d="M14.5 3.5 20.5 9.5l-2.5.8-3.4 3.4.3 3.6-1.5 1.5-8.2-8.2 1.5-1.5 3.6.3 3.4-3.4Z"/><path d="m4 4 16 16"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  checkbox: '<rect x="4" y="4" width="16" height="16"/><path d="m8 12.2 2.8 2.8L16 9.5"/>',
  ext: '<path d="M5.5 3.5h8l5 5v12h-13v-17Z"/><path d="M13.5 3.5v5h5"/><path d="M7.5 15.5h1.5m2 0h1.5m2 0h1.5"/>',
  undo: '<path d="M9 14.5 4.5 10 9 5.5"/><path d="M4.5 10H14a5.5 5.5 0 0 1 0 11h-3"/>',
  redo: '<path d="M15 14.5 19.5 10 15 5.5"/><path d="M19.5 10H10a5.5 5.5 0 0 0 0 11h3"/>',
  // ——— Места и объекты ———
  home: '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4Z"/>',
  folder: '<path d="M3.5 5.5h6.2l2 2.2h8.8V20h-17V5.5Z"/><path d="M3.5 10h17"/>',
  folderPlus: '<path d="M3.5 5.5h6.2l2 2.2h8.8V20h-17V5.5Z"/><path d="M12 11v6M9 14h6"/>',
  file: '<path d="M5.5 3.5h8l5 5V20.5h-13V3.5Z"/><path d="M13.5 3.5v5h5M8.5 13h7M8.5 16.5h5"/>',
  filePlus: '<path d="M5.5 3.5h8l5 5V20.5h-13V3.5Z"/><path d="M13.5 3.5v5h5M12 11.5v6M9 14.5h6"/>',
  note: '<rect x="4.5" y="3.5" width="15" height="17"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  photo: '<rect x="3.5" y="4.5" width="17" height="15"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 4.8-4.8 3.7 3.7 2.6-2.6 4.9 4.9"/>',
  desktop: '<rect x="3" y="4" width="18" height="12.5"/><path d="M9 20h6M12 16.5V20"/>',
  pc: '<rect x="3" y="4" width="18" height="12.5"/><path d="M9 20h6M12 16.5V20M7 13h10"/>',
  drive: '<rect x="3.5" y="7" width="17" height="10"/><path d="M3.8 13.5h16.4"/><rect x="15.8" y="14.6" width="1.6" height="1.6" fill="currentColor" stroke="none"/>',
  sysdrive: '<rect x="3.5" y="7" width="17" height="10"/><path d="M3.8 13.5h16.4"/><path d="M7 8.8h2v1.6H7zM9.6 8.8h2v1.6h-2zM7 10.9h2v1.4H7zM9.6 10.9h2v1.4h-2z" fill="currentColor" stroke="none"/>',
  netdrive: '<rect x="3.5" y="4" width="17" height="9"/><path d="M12 13v4M4 19.5h16"/><rect x="10.8" y="18.3" width="2.4" height="2.4"/>',
  usb: '<rect x="7" y="8" width="10" height="13"/><path d="M9 8V3.5h6V8M10.5 16.5h3"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6 3.7 3.7 0 0 1-.4 7.4Z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5Z"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8Z"/>',
  starFill: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8Z" fill="currentColor"/>',
  heart: '<path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2.3 1.5M9.5 3.5h5M12 3.5v3"/>',
  checklist: '<path d="m4 6.5 1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1"/><path d="M11.5 6.5h8.5M11.5 12.5h8.5M11.5 18.5h8.5"/>',
  leaf: '<path d="M19.5 4.5C9 4 4.5 9.5 5 17c7.5.5 13-4 14.5-12.5Z"/><path d="M5 19.5 13 11.5"/>',
  brush: '<path d="M18.8 3.6 21.5 6.3 13 14.8l-2.7-2.7Z"/><path d="M10 13.5c-3-.6-4.5 1.6-4.8 3.3-.2 1.3-1 2.4-2.7 2.7 4.4 1.5 9 0 7.5-6Z"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 1.9-1 1.5-2-.6-1.4.3-2.5 1.7-2.5h2.3a3 3 0 0 0 3-3A9 9 0 0 0 12 3.5Z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.3" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>',
  brain: '<path d="M9 4.5a2.8 2.8 0 0 0-2.8 2.8A3 3 0 0 0 4.5 12a3 3 0 0 0 1.7 4.7A2.8 2.8 0 0 0 9 19.5a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2Z"/><path d="M15 4.5a2.8 2.8 0 0 1 2.8 2.8A3 3 0 0 1 19.5 12a3 3 0 0 1-1.7 4.7A2.8 2.8 0 0 1 15 19.5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/>',
  // ——— Система ———
  settings: '<path d="M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9Z"/><circle cx="12" cy="12" r="3"/>',
  power: '<path d="M12 3.5v8"/><path d="M7.2 6.5a7.5 7.5 0 1 0 9.6 0"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  bellOff: '<path d="M6 16.5V11a6 6 0 0 1 9.4-4.9M18 11v5.5l1.5 2h-12"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0M4 4l16 16"/>',
  wifi: '<path d="M3 9a13.5 13.5 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9 16a4.5 4.5 0 0 1 6 0"/><rect x="11" y="18" width="2" height="2" fill="currentColor" stroke="none"/>',
  bluetooth: '<path d="m7 7.5 10 9-5 4.5v-18l5 4.5-10 9"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  battery: '<rect x="3" y="7" width="16" height="10"/><path d="M21 10.5v3"/><rect x="5.5" y="9.5" width="9" height="5" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
  sunrise: '<path d="M3 18.5h18M7 18.5a5 5 0 0 1 10 0"/><path d="M12 4v4M9.5 6.5 12 4l2.5 2.5"/>',
  info: '<rect x="4" y="4" width="16" height="16"/><path d="M12 11v5.5"/><rect x="11" y="7" width="2" height="2" fill="currentColor" stroke="none"/>',
  releaseInfo: '<rect x="4" y="4" width="16" height="16"/><path d="M12 11v5.5"/><rect x="11" y="7" width="2" height="2" fill="currentColor" stroke="none"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6Z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  storage: '<rect x="3.5" y="4.5" width="17" height="6"/><rect x="3.5" y="13.5" width="17" height="6"/><path d="M7 7.5h2M7 16.5h2"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>',
  brand: `<path d="${BRAND_MARK_PATH}" fill="currentColor" stroke="none"/>`,
  language: '<path d="M4 5.5h9M8.5 4v1.5M6 5.5c.8 3.2 3 5.8 6 7M11 5.5c-.8 3.6-3.4 6.4-7 8"/><path d="m12.5 20 3.5-8.5 3.5 8.5M13.7 17.2h4.6"/>',
  display: '<rect x="3" y="4" width="18" height="12.5"/><path d="M9 20h6M12 16.5V20"/><path d="M12 7.5v5.5M9.5 10.2 12 7.5l2.5 2.7"/>',
  code: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14"/>',
  bug: '<rect x="7" y="7.5" width="10" height="12"/><path d="M12 11v8.5M9 5.5l1.2 2M15 5.5l-1.2 2M3.5 13h3.5M17 13h3.5"/>',
  gamepad: '<rect x="3" y="6.5" width="18" height="11"/><path d="M8.5 10v4M6.5 12h4"/><rect x="14.5" y="10.2" width="1.6" height="1.6" fill="currentColor" stroke="none"/><rect x="17" y="12.2" width="1.6" height="1.6" fill="currentColor" stroke="none"/>',
  music: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  play: '<path d="M8 5.2v13.6L19.5 12 8 5.2Z" fill="currentColor"/>',
  pause: '<rect x="6.5" y="5" width="3.6" height="14" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" fill="currentColor"/>',
  next: '<path d="M5 6.2v11.6L14 12 5 6.2Z" fill="currentColor"/><path d="M18.5 5.5v13"/>',
  prev: '<path d="M19 6.2v11.6L10 12 19 6.2Z" fill="currentColor"/><path d="M5.5 5.5v13"/>',
  shuffle: '<path d="M3.5 7.5h3c4.5 0 6.5 9 11 9h3M3.5 16.5h3c1.6 0 2.8-1 3.9-2.4M14 9.9c1.1-1.4 2.3-2.4 3.9-2.4h2.6"/><path d="m18 5 2.5 2.5L18 10M18 14l2.5 2.5L18 19"/>',
  repeat: '<path d="M4.5 11V6.5h15m-3-3 3 3-3 3M19.5 13v4.5h-15m3 3-3-3 3-3"/>',
  windows: '<path d="M4 5.6 10.8 4.6v6.9H4ZM12.6 4.4 20 3.3v8.2h-7.4ZM4 12.9h6.8v6.9L4 18.8ZM12.6 12.9H20v8.2l-7.4-1.1Z"/>',
  orb: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4"/>',
  spark: '<path d="M12 3 14.5 9.5 21 12 14.5 14.5 12 21 9.5 14.5 3 12 9.5 9.5Z"/>',
  sparkles: '<path d="M10 4 12 9 17 11 12 13 10 18 8 13 3 11 8 9Z"/><path d="M18 14 19 16.5 21.5 17.5 19 18.5 18 21 17 18.5 14.5 17.5 17 16.5Z"/>',
  constellation: '<rect x="4" y="16" width="2.5" height="2.5"/><rect x="9" y="7" width="2.5" height="2.5"/><rect x="14.5" y="12" width="2.5" height="2.5"/><rect x="18" y="4" width="2.5" height="2.5"/><path d="m6 16 3.5-6.5M11.5 9l3 3M16.5 12l2-5.5"/>',
  layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8Z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
  wall: '<rect x="3.5" y="4.5" width="17" height="15"/><path d="m4 16.5 5-5.5 4 4 2.5-2.5 5 4.5"/>',
  tray: '<rect x="3" y="14" width="18" height="5.5"/><path d="M7 4.5h10M7 8h7"/>',
  dockbar: '<rect x="3" y="13.5" width="18" height="6.5"/><path d="M6.5 16.75h2M11 16.75h2M15.5 16.75h2"/>',
  waveform: '<path d="M3 12h2.2l2.3-5.5 3.5 11 3.5-13 3 9.5 1.6-2H21"/>',
  access: '<circle cx="12" cy="5" r="1.8"/><path d="M4.5 8.5 12 10l7.5-1.5M12 10v4l-3.5 6.5M12 14l3.5 6.5"/>',
  keys: '<rect x="2.5" y="6" width="19" height="12"/><path d="M7 14.5h10"/>',
  profile: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  explorer: '<path d="M3.5 5.5h6.2l2 2.2h8.8V20h-17V5.5Z"/><circle cx="12" cy="14" r="2.6"/><path d="m13.9 15.9 2.1 2.1"/>',
  files: '<path d="M3.5 5.5h6.2l2 2.2h8.8V20h-17V5.5Z"/>',
  browser: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5"/>',
  calc: '<rect x="5" y="3.5" width="14" height="17"/><path d="M8 7.5h8M8.5 12h2M13.5 12h2M8.5 16h2M13.5 16h2"/>',
  terminal: '<rect x="3" y="4" width="18" height="16"/><path d="m7 9 3 3-3 3M12.5 15h4.5"/>',
};

export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${paths[name] || paths.file}</svg>`;
}
export const hasIcon = name => Object.hasOwn(paths, name);

export const apps = {
  files: { title: 'Проводник', icon: 'explorer', color: 'blue' },
  browser: { title: 'Браузер', icon: 'globe', color: 'teal' },
  notes: { title: 'Блокнот', icon: 'note', color: 'yellow' },
  gallery: { title: 'Галерея', icon: 'photo', color: 'mauve' },
  music: { title: 'Музыка', icon: 'music', color: 'coral' },
  calendar: { title: 'Календарь', icon: 'calendar', color: 'cream' },
  calculator: { title: 'Калькулятор', icon: 'calc', color: 'tangerine' },
  terminal: { title: 'Терминал', icon: 'terminal', color: 'dark' },
  settings: { title: 'Настройки', icon: 'settings', color: 'silver' },
  trash: { title: 'Корзина', icon: 'trash', color: 'silver' },
  about: { title: 'О KarrentaOS', icon: 'brand', color: 'teal' },
  tasks: { title: 'Мои планы', icon: 'checklist', color: 'teal' },
  focus: { title: 'Фокус', icon: 'timer', color: 'cream' },
  paint: { title: 'Альбом', icon: 'palette', color: 'coral' },
  windows: { title: 'Мост Windows', icon: 'orb', color: 'harmony' },
  agent: { title: 'Агент', icon: 'spark', color: 'sage' },
  games: { title: 'Игры', icon: 'gamepad', color: 'violet' },
  ide: { title: 'Студия кода', icon: 'code', color: 'teal' },
};

const APP_GLYPHS = {
  files: '<path d="M3 5h7l2 2h9v12H3V5Z"/>',
  browser: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.4 2.2 3.6 5 3.6 8s-1.2 5.8-3.6 8c-2.4-2.2-3.6-5-3.6-8S9.6 6.2 12 4Z"/>',
  notes: '<rect x="5" y="3.5" width="14" height="17"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5"/>',
  gallery: '<rect x="3.5" y="4.5" width="17" height="15"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4.5 17 4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5"/>',
  music: '<path d="M9 17V5.5l10-2V15"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15"/><path d="M8 3v4M16 3v4M3.5 10h17M8.5 14h2M13.5 14h2"/>',
  calculator: '<rect x="5" y="3.5" width="14" height="17"/><path d="M8 7.5h8M8.5 12h2M13.5 12h2M8.5 16h2M13.5 16h2"/>',
  terminal: '<rect x="3" y="4" width="18" height="16"/><path d="m7 9 3 3-3 3M12.5 15h4.5"/>',
  settings: '<path d="M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9Z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l.8 13.5h9.4l.8-13.5M10 10.5v6M14 10.5v6"/>',
  about: `<path d="${BRAND_MARK_PATH}" fill="currentColor" stroke="none"/>`,
  tasks: '<path d="m4 6.5 1.8 1.8L9 5M4 12.5l1.8 1.8L9 11M4 18.5l1.8 1.8L9 17M12 6.5h8M12 12.5h8M12 18.5h8"/>',
  focus: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9.5 3.5h5"/>',
  paint: '<path d="M18.5 4 20 5.5 11.5 14l-1.5-1.5L18.5 4ZM10 13.5c-3 0-5 2-5.5 5 3.5.5 6.5-.5 7-3.5"/>',
  windows: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 4.5v3M12 16.5v3M4.5 12h3M16.5 12h3"/>',
  agent: '<path d="M12 3 14.5 9.5 21 12 14.5 14.5 12 21 9.5 14.5 3 12 9.5 9.5Z"/>',
  games: '<rect x="3" y="6.5" width="18" height="11"/><path d="M8.5 10v4M6.5 12h4"/><rect x="14.5" y="10.2" width="1.8" height="1.8" fill="currentColor" stroke="none"/><rect x="17" y="12.2" width="1.8" height="1.8" fill="currentColor" stroke="none"/>',
  ide: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14"/>',
};

export function appArt(id) {
  const glyph = APP_GLYPHS[id] || APP_GLYPHS.files;
  return `<svg class="mosaic-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${glyph}</svg>`;
}

export function appIcon(id, cls = '') {
  const key = Object.hasOwn(apps, id) ? id : 'files';
  const a = apps[key];
  return `<span class="app-icon as-app ${a.color} as-app-${key} ${cls}">${appArt(key)}</span>`;
}

// ——— Строгие редакционные значки файлов, папок и дисков (Проводник) ———
const EXT_KIND = { js: 'code', mjs: 'code', ts: 'code', css: 'code', html: 'code', json: 'data', csv: 'data', md: 'markdown', txt: 'text', log: 'text', py: 'code', rs: 'code' };
export function fileKind(file) {
  if (!file) return 'text';
  if (file.type === 'folder') return 'folder';
  if (file.type === 'image' || file.type === 'art') return 'image';
  const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  return EXT_KIND[ext] || 'text';
}

const FILE_ART = {
  folder: () => '<path d="M4 10h14l4 4h22v26H4V10Z" fill="#0A0A0A"/><path d="M4 16h40v4H4Z" fill="#EF4444"/>',
  folderOpen: () => '<path d="M4 10h14l4 4h22v26H4V10Z" fill="#0A0A0A"/><path d="M6 18h40l-4 22H2L6 18Z" fill="#262626"/><path d="M6 18h40v3H6Z" fill="#EF4444"/>',
  text: () => '<path d="M10 4h18l10 10v30H10V4Z" fill="#FAFAFA" stroke="#0A0A0A" stroke-width="2.5"/><path d="M28 4v10h10" fill="#E5E5E5" stroke="#0A0A0A" stroke-width="2"/><path d="M16 22h16M16 28h16M16 34h10" stroke="#0A0A0A" stroke-width="2.4"/>',
  markdown: () => '<path d="M10 4h18l10 10v30H10V4Z" fill="#FAFAFA" stroke="#0A0A0A" stroke-width="2.5"/><rect x="14" y="22" width="20" height="14" fill="#0A0A0A"/><path d="M18 32v-6l2.5 3 2.5-3v6M28 26v6" stroke="#FAFAFA" stroke-width="2" fill="none"/>',
  code: () => '<path d="M10 4h18l10 10v30H10V4Z" fill="#0A0A0A"/><path d="m19 22-4.5 5 4.5 5M29 22l4.5 5-4.5 5M25.5 20l-3 14" stroke="#EF4444" stroke-width="2.4" fill="none"/>',
  data: () => '<path d="M10 4h18l10 10v30H10V4Z" fill="#FAFAFA" stroke="#0A0A0A" stroke-width="2.5"/><rect x="15" y="21" width="18" height="15" fill="none" stroke="#16A34A" stroke-width="2.2"/><path d="M15 26h18M15 31h18M21 21v15" stroke="#16A34A" stroke-width="1.8"/>',
  image: () => '<path d="M10 4h18l10 10v30H10V4Z" fill="#171717" stroke="#0A0A0A" stroke-width="2.5"/><rect x="15" y="18" width="5" height="5" fill="#EF4444"/><path d="M12 40l9-10 6 6 4-4 7 8Z" fill="#FAFAFA"/>',
};

export function fileArt(file, cls = '') {
  const kind = typeof file === 'string' ? file : fileKind(file);
  const draw = FILE_ART[kind] || FILE_ART.text;
  return `<svg class="as-file-art kind-${kind} ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${draw()}</svg>`;
}

export function driveArt(kind = 'local', cls = '') {
  const accent = kind === 'system' ? '#EF4444' : kind === 'windows' ? '#0A0A0A' : '#525252';
  return `<svg class="as-drive-art ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="6" y="10" width="36" height="28" fill="#FAFAFA" stroke="#0A0A0A" stroke-width="2.5"/><path d="M6 28h36" stroke="#0A0A0A" stroke-width="2"/><rect x="34" y="31" width="4" height="4" fill="${accent}"/><rect x="10" y="14" width="14" height="3" fill="#0A0A0A"/></svg>`;
}

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
