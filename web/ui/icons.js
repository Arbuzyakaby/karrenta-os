// KarrentaOS 7.3 Мозаика — полностью перерисованная коллекция иконок (Swiss Architectural Grid 24×24).
// Чёткая 2px геометрия, оптический баланс, дуотон-акценты через currentColor, полная поддержка тёмной темы.
import { BRAND_MARK_PATH } from './brand.js';

const paths = {
  // ——— Альбом (инструменты рисования) ———
  marker: '<path d="m14.5 3.5 6 6L9.5 20.5H3.5v-6L14.5 3.5Z"/><path d="m12 6 6 6"/><path d="M3.5 14.5 9.5 20.5" opacity=".35"/><path d="M13 20.5h7.5"/>',
  spray: '<rect x="4" y="10.5" width="8" height="10" fill="currentColor" fill-opacity=".1"/><rect x="4" y="10.5" width="8" height="10"/><path d="M6 10.5V7.5h4v3M8 7.5V5h3"/><path d="M15.5 5h1.5M18.5 7.5H20M15.5 10h1.5M19 12h1.5M16 14.5h1.5"/>',
  eraser: '<path d="M8.5 20h12"/><path d="m3.5 14.5 9.8-9.8 6.2 6.2-7.8 7.8H7.3L3.5 14.5Z"/><path d="m9.5 8.5 6.2 6.2"/>',
  bucket: '<path d="M3.5 11.5 11 4l7.5 7.5-7.5 7.5L3.5 11.5Z"/><path d="M4.5 12.5h13" opacity=".45"/><path d="M8.5 6.5 6 4"/><path d="M20 14.5 21.8 18a2 2 0 1 1-3.6 0L20 14.5Z" fill="currentColor" fill-opacity=".2"/>',
  eyedropper: '<path d="m15.5 3.5 5 5-2.5 2.5-5-5 2.5-2.5Z" fill="currentColor" fill-opacity=".18"/><path d="m15.5 3.5 5 5-2.5 2.5-5-5 2.5-2.5Z"/><path d="m12 6 6 6"/><path d="m14 9-8.5 8.5L4 20l2.5-1.5L15 10"/>',
  line: '<path d="M6.5 17.5 17.5 6.5"/><rect x="3.5" y="16.5" width="4" height="4"/><rect x="16.5" y="3.5" width="4" height="4"/>',
  square: '<rect x="4" y="4.5" width="16" height="15" fill="currentColor" fill-opacity=".08"/><rect x="4" y="4.5" width="16" height="15"/>',
  circle: '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity=".08"/><circle cx="12" cy="12" r="8"/>',
  type: '<path d="M4.5 7.5V4.5h15v3M12 4.5v15M8.5 19.5h7"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="M9 6 12 3l3 3M9 18l3 3 3-3M6 9 3 12l3 3M18 9l3 3-3 3"/>',
  hand: '<path d="M7.5 13V6.5h2.7v5M10.2 11.5V4.5h2.8v7M13 11.5V6h2.7v5.5M15.7 12V8.5h2.8V15a6 6 0 0 1-6 6h-2.2L5 15.5l2.5-2.5"/>',
  eyeOff: '<path d="M3 3 21 21"/><path d="M10.4 5.8A9.5 9.5 0 0 1 12 5.5c5.2 0 8.8 4.8 9.5 6.5-.4 1-1.5 2.6-3.1 4M6 8C4.1 9.4 2.9 11 2.5 12c.7 1.7 4.3 6.5 9.5 6.5 1.7 0 3.3-.5 4.7-1.3"/>',
  zoomIn: '<circle cx="10.5" cy="10.5" r="6.5" fill="currentColor" fill-opacity=".08"/><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 5.2 5.2M7.8 10.5h5.4M10.5 7.8v5.4"/>',
  zoomOut: '<circle cx="10.5" cy="10.5" r="6.5" fill="currentColor" fill-opacity=".08"/><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 5.2 5.2M7.8 10.5h5.4"/>',
  flipH: '<path d="M12 3v18" stroke-dasharray="2 2.5"/><path d="M9 6.5 3.5 17.5H9v-11Z" fill="currentColor" fill-opacity=".16"/><path d="M9 6.5 3.5 17.5H9v-11ZM15 6.5l5.5 11H15v-11Z"/>',
  flipV: '<path d="M3 12h18" stroke-dasharray="2 2.5"/><path d="M6.5 9 17.5 3.5V9h-11Z" fill="currentColor" fill-opacity=".16"/><path d="M6.5 9 17.5 3.5V9h-11ZM6.5 15l11 5.5V15h-11Z"/>',
  rotateLeft: '<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8"/><path d="M4.5 4v4.8h4.8"/>',
  rotateRight: '<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4l2.3 2.2"/><path d="M19.5 4v4.8h-4.8"/>',
  swap: '<path d="M7.5 4 4 7.5 7.5 11"/><path d="M4 7.5h15.5V12"/><path d="m16.5 20 3.5-3.5-3.5-3.5"/><path d="M20 16.5H4.5V12"/>',
  merge: '<path d="M6.5 4v4.5l5.5 5.5v6M17.5 4v4.5L12 14"/><path d="m8.8 17.2 3.2 3.3 3.2-3.3"/>',

  // ——— Навигация и действия ———
  back: '<path d="M15 5 8 12l7 7"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  chevronDown: '<path d="m5 9 7 7 7-7"/>',
  chevronUp: '<path d="m5 15 7-7 7 7"/>',
  up: '<path d="M12 20V4.5M6 10.5l6-6 6 6"/>',
  arrowRight: '<path d="M4 12h15.5M13.5 6l6 6-6 6"/>',
  plus: '<path d="M12 4.5v15M4.5 12h15"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m5.5 5.5 13 13m0-13-13 13"/>',
  check: '<path d="m4.5 12.5 5 5L19.5 7"/>',
  more: '<rect x="3.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none"/><rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none"/><rect x="17.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none"/>',
  moreV: '<rect x="10.5" y="3.5" width="3" height="3" fill="currentColor" stroke="none"/><rect x="10.5" y="10.5" width="3" height="3" fill="currentColor" stroke="none"/><rect x="10.5" y="17.5" width="3" height="3" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5" fill="currentColor" fill-opacity=".07"/><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.4 15.4 5.1 5.1"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.4L19.5 9"/><path d="M19.5 4v5h-5"/>',
  external: '<path d="M13.5 4H20v6.5M20 4l-9 9"/><path d="M17.5 13.5V20H4V6.5h6.5"/>',
  link: '<path d="M10 14a4.2 4.2 0 0 0 6 0l3-3a4.2 4.2 0 0 0-6-6l-1.5 1.5"/><path d="M14 10a4.2 4.2 0 0 0-6 0l-3 3a4.2 4.2 0 0 0 6 6l1.5-1.5"/>',
  download: '<path d="M12 3.5v12M7.5 11l4.5 4.5 4.5-4.5"/><path d="M4 16.5v4h16v-4"/>',
  upload: '<path d="M12 16V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 16.5v4h16v-4"/>',
  update: '<path d="M12 3.5v11M8 10.5l4 4 4-4"/><path d="M4.5 16v4.5h15V16"/><rect x="16.5" y="3.5" width="3.5" height="3.5" fill="currentColor" stroke="none"/>',

  // ——— Окна и макеты ———
  maximize: '<rect x="4.5" y="4.5" width="15" height="15"/><path d="M4.5 8.5h15" opacity=".35"/>',
  restore: '<rect x="4" y="8" width="12" height="12"/><path d="M8 8V4h12v12h-4"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16"/><rect x="3" y="4" width="6.5" height="16" fill="currentColor" fill-opacity=".12" stroke="none"/><path d="M9.5 4v16M5.5 8h1.5M5.5 11.5h1.5M5.5 15h1.5"/>',
  layout: '<rect x="3" y="4" width="18" height="16"/><path d="M11.5 4v16M11.5 12H21"/>',
  pane: '<rect x="3" y="4" width="18" height="16"/><rect x="3" y="4" width="18" height="5" fill="currentColor" fill-opacity=".12" stroke="none"/><path d="M3 9h18"/>',
  tabs: '<path d="M3 20V5.5h6.5L11.5 8H21v12"/><path d="M3 20h18"/>',
  details: '<rect x="3" y="4" width="18" height="16"/><rect x="14.5" y="4" width="6.5" height="16" fill="currentColor" fill-opacity=".12" stroke="none"/><path d="M14.5 4v16M6 8.5h5.5M6 12h5.5M6 15.5h3.5"/>',
  preview: '<rect x="3" y="4" width="18" height="16"/><path d="M13 4v16"/><path d="m15.2 15.5 1.8-2.3 1.5 1.8 1-1.2"/>',

  // ——— Виды и сортировка ———
  grid: '<rect x="3.5" y="3.5" width="7" height="7" fill="currentColor" fill-opacity=".1"/><rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7" fill="currentColor" fill-opacity=".1"/><rect x="13.5" y="13.5" width="7" height="7"/>',
  gridLarge: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="m4 16.5 4.8-4.8 3.6 3.6 2.6-2.6 5 5"/>',
  gridSmall: '<rect x="4" y="4" width="3.5" height="3.5"/><rect x="10.25" y="4" width="3.5" height="3.5"/><rect x="16.5" y="4" width="3.5" height="3.5"/><rect x="4" y="10.25" width="3.5" height="3.5"/><rect x="10.25" y="10.25" width="3.5" height="3.5"/><rect x="16.5" y="10.25" width="3.5" height="3.5"/><rect x="4" y="16.5" width="3.5" height="3.5"/><rect x="10.25" y="16.5" width="3.5" height="3.5"/><rect x="16.5" y="16.5" width="3.5" height="3.5"/>',
  list: '<path d="M9 6h11.5M9 12h11.5M9 18h11.5"/><rect x="3.5" y="4.8" width="2.6" height="2.6" fill="currentColor" stroke="none"/><rect x="3.5" y="10.7" width="2.6" height="2.6" fill="currentColor" stroke="none"/><rect x="3.5" y="16.7" width="2.6" height="2.6" fill="currentColor" stroke="none"/>',
  table: '<rect x="3" y="4" width="18" height="16"/><rect x="3" y="4" width="18" height="4.8" fill="currentColor" fill-opacity=".12" stroke="none"/><path d="M3 8.8h18M3 14.2h18M9.5 8.8V20"/>',
  tiles: '<rect x="3" y="4" width="8" height="7" fill="currentColor" fill-opacity=".1"/><rect x="3" y="4" width="8" height="7"/><path d="M13.5 6H21M13.5 9.5H18"/><rect x="3" y="13" width="8" height="7"/><path d="M13.5 15H21M13.5 18.5H18"/>',
  content: '<rect x="3" y="4" width="6.5" height="6.5"/><path d="M12 5.8h9M12 9h6"/><rect x="3" y="13.5" width="6.5" height="6.5"/><path d="M12 15.2h9M12 18.5h6"/>',
  sort: '<path d="M6.5 4v16M3.5 16.5l3 3.5 3-3.5"/><path d="M13 6.5h7.5M13 11.5h5.5M13 16.5h3.5"/>',
  filter: '<path d="M3.5 5h17l-6.5 7.5v6.5l-4 1.5v-8L3.5 5Z" fill="currentColor" fill-opacity=".08"/><path d="M3.5 5h17l-6.5 7.5v6.5l-4 1.5v-8L3.5 5Z"/>',
  group: '<rect x="3" y="4" width="18" height="5" fill="currentColor" fill-opacity=".12"/><rect x="3" y="4" width="18" height="5"/><path d="M6 13h12M6 17.5h9"/>',
  sliders: '<path d="M3.5 7h5.5m4.5 0H20.5M3.5 17h9.5m4.5 0H20.5"/><rect x="9" y="4.8" width="4.5" height="4.4" fill="currentColor" fill-opacity=".15"/><rect x="9" y="4.8" width="4.5" height="4.4"/><rect x="13" y="14.8" width="4.5" height="4.4" fill="currentColor" fill-opacity=".15"/><rect x="13" y="14.8" width="4.5" height="4.4"/>',
  data: '<ellipse cx="12" cy="6" rx="7.5" ry="2.8" fill="currentColor" fill-opacity=".12"/><ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  contrast: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="M12 3.5h8.5v17H12Z" fill="currentColor" stroke="none"/>',
  zap: '<path d="M13.5 3 5 13h6.5l-1 8L19 11h-6.5L13.5 3Z" fill="currentColor" fill-opacity=".14"/><path d="M13.5 3 5 13h6.5l-1 8L19 11h-6.5L13.5 3Z"/>',
  feather: '<path d="M20 4c-5 .4-9.6 3-12.6 7.2L4.5 19.5l8.3-2.9C17 13.6 19.6 9 20 4Z"/><path d="M4.5 19.5 15 9"/>',

  // ——— Буфер обмена и правка ———
  cut: '<circle cx="6.5" cy="17.2" r="2.7"/><circle cx="17.5" cy="17.2" r="2.7"/><path d="M8.5 15.2 17.5 4M15.5 15.2 6.5 4"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" fill="currentColor" fill-opacity=".1"/><rect x="8.5" y="8.5" width="11.5" height="11.5"/><path d="M15.5 8.5V4H4v11.5h4.5"/>',
  camera: '<path d="M3 7.5h4.2L9 5h6l1.8 2.5H21V19.5H3V7.5Z"/><circle cx="12" cy="13.2" r="3.4" fill="currentColor" fill-opacity=".12"/><circle cx="12" cy="13.2" r="3.4"/>',
  paste: '<path d="M8.5 5.5H4.5V21h15V5.5h-4"/><rect x="8.5" y="3" width="7" height="4.5" fill="currentColor" fill-opacity=".12"/><rect x="8.5" y="3" width="7" height="4.5"/><path d="M8.5 12.5h7M8.5 16.5h4.5"/>',
  clipboard: '<path d="M8.5 5.5H4.5V21h15V5.5h-4"/><rect x="8.5" y="3" width="7" height="4.5" fill="currentColor" fill-opacity=".12"/><rect x="8.5" y="3" width="7" height="4.5"/>',
  rename: '<rect x="3" y="7.5" width="13.5" height="9"/><path d="M19.5 4.5v15M17.2 4.5h4.6M17.2 19.5h4.6M6.5 12h6"/>',
  edit: '<path d="m14.8 4.5 4.7 4.7L8.8 19.9H4.1v-4.7L14.8 4.5Z"/><path d="m12.3 7 4.7 4.7"/>',
  pencil: '<path d="M4.5 19.5h4L19.5 8.5l-4-4-11 11v4Z"/><path d="m13 7 4 4"/>',
  share: '<path d="M12 15V4M7.8 8.2 12 4l4.2 4.2"/><path d="M7.5 11.5H4.5V20h15v-8.5h-3"/>',
  trash: '<path d="M4 6.5h16M9 6.5V4h6v2.5"/><path d="m6 6.5 1 14h10l1-14M10 10.5v6.5M14 10.5v6.5"/>',
  restoreItem: '<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8"/><path d="M4.5 4v4.8h4.8M12 8.5V12l2.8 1.6"/>',
  save: '<path d="M4 3.5h12l4 4V20.5H4V3.5Z"/><rect x="7.5" y="3.5" width="7.5" height="5" fill="currentColor" fill-opacity=".12"/><path d="M7.5 3.5v5H15v-5M7.5 20.5v-6.5h9v6.5"/>',
  properties: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="M7.5 8.5h9M7.5 12h9M7.5 15.5h5.5"/>',
  pin: '<path d="M14.5 3.5 20.5 9.5l-2.6.9-3.4 3.4.4 3.7-1.6 1.6-3.7-3.7-5 5M8.2 11.2 6.6 9.6 8.2 8l3.7.4 3.4-3.4Z"/>',
  unpin: '<path d="M14.5 3.5 20.5 9.5l-2.6.9-3.4 3.4.4 3.7-1.6 1.6-8.4-8.4 1.6-1.6 3.7.4 3.4-3.4Z"/><path d="M3.5 3.5 20.5 20.5"/>',
  eye: '<path d="M2 12S5.8 5.5 12 5.5 22 12 22 12 18.2 18.5 12 18.5 2 12 2 12Z"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity=".18"/><circle cx="12" cy="12" r="3"/>',
  checkbox: '<rect x="3.5" y="3.5" width="17" height="17" fill="currentColor" fill-opacity=".08"/><rect x="3.5" y="3.5" width="17" height="17"/><path d="m7.5 12.2 3 3 6-6.2"/>',
  ext: '<path d="M5 3.5h8.5L19 9v11.5H5V3.5Z"/><path d="M13.5 3.5V9H19M7.5 15.5h2M11 15.5h2M14.5 15.5h2"/>',
  undo: '<path d="M9 14.5 4.5 10 9 5.5"/><path d="M4.5 10h9.5a5.5 5.5 0 0 1 0 11h-3.5"/>',
  redo: '<path d="M15 14.5 19.5 10 15 5.5"/><path d="M19.5 10H10a5.5 5.5 0 0 0 0 11h3.5"/>',

  // ——— Места и объекты ———
  home: '<path d="M3.5 10.5 12 3.5l8.5 7V20.5h-6v-6h-5v6h-6V10.5Z" fill="currentColor" fill-opacity=".08"/><path d="M3.5 10.5 12 3.5l8.5 7V20.5h-6v-6h-5v6h-6V10.5Z"/>',
  folder: '<path d="M3 5h6.5l2 2.5H21V20H3V5Z" fill="currentColor" fill-opacity=".1"/><path d="M3 5h6.5l2 2.5H21V20H3V5Z"/><path d="M3 10.5h18"/>',
  folderPlus: '<path d="M3 5h6.5l2 2.5H21V20H3V5Z"/><path d="M12 10.8v6.4M8.8 14h6.4"/>',
  file: '<path d="M5 3h8.5L19 8.5V21H5V3Z" fill="currentColor" fill-opacity=".07"/><path d="M5 3h8.5L19 8.5V21H5V3Z"/><path d="M13.5 3v5.5H19M8.5 13h7M8.5 16.8h5"/>',
  filePlus: '<path d="M5 3h8.5L19 8.5V21H5V3Z"/><path d="M13.5 3v5.5H19M12 11.5v6M9 14.5h6"/>',
  note: '<rect x="4" y="3" width="16" height="18" fill="currentColor" fill-opacity=".07"/><rect x="4" y="3" width="16" height="18"/><path d="M7.8 8h8.4M7.8 12h8.4M7.8 16h5.2"/>',
  photo: '<rect x="3" y="4" width="18" height="16"/><circle cx="8.8" cy="9.2" r="1.7" fill="currentColor" stroke="none"/><path d="m3.5 17.5 5-5.2 3.8 3.8 2.8-2.8 5.4 5.2"/>',
  desktop: '<rect x="2.5" y="3.5" width="19" height="13" fill="currentColor" fill-opacity=".07"/><rect x="2.5" y="3.5" width="19" height="13"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  pc: '<rect x="2.5" y="3.5" width="19" height="13"/><path d="M8.5 20.5h7M12 16.5v4M6.5 13h11"/>',
  drive: '<rect x="3" y="6.5" width="18" height="11" fill="currentColor" fill-opacity=".08"/><rect x="3" y="6.5" width="18" height="11"/><path d="M3 13.5h18"/><rect x="15.5" y="14.7" width="2.2" height="1.8" fill="currentColor" stroke="none"/>',
  sysdrive: '<rect x="3" y="6.5" width="18" height="11"/><path d="M3 13.5h18"/><rect x="6.5" y="8.5" width="2.2" height="2" fill="currentColor" stroke="none"/><rect x="9.5" y="8.5" width="2.2" height="2" fill="currentColor" stroke="none"/><rect x="15.5" y="14.7" width="2.2" height="1.8" fill="currentColor" stroke="none"/>',
  netdrive: '<rect x="3" y="3.5" width="18" height="9.5"/><path d="M12 13v4.5M3.5 20h17"/><rect x="10.5" y="18.5" width="3" height="3" fill="currentColor" stroke="none"/>',
  usb: '<rect x="6.5" y="8" width="11" height="13"/><path d="M8.8 8V3h6.4v5M10 16.5h4"/>',
  disc: '<circle cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="2.6" fill="currentColor" fill-opacity=".18"/><circle cx="12" cy="12" r="2.6"/>',
  cloud: '<path d="M6.8 18.8a4.6 4.6 0 0 1-.5-9.2 6.2 6.2 0 0 1 11.8 1.6 3.8 3.8 0 0 1-.3 7.6H6.8Z" fill="currentColor" fill-opacity=".08"/><path d="M6.8 18.8a4.6 4.6 0 0 1-.5-9.2 6.2 6.2 0 0 1 11.8 1.6 3.8 3.8 0 0 1-.3 7.6H6.8Z"/>',
  globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c2.5 2.4 3.8 5.4 3.8 8.8S14.5 18.4 12 20.8C9.5 18.4 8.2 15.4 8.2 12S9.5 5.6 12 3.2Z"/>',
  star: '<path d="m12 3.2 2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.9L12 3.2Z"/>',
  starFill: '<path d="m12 3.2 2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.9L12 3.2Z" fill="currentColor"/>',
  heart: '<path d="M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 6.8a4.4 4.4 0 0 1 8 2.8C20 15.4 12 20 12 20Z"/>',
  clock: '<circle cx="12" cy="12" r="8.8"/><path d="M12 7v5.2l3.4 2"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16"/><rect x="3" y="4.5" width="18" height="5.2" fill="currentColor" fill-opacity=".12" stroke="none"/><path d="M8 2.5v4M16 2.5v4M3 9.7h18M7.5 14h2.5M14 14h2.5"/>',
  timer: '<circle cx="12" cy="13.5" r="7.2"/><path d="M12 9.5v4l2.8 1.6M9 3h6M12 3v3.3"/>',
  checklist: '<path d="m3.5 6.5 1.8 1.8 3.2-3.3M3.5 12.5l1.8 1.8 3.2-3.3M3.5 18.5l1.8 1.8 3.2-3.3"/><path d="M11.5 6.5h9M11.5 12.5h9M11.5 18.5h9"/>',
  leaf: '<path d="M20 4C9 3.5 4.2 9.2 4.8 17.2c7.8.6 13.4-4.2 15.2-13.2Z" fill="currentColor" fill-opacity=".08"/><path d="M20 4C9 3.5 4.2 9.2 4.8 17.2c7.8.6 13.4-4.2 15.2-13.2Z"/><path d="M4.8 19.5 13.5 11"/>',
  brush: '<path d="m18.5 3.5 2.5 2.5L12.5 14.5 10 12l8.5-8.5Z"/><path d="M9.8 13.2c-3.1-.5-4.7 1.7-5 3.5-.2 1.3-1 2.4-2.5 2.8 4.6 1.5 9.2 0 7.5-6.3Z"/>',
  palette: '<path d="M12 3.2a8.8 8.8 0 0 0 0 17.6c1.5 0 2-1.1 1.6-2.1-.6-1.4.3-2.5 1.8-2.5h2.4a3 3 0 0 0 3-3A9.2 9.2 0 0 0 12 3.2Z"/><rect x="6.8" y="10.2" width="2.2" height="2.2" fill="currentColor" stroke="none"/><rect x="9.6" y="6.2" width="2.2" height="2.2" fill="currentColor" stroke="none"/><rect x="14.2" y="6.8" width="2.2" height="2.2" fill="currentColor" stroke="none"/>',
  brain: '<path d="M9 4a2.8 2.8 0 0 0-2.8 2.8A3.2 3.2 0 0 0 4 12a3.2 3.2 0 0 0 2.2 5.2A2.8 2.8 0 0 0 9 20a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="M15 4a2.8 2.8 0 0 1 2.8 2.8A3.2 3.2 0 0 1 20 12a3.2 3.2 0 0 1-2.2 5.2A2.8 2.8 0 0 1 15 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>',

  // ——— Система ———
  settings: '<path d="M10.2 3h3.6l.6 2.5 1.7.9 2.4-.9 1.8 3.1-1.8 1.7v2l1.8 1.7-1.8 3.1-2.4-.9-1.7.9-.6 2.5h-3.6l-.6-2.5-1.7-.9-2.4.9-1.8-3.1 1.8-1.7v-2L3.7 8.6l1.8-3.1 2.4.9 1.7-.9L10.2 3Z"/><circle cx="12" cy="12" r="3.2" fill="currentColor" fill-opacity=".12"/><circle cx="12" cy="12" r="3.2"/>',
  power: '<path d="M12 3v8.5"/><path d="M6.8 6.2a7.8 7.8 0 1 0 10.4 0"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" fill="currentColor" fill-opacity=".08"/><rect x="4.5" y="10.5" width="15" height="10"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7M12 14.5v2.5"/>',
  bell: '<path d="M5.5 16.5V11a6.5 6.5 0 0 1 13 0v5.5L20 18.5H4l1.5-2Z" fill="currentColor" fill-opacity=".08"/><path d="M5.5 16.5V11a6.5 6.5 0 0 1 13 0v5.5L20 18.5H4l1.5-2Z"/><path d="M9.8 20.5a2.4 2.4 0 0 0 4.4 0"/>',
  bellOff: '<path d="M5.5 16.5V11a6.5 6.5 0 0 1 10-5.4M18.5 11v5.5L20 18.5H7"/><path d="M9.8 20.5a2.4 2.4 0 0 0 4.4 0M3.5 3.5l17 17"/>',
  wifi: '<path d="M2.5 8.8a14 14 0 0 1 19 0M5.8 12.5a9.2 9.2 0 0 1 12.4 0M9 16a4.5 4.5 0 0 1 6 0"/><rect x="10.7" y="18" width="2.6" height="2.6" fill="currentColor" stroke="none"/>',
  bluetooth: '<path d="m6.5 7.5 11 9-5.5 4.5V3l5.5 4.5-11 9"/>',
  volume: '<path d="M3.5 9.2h3.8L12 5v14l-4.7-4.2H3.5V9.2Z" fill="currentColor" fill-opacity=".1"/><path d="M3.5 9.2h3.8L12 5v14l-4.7-4.2H3.5V9.2Z"/><path d="M15.8 8.8a4.2 4.2 0 0 1 0 6.4M18.6 6a8 8 0 0 1 0 12"/>',
  mute: '<path d="M3.5 9.2h3.8L12 5v14l-4.7-4.2H3.5V9.2Z"/><path d="m16 9.2 5.2 5.6m0-5.6L16 14.8"/>',
  battery: '<rect x="2.5" y="6.8" width="16.5" height="10.4"/><path d="M21.5 10v4"/><rect x="5" y="9.2" width="10" height="5.6" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4" fill="currentColor" fill-opacity=".14"/><circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z" fill="currentColor" fill-opacity=".12"/><path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z"/>',
  sunrise: '<path d="M2.5 18.5h19M6.8 18.5a5.2 5.2 0 0 1 10.4 0"/><path d="M12 3.5v4.5M9.2 6.2 12 3.5l2.8 2.7"/>',
  info: '<rect x="3.5" y="3.5" width="17" height="17"/><path d="M12 11v5.8"/><rect x="10.8" y="6.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
  releaseInfo: '<rect x="3.5" y="3.5" width="17" height="17" fill="currentColor" fill-opacity=".08"/><rect x="3.5" y="3.5" width="17" height="17"/><path d="M12 11v5.8"/><rect x="10.8" y="6.8" width="2.4" height="2.4" fill="currentColor" stroke="none"/>',
  shield: '<path d="M12 3 19.5 5.8v5.8c0 4.6-3.2 8.1-7.5 9.4-4.3-1.3-7.5-4.8-7.5-9.4V5.8L12 3Z" fill="currentColor" fill-opacity=".08"/><path d="M12 3 19.5 5.8v5.8c0 4.6-3.2 8.1-7.5 9.4-4.3-1.3-7.5-4.8-7.5-9.4V5.8L12 3Z"/><path d="m8.8 12 2.4 2.4L15.8 9.8"/>',
  storage: '<rect x="3" y="4" width="18" height="6.5"/><rect x="3" y="13.5" width="18" height="6.5"/><rect x="6.5" y="6.4" width="2.5" height="1.8" fill="currentColor" stroke="none"/><rect x="6.5" y="15.9" width="2.5" height="1.8" fill="currentColor" stroke="none"/>',
  apps: '<rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="3.5" width="7" height="7"/><rect x="3.5" y="13.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7" fill="currentColor" fill-opacity=".2"/><rect x="13.5" y="13.5" width="7" height="7"/>',
  brand: `<path d="${BRAND_MARK_PATH}" fill="currentColor" stroke="none"/>`,
  language: '<path d="M3.5 5.5h10M8.5 3.5v2M5.8 5.5c.8 3.4 3 6 6.2 7.2M11.2 5.5c-.9 3.8-3.5 6.6-7.4 8.2"/><path d="m12.5 20.5 3.8-9 3.8 9M13.8 17.5h5"/>',
  display: '<rect x="2.5" y="3.5" width="19" height="13"/><path d="M8.5 20.5h7M12 16.5v4M12 7v6M9.5 9.8 12 7l2.5 2.8"/>',
  code: '<path d="m8.2 7.2-4.7 4.8 4.7 4.8M15.8 7.2l4.7 4.8-4.7 4.8M13.6 4.5l-3.2 15"/>',
  bug: '<rect x="7" y="7.5" width="10" height="12.5" fill="currentColor" fill-opacity=".08"/><rect x="7" y="7.5" width="10" height="12.5"/><path d="M12 11v9M8.5 5l1.5 2.5M15.5 5 14 7.5M3 13h4M17 13h4"/>',
  gamepad: '<rect x="2.5" y="6" width="19" height="12" fill="currentColor" fill-opacity=".08"/><rect x="2.5" y="6" width="19" height="12"/><path d="M8 9.8v4.4M5.8 12h4.4"/><rect x="14.5" y="9.8" width="2" height="2" fill="currentColor" stroke="none"/><rect x="17.2" y="12.2" width="2" height="2" fill="currentColor" stroke="none"/>',
  music: '<path d="M9 17.5V5.5l11-2.2v12"/><circle cx="6.2" cy="17.5" r="2.7" fill="currentColor" fill-opacity=".15"/><circle cx="6.2" cy="17.5" r="2.7"/><circle cx="17.2" cy="15.3" r="2.7" fill="currentColor" fill-opacity=".15"/><circle cx="17.2" cy="15.3" r="2.7"/>',
  play: '<path d="M7.5 4.8v14.4L19.8 12 7.5 4.8Z" fill="currentColor"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" fill="currentColor"/>',
  next: '<path d="M4.5 5.8v12.4L14.2 12 4.5 5.8Z" fill="currentColor"/><path d="M19 5v14"/>',
  prev: '<path d="M19.5 5.8v12.4L9.8 12l9.7-6.2Z" fill="currentColor"/><path d="M5 5v14"/>',
  shuffle: '<path d="M3 7.5h3.2c4.5 0 6.5 9 11 9H21M3 16.5h3.2c1.6 0 2.8-1 4-2.5M14 9.8c1.1-1.4 2.3-2.3 3.8-2.3H21"/><path d="m18 4.8 3 2.7-3 2.7M18 13.8l3 2.7-3 2.7"/>',
  repeat: '<path d="M4 11V6.5h16m-3.2-3.2L20 6.5l-3.2 3.2M20 13v4.5H4m3.2 3.2L4 17.5l3.2-3.2"/>',
  // Microsoft Windows 4-pane geometric mark (inspired by glincker/thesvg)
  windows: '<rect x="3" y="3" width="8" height="8" fill="currentColor" stroke="none"/><rect x="13" y="3" width="8" height="8" fill="currentColor" stroke="none"/><rect x="3" y="13" width="8" height="8" fill="currentColor" stroke="none"/><rect x="13" y="13" width="8" height="8" fill="currentColor" stroke="none"/>',
  orb: '<circle cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/><path d="M12 3.2v4.3M12 16.5v4.3M3.2 12h4.3M16.5 12h4.3"/>',
  spark: '<path d="M12 2.5 14.8 9.2 21.5 12l-6.7 2.8L12 21.5l-2.8-6.7L2.5 12l6.7-2.8L12 2.5Z" fill="currentColor" fill-opacity=".14"/><path d="M12 2.5 14.8 9.2 21.5 12l-6.7 2.8L12 21.5l-2.8-6.7L2.5 12l6.7-2.8L12 2.5Z"/>',
  sparkles: '<path d="M9.8 3.5 12 8.8 17.3 11 12 13.2 9.8 18.5 7.6 13.2 2.3 11 7.6 8.8 9.8 3.5Z"/><path d="M18.2 13.8 19.3 16.4 21.9 17.5 19.3 18.6 18.2 21.2 17.1 18.6 14.5 17.5 17.1 16.4 18.2 13.8Z"/>',
  constellation: '<rect x="3.5" y="16" width="2.8" height="2.8" fill="currentColor" stroke="none"/><rect x="8.8" y="6.8" width="2.8" height="2.8" fill="currentColor" stroke="none"/><rect x="14.2" y="12" width="2.8" height="2.8" fill="currentColor" stroke="none"/><rect x="17.8" y="3.8" width="2.8" height="2.8" fill="currentColor" stroke="none"/><path d="M5.5 16.5 9.8 8.8M11.2 9.2l3.4 3.4M16.4 12.2l2.2-6"/>',
  layers: '<path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" fill="currentColor" fill-opacity=".12"/><path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z"/><path d="m3 12.4 9 4.8 9-4.8M3 16.8l9 4.8 9-4.8"/>',
  wall: '<rect x="3" y="4" width="18" height="16"/><path d="m3.5 16.8 5.2-5.6 4 4 2.8-2.8 5 4.8"/><rect x="14.5" y="7" width="3" height="3" fill="currentColor" stroke="none"/>',
  tray: '<rect x="2.5" y="14" width="19" height="6" fill="currentColor" fill-opacity=".1"/><rect x="2.5" y="14" width="19" height="6"/><path d="M6.5 4.5h11M6.5 8.5h7.5"/>',
  dockbar: '<rect x="2.5" y="13.5" width="19" height="6.8"/><rect x="5.8" y="15.8" width="2.4" height="2.2" fill="currentColor" stroke="none"/><rect x="10.8" y="15.8" width="2.4" height="2.2" fill="currentColor" stroke="none"/><rect x="15.8" y="15.8" width="2.4" height="2.2" fill="currentColor" stroke="none"/>',
  waveform: '<path d="M2.5 12h2.4l2.3-5.8 3.6 11.6 3.6-13.6 3.1 10 1.6-2.2h2.4"/>',
  access: '<circle cx="12" cy="4.8" r="2" fill="currentColor" stroke="none"/><path d="M4 8.5 12 10.2l8-1.7M12 10.2v4.2l-3.8 6.6M12 14.4l3.8 6.6"/>',
  keys: '<rect x="2.5" y="5.5" width="19" height="13"/><path d="M6.5 15h11M6.5 9.5h2M11 9.5h2M15.5 9.5h2"/>',
  profile: '<circle cx="12" cy="8.2" r="3.8" fill="currentColor" fill-opacity=".12"/><circle cx="12" cy="8.2" r="3.8"/><path d="M4.2 20.5a7.8 7.8 0 0 1 15.6 0"/>',
  explorer: '<path d="M3 5h6.5l2 2.5H21V20H3V5Z"/><circle cx="12" cy="14" r="2.8"/><path d="m14 16 2.3 2.3"/>',
  files: '<path d="M3 5h6.5l2 2.5H21V20H3V5Z"/><path d="M3 10.2h18"/>',
  browser: '<circle cx="12" cy="12" r="8.8"/><path d="M3.2 12h17.6M12 3.2c2.5 2.4 3.8 5.4 3.8 8.8S14.5 18.4 12 20.8"/>',
  calc: '<rect x="4.5" y="3" width="15" height="18"/><rect x="7.5" y="6" width="9" height="3.2" fill="currentColor" fill-opacity=".15" stroke="none"/><path d="M7.5 7.6h9M8 12.5h2.4M13.6 12.5H16M8 16.8h2.4M13.6 16.8H16"/>',
  terminal: '<rect x="2.5" y="3.5" width="19" height="17" fill="currentColor" fill-opacity=".1"/><rect x="2.5" y="3.5" width="19" height="17"/><path d="M2.5 8h19"/><path d="m6.5 11.5 3.5 2.75-3.5 2.75M12 17h5.5"/>',
};

export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${paths[name] || paths.file}</svg>`;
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

// Полностью перерисованные значки 18 приложений Мозаики 7.3 — архитектурные силуэты с дуотон-акцентом.
const APP_GLYPHS = {
  files: '<path d="M2.5 5h7l2.2 2.5H21.5V19.5H2.5V5Z" fill="currentColor" fill-opacity=".18"/><path d="M2.5 5h7l2.2 2.5H21.5V19.5H2.5V5Z"/><path d="M2.5 10.5h19M7 15h4.5"/>',
  browser: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".12"/><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.3 3.9 5.1 3.9 8.5s-1.3 6.2-3.9 8.5c-2.6-2.3-3.9-5.1-3.9-8.5S9.4 5.8 12 3.5Z"/>',
  notes: '<rect x="4.5" y="3" width="15" height="18" fill="currentColor" fill-opacity=".15"/><rect x="4.5" y="3" width="15" height="18"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  gallery: '<rect x="3" y="4" width="18" height="16" fill="currentColor" fill-opacity=".12"/><rect x="3" y="4" width="18" height="16"/><rect x="7.2" y="7.5" width="3" height="3" fill="currentColor" stroke="none"/><path d="m3.5 17.5 5-5 3.6 3.6 2.8-2.8 5.6 5.2"/>',
  music: '<path d="M9 17.5V5.2l11-2.2v12.2"/><circle cx="6.2" cy="17.5" r="2.8" fill="currentColor"/><circle cx="17.2" cy="15.2" r="2.8" fill="currentColor"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" fill="currentColor" fill-opacity=".12"/><rect x="3" y="4.5" width="18" height="16"/><path d="M8 2.5v4M16 2.5v4M3 9.8h18"/><rect x="7" y="13" width="3" height="3" fill="currentColor" stroke="none"/><rect x="14" y="13" width="3" height="3" fill="currentColor" stroke="none"/>',
  calculator: '<rect x="4.5" y="3" width="15" height="18" fill="currentColor" fill-opacity=".12"/><rect x="4.5" y="3" width="15" height="18"/><rect x="7.5" y="6" width="9" height="3.2" fill="currentColor" stroke="none"/><rect x="7.5" y="11.5" width="3" height="2.6" fill="currentColor" stroke="none"/><rect x="13.5" y="11.5" width="3" height="2.6" fill="currentColor" stroke="none"/><rect x="7.5" y="15.8" width="3" height="2.6" fill="currentColor" stroke="none"/><rect x="13.5" y="15.8" width="3" height="2.6" fill="currentColor" stroke="none"/>',
  terminal: '<rect x="2.5" y="3.5" width="19" height="17" fill="currentColor" fill-opacity=".16"/><rect x="2.5" y="3.5" width="19" height="17"/><path d="M2.5 8h19"/><rect x="5" y="5.2" width="1.6" height="1.4" fill="currentColor" stroke="none"/><rect x="8" y="5.2" width="1.6" height="1.4" fill="currentColor" stroke="none"/><path d="m6.5 11.5 3.6 2.8-3.6 2.8"/><rect x="12.2" y="15.8" width="5.3" height="2" fill="currentColor" stroke="none"/>',
  settings: '<path d="M10.2 3h3.6l.6 2.5 1.7.9 2.4-.9 1.8 3.1-1.8 1.7v2l1.8 1.7-1.8 3.1-2.4-.9-1.7.9-.6 2.5h-3.6l-.6-2.5-1.7-.9-2.4.9-1.8-3.1 1.8-1.7v-2L3.7 8.6l1.8-3.1 2.4.9 1.7-.9L10.2 3Z" fill="currentColor" fill-opacity=".14"/><path d="M10.2 3h3.6l.6 2.5 1.7.9 2.4-.9 1.8 3.1-1.8 1.7v2l1.8 1.7-1.8 3.1-2.4-.9-1.7.9-.6 2.5h-3.6l-.6-2.5-1.7-.9-2.4.9-1.8-3.1 1.8-1.7v-2L3.7 8.6l1.8-3.1 2.4.9 1.7-.9L10.2 3Z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M4 6.5h16M9 6.5V3.8h6v2.7"/><path d="m6 6.5 1 14h10l1-14" fill="currentColor" fill-opacity=".14"/><path d="m6 6.5 1 14h10l1-14M10 10.5v6.5M14 10.5v6.5"/>',
  about: `<path d="${BRAND_MARK_PATH}" fill="currentColor" stroke="none"/>`,
  tasks: '<path d="m3.5 6.5 2 2 3.5-3.5M3.5 12.5l2 2 3.5-3.5M3.5 18.5l2 2 3.5-3.5"/><path d="M12 6.5h8.5M12 12.5h8.5M12 18.5h8.5"/>',
  focus: '<circle cx="12" cy="13.2" r="7.5" fill="currentColor" fill-opacity=".14"/><circle cx="12" cy="13.2" r="7.5"/><path d="M12 9.2v4l3 1.8M9 3h6M12 3v2.7"/>',
  paint: '<path d="m18.5 3.5 2.5 2.5-9 9-2.5-2.5 9-9Z" fill="currentColor" fill-opacity=".2"/><path d="m18.5 3.5 2.5 2.5-9 9-2.5-2.5 9-9Z"/><path d="M9.5 13.5c-3.2 0-5.2 2-5.8 5.5 3.8.6 6.8-.5 7.4-3.8"/>',
  windows: '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity=".14"/><circle cx="12" cy="12" r="8"/><rect x="10.2" y="10.2" width="3.6" height="3.6" fill="currentColor" stroke="none"/><path d="M12 4v3.5M12 16.5V20M4 12h3.5M16.5 12H20"/>',
  agent: '<path d="M12 2.5 14.8 9.2 21.5 12l-6.7 2.8L12 21.5l-2.8-6.7L2.5 12l6.7-2.8L12 2.5Z" fill="currentColor" fill-opacity=".22"/><path d="M12 2.5 14.8 9.2 21.5 12l-6.7 2.8L12 21.5l-2.8-6.7L2.5 12l6.7-2.8L12 2.5Z"/>',
  games: '<rect x="2.5" y="6" width="19" height="12" fill="currentColor" fill-opacity=".14"/><rect x="2.5" y="6" width="19" height="12"/><path d="M8 9.8v4.4M5.8 12h4.4"/><rect x="14.5" y="9.8" width="2.2" height="2.2" fill="currentColor" stroke="none"/><rect x="17.2" y="12.2" width="2.2" height="2.2" fill="currentColor" stroke="none"/>',
  ide: '<path d="m8.2 7.2-4.7 4.8 4.7 4.8M15.8 7.2l4.7 4.8-4.7 4.8M13.6 4.5l-3.2 15"/>',
};

export function appArt(id) {
  const glyph = APP_GLYPHS[id] || APP_GLYPHS.files;
  return `<svg class="mosaic-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${glyph}</svg>`;
}

export function appIcon(id, cls = '') {
  const key = Object.hasOwn(apps, id) ? id : 'files';
  const a = apps[key];
  return `<span class="app-icon as-app ${a.color} as-app-${key} ${cls}">${appArt(key)}</span>`;
}

// ——— Полностью перерисованные архитектурные значки файлов, папок и дисков 7.3 (адаптивные к тёмной теме) ———
const EXT_KIND = {
  js: 'code', mjs: 'code', cjs: 'code', ts: 'code', tsx: 'code', jsx: 'code',
  css: 'code', html: 'code', htm: 'code', py: 'code', rs: 'code', go: 'code',
  c: 'code', cpp: 'code', h: 'code', sh: 'code', ps1: 'code', bat: 'code', cmd: 'code',
  json: 'data', csv: 'data', toml: 'data', yaml: 'data', yml: 'data', xml: 'data', sql: 'data',
  md: 'markdown', txt: 'text', log: 'text', ini: 'text', cfg: 'text',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', svg: 'image', gif: 'image', bmp: 'image', ico: 'image',
  mp3: 'audio', wav: 'audio', flac: 'audio', ogg: 'audio', m4a: 'audio',
  zip: 'archive', tar: 'archive', gz: 'archive', '7z': 'archive', rar: 'archive',
};

export function fileKind(file) {
  if (!file) return 'text';
  if (file.type === 'folder' || file.isDir || file.kind === 'folder') return 'folder';
  if (file.type === 'image' || file.type === 'art') return 'image';
  const ext = (String(file.name || '').match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  return EXT_KIND[ext] || 'text';
}

const FILE_ART = {
  folder: () =>
    '<path d="M4 9h14l4 4.5h22V41H4V9Z" fill="var(--mos-ink, #0A0A0A)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<rect x="4" y="17" width="40" height="4" fill="var(--mos-red, #EF4444)"/>' +
    '<rect x="8" y="26" width="12" height="2.5" fill="var(--mos-bg, #FAFAFA)" opacity=".55"/>',
  folderOpen: () =>
    '<path d="M4 9h14l4 4.5h22V41H4V9Z" fill="var(--mos-ink, #0A0A0A)"/>' +
    '<path d="M6 19h40l-4 22H2L6 19Z" fill="var(--mos-ink-2, #262626)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<rect x="6" y="19" width="40" height="3.5" fill="var(--mos-red, #EF4444)"/>',
  text: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<path d="M28 4v11h11" fill="var(--mos-raised, #E5E5E5)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<path d="M15 22h18M15 28h18M15 34h11" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>',
  markdown: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<path d="M28 4v11h11" fill="var(--mos-raised, #E5E5E5)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<rect x="14" y="21" width="20" height="15" fill="var(--mos-ink, #0A0A0A)"/>' +
    '<path d="M17.5 32v-7l3 3.5 3-3.5v7M29 25v7" stroke="var(--mos-bg, #FAFAFA)" stroke-width="2.2" fill="none"/>',
  code: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-ink, #0A0A0A)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<path d="M28 4v11h11" fill="var(--mos-red, #EF4444)"/>' +
    '<path d="m19 23-4.8 5 4.8 5M29 23l4.8 5-4.8 5M25.5 21l-3 14" stroke="var(--mos-bg, #FAFAFA)" stroke-width="2.4" fill="none"/>',
  data: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<path d="M28 4v11h11" fill="var(--mos-raised, #E5E5E5)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>' +
    '<rect x="14.5" y="21" width="19" height="16" fill="none" stroke="var(--mos-green, #16A34A)" stroke-width="2.2"/>' +
    '<path d="M14.5 26.5h19M14.5 32h19M21.5 21v16" stroke="var(--mos-green, #16A34A)" stroke-width="1.9"/>',
  image: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-surface, #171717)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<rect x="14.5" y="17" width="5.5" height="5.5" fill="var(--mos-red, #EF4444)"/>' +
    '<path d="M11 41l9.5-10.5 6 6 4.5-4.5 6.5 9Z" fill="var(--mos-ink, #0A0A0A)"/>',
  audio: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<path d="M20 33V20l11-2.5v13" stroke="var(--mos-red, #EF4444)" stroke-width="2.5" fill="none"/>' +
    '<circle cx="17.5" cy="33" r="3" fill="var(--mos-ink, #0A0A0A)"/>' +
    '<circle cx="28.5" cy="30.5" r="3" fill="var(--mos-ink, #0A0A0A)"/>',
  archive: () =>
    '<path d="M9 4h19l11 11v29H9V4Z" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.4"/>' +
    '<rect x="21" y="10" width="6" height="4" fill="var(--mos-ink, #0A0A0A)"/>' +
    '<rect x="21" y="17" width="6" height="4" fill="var(--mos-red, #EF4444)"/>' +
    '<rect x="21" y="24" width="6" height="4" fill="var(--mos-ink, #0A0A0A)"/>' +
    '<rect x="19" y="31" width="10" height="7" fill="none" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.2"/>',
};

export function fileArt(file, cls = '') {
  const kind = typeof file === 'string' ? file : fileKind(file);
  const draw = FILE_ART[kind] || FILE_ART.text;
  return `<svg class="as-file-art kind-${kind} ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${draw()}</svg>`;
}

export function driveArt(kind = 'local', cls = '') {
  const accent = kind === 'system' ? 'var(--mos-red, #EF4444)' : kind === 'windows' ? 'var(--mos-blue, #2563EB)' : 'var(--mos-ink-2, #525252)';
  return `<svg class="as-drive-art ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">` +
    `<rect x="5" y="10" width="38" height="28" fill="var(--mos-bg, #FAFAFA)" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2.5"/>` +
    `<path d="M5 27.5h38" stroke="var(--mos-ink, #0A0A0A)" stroke-width="2"/>` +
    `<rect x="33" y="31" width="5" height="4" fill="${accent}"/>` +
    `<rect x="10" y="15" width="15" height="3.5" fill="var(--mos-ink, #0A0A0A)"/>` +
    `<rect x="10" y="21" width="9" height="2.5" fill="var(--mos-ink-3, #737373)"/>` +
    `</svg>`;
}

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
