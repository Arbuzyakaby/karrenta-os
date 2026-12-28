// KarrentaOS 5.0 AstraSky — иконки, нарисованные с нуля.
// Три семейства: линейные значки интерфейса (сетка 24, линия 1.6, круглые концы), цветные значки приложений
// (суперэллипс 64×64 с небесным градиентом, бликом и собственным рисунком) и значки файлов и дисков для Проводника.

const paths = {
  // ——— Альбом 2.0: инструменты рисования ———
  marker: '<path d="m15 4.5 4.5 4.5L11 17.5H6.5V13L15 4.5Z"/><path d="m12.5 7 4.5 4.5"/><path d="M4.5 20.5h8"/>',
  spray: '<rect x="4.5" y="10" width="7.5" height="10" rx="1.6"/><path d="M6.2 10V7.6h4.1V10M8.2 7.6V5.4h2.6"/><circle cx="16" cy="5.5" r=".7" fill="currentColor" stroke="none"/><circle cx="19" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.8" r=".7" fill="currentColor" stroke="none"/><circle cx="19.4" cy="12" r=".7" fill="currentColor" stroke="none"/><circle cx="16.4" cy="13.6" r=".7" fill="currentColor" stroke="none"/>',
  eraser: '<path d="M9 19.5h10.5"/><path d="m4.8 14.4 9.4-9.4a1.7 1.7 0 0 1 2.4 0l2.4 2.4a1.7 1.7 0 0 1 0 2.4L11.6 17.2l-2.3 2.3H7.9l-3.1-3.1a1.4 1.4 0 0 1 0-2Z"/><path d="m8.6 10.6 4.8 4.8"/>',
  bucket: '<path d="M4.9 11.6 11.4 5.1l7 7-5.7 5.7a2 2 0 0 1-2.8 0l-5-5a1.6 1.6 0 0 1 0-2.2Z"/><path d="M5.2 12.2h13"/><path d="M9.2 7.3 6.7 4.8"/><path d="M20.2 15.4s1.5 1.9 1.5 2.9a1.5 1.5 0 0 1-3 0c0-1 1.5-2.9 1.5-2.9Z"/>',
  eyedropper: '<path d="M16.6 4.4a2.1 2.1 0 0 1 3 3l-2.3 2.3-3-3 2.3-2.3Z"/><path d="m13 6.6 4.4 4.4"/><path d="m14.6 8.3-8.7 8.7-.9 3.5 3.5-.9 8.7-8.7"/>',
  line: '<path d="M6 18 18 6"/><circle cx="5" cy="19" r="1.5"/><circle cx="19" cy="5" r="1.5"/>',
  square: '<rect x="4.5" y="5.5" width="15" height="13" rx="2.2"/>',
  circle: '<ellipse cx="12" cy="12" rx="7.8" ry="6.9"/>',
  type: '<path d="M5.5 7.2V5.5h13v1.7"/><path d="M12 5.5v13"/><path d="M9.3 18.5h5.4"/>',
  move: '<path d="M12 3.5v17M3.5 12h17"/><path d="m9.5 6 2.5-2.5L14.5 6M9.5 18l2.5 2.5 2.5-2.5M6 9.5 3.5 12 6 14.5M18 9.5l2.5 2.5-2.5 2.5"/>',
  hand: '<path d="M8 12.6V6.8a1.4 1.4 0 0 1 2.8 0v4.7"/><path d="M10.8 11V5.4a1.4 1.4 0 0 1 2.8 0V11"/><path d="M13.6 11V6.4a1.4 1.4 0 0 1 2.8 0v5.1"/><path d="M16.4 11.6V9a1.4 1.4 0 0 1 2.8 0v4.7a6.3 6.3 0 0 1-6.3 6.3h-1a6 6 0 0 1-4.6-2.2l-2.5-3.2a1.5 1.5 0 0 1 2.3-1.9L8 13.8"/>',
  eyeOff: '<path d="m4 4 16 16"/><path d="M10.6 6.1A8.8 8.8 0 0 1 12 6c5 0 8.5 4.6 9 6-.3.8-1.2 2.2-2.6 3.6M6.4 7.6C4.6 8.9 3.4 10.7 3 12c.6 1.6 4 6 9 6a8.6 8.6 0 0 0 4.3-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  zoomIn: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5M8.25 10.75h5M10.75 8.25v5"/>',
  zoomOut: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5M8.25 10.75h5"/>',
  flipH: '<path d="M12 3.5v17" stroke-dasharray="2 2.6"/><path d="M9 7.5 4 17h5V7.5ZM15 7.5l5 9.5h-5V7.5Z"/>',
  flipV: '<path d="M3.5 12h17" stroke-dasharray="2 2.6"/><path d="M7.5 9 17 4v5H7.5ZM7.5 15l9.5 5v-5H7.5Z"/>',
  rotateLeft: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4.2h4.2"/>',
  rotateRight: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  swap: '<path d="M7 4.5 4.5 7 7 9.5"/><path d="M4.5 7h10a4.5 4.5 0 0 1 4.5 4.5v1"/><path d="m17 19.5 2.5-2.5-2.5-2.5"/><path d="M19.5 17h-10A4.5 4.5 0 0 1 5 12.5v-1"/>',
  merge: '<path d="M7 4.5v3.8a5 5 0 0 0 5 5v6.2M17 4.5v3.8a5 5 0 0 1-5 5"/><path d="m9 17 3 3 3-3"/>',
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
  more: '<circle cx="5.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  moreV: '<circle cx="12" cy="5.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.5 4.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/>',
  external: '<path d="M13.5 4.5h6v6M19.5 4.5l-8 8"/><path d="M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4"/>',
  link: '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5"/><path d="M4.5 16.5v1a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-1"/>',
  upload: '<path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9"/><path d="M4.5 16.5v1a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5v-1"/>',
  update: '<path d="M12 4v10m-4-4 4 4 4-4"/><path d="M5 15.5V17a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-1.5"/><circle cx="18.5" cy="5.5" r="2" fill="currentColor" stroke="none"/>',
  // ——— Окна ———
  maximize: '<rect x="5.5" y="5.5" width="13" height="13" rx="2.5"/>',
  restore: '<rect x="4.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M8.5 5.5h7.8a2.2 2.2 0 0 1 2.2 2.2v7.8"/>',
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15M6 8.5h1.2M6 11.5h1.2"/>',
  layout: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M12 4.5v15M12 12h8.5"/>',
  pane: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9h17M6.5 6.8h.01M8.8 6.8h.01"/>',
  tabs: '<path d="M3.5 19.5v-11a2 2 0 0 1 2-2h4l1.5 2.5h7.5a2 2 0 0 1 2 2v8.5"/><path d="M3 19.5h18"/>',
  details: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M14.5 4.5v15M17 8.5h.5M17 11.5h.5M6.5 9h5M6.5 12h5M6.5 15h3"/>',
  preview: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M13.5 4.5v15"/><path d="m15.5 15 1.6-2 1.4 1.7"/><circle cx="17.5" cy="9" r="1"/>',
  // ——— Виды и сортировка ———
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  gridLarge: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m4.5 16 4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5"/><circle cx="15" cy="8.5" r="1.3"/>',
  gridSmall: '<path d="M4.5 4.5h3v3h-3zM10.5 4.5h3v3h-3zM16.5 4.5h3v3h-3zM4.5 10.5h3v3h-3zM10.5 10.5h3v3h-3zM16.5 10.5h3v3h-3zM4.5 16.5h3v3h-3zM10.5 16.5h3v3h-3zM16.5 16.5h3v3h-3z"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.8" cy="6" r=".9" fill="currentColor" stroke="none"/><circle cx="4.8" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="4.8" cy="18" r=".9" fill="currentColor" stroke="none"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9h17M3.5 14h17M9.5 9v10.5"/>',
  tiles: '<rect x="3.5" y="4.5" width="7.5" height="6.5" rx="1.8"/><path d="M13.5 6h7M13.5 9.5h4.5"/><rect x="3.5" y="13" width="7.5" height="6.5" rx="1.8"/><path d="M13.5 14.5h7M13.5 18h4.5"/>',
  content: '<rect x="3.5" y="4.5" width="6" height="6" rx="1.6"/><path d="M12 6h8.5M12 9h5.5"/><rect x="3.5" y="13.5" width="6" height="6" rx="1.6"/><path d="M12 15h8.5M12 18h5.5"/>',
  sort: '<path d="M7 4.5v15m-3.5-3.5L7 19.5l3.5-3.5"/><path d="M13.5 6.5h7M13.5 11h5M13.5 15.5h3"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.2v5.8l-3.6 1.5v-7.3Z"/>',
  group: '<rect x="3.5" y="4" width="17" height="5" rx="1.6"/><path d="M6.5 13h11M6.5 17h8"/>',
  sliders: '<path d="M4.5 7h5m4 0h6M4.5 17h9m4 0h2"/><circle cx="11.5" cy="7" r="2.2"/><circle cx="15.5" cy="17" r="2.2"/>',
  data: '<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5v11c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-11"/><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"/>',
  contrast: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none"/>',
  zap: '<path d="M13 3.5 5.5 13h6l-1 7.5L18.5 11h-6Z"/>',
  feather: '<path d="M19.5 4.5c-4.5.3-9 2.8-12 6.8L5 19l7.7-2.5c4-3 6.5-7.5 6.8-12Z"/><path d="M5 19 14.5 9.5"/>',
  // ——— Буфер обмена и правка ———
  cut: '<circle cx="6.5" cy="17" r="2.6"/><circle cx="17.5" cy="17" r="2.6"/><path d="M8.6 15.4 17 4.5M15.4 15.4 7 4.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5v-.2a1.8 1.8 0 0 0-1.8-1.8H6.3a1.8 1.8 0 0 0-1.8 1.8v7.4a1.8 1.8 0 0 0 1.8 1.8h.2"/>',
  paste: '<path d="M8.5 5.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="3.5" width="7" height="4" rx="1.5"/><path d="M9 12.5h6M9 16h4"/>',
  clipboard: '<path d="M8.5 5.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="3.5" width="7" height="4" rx="1.5"/>',
  rename: '<rect x="3.5" y="7.5" width="13" height="9" rx="2.2"/><path d="M19.5 5v14M17.5 5h4M17.5 19h4M7 12h5"/>',
  edit: '<path d="M14.5 5.5 18.5 9.5 9 19H5v-4Z"/><path d="m12.5 7.5 4 4"/>',
  pencil: '<path d="M5 19h3.5L19 8.5 15.5 5 5 15.5Z"/><path d="m13.5 7 3.5 3.5"/>',
  share: '<path d="M12 15V4.5M8 8.5l4-4 4 4"/><path d="M8 11.5H7a2 2 0 0 0-2 2v4.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4.5a2 2 0 0 0-2-2h-1"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5"/><path d="m6.5 6.5.8 11.7a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-11.7M10 10.5v6M14 10.5v6"/>',
  restoreItem: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4.2h4.2"/><path d="M12 8.5V12l2.5 1.5"/>',
  save: '<path d="M5.5 4h10.5l3.5 3.5v10.5a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2v-12a2 2 0 0 1 1-2Z"/><path d="M8 4v4.5h7V4M8 20v-6h8v6"/>',
  properties: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  pin: '<path d="M14.5 3.5 20.5 9.5l-2.5.8-3.4 3.4.3 3.6-1.5 1.5-3.6-3.6L5 20M8.2 11.2l-1.5-1.5 1.5-1.5 3.6.3 3.4-3.4Z"/>',
  unpin: '<path d="M14.5 3.5 20.5 9.5l-2.5.8-3.4 3.4.3 3.6-1.5 1.5-8.2-8.2 1.5-1.5 3.6.3 3.4-3.4Z"/><path d="m4 4 16 16"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  checkbox: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12.2 2.8 2.8L16 9.5"/>',
  ext: '<path d="M5.5 3.5h8l5 5v10a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M13.5 3.5v5h5"/><path d="M7.5 15.5h1.5m2 0h1.5m2 0h1.5"/>',
  undo: '<path d="M9 14.5 4.5 10 9 5.5"/><path d="M4.5 10H14a5.5 5.5 0 0 1 0 11h-3"/>',
  redo: '<path d="M15 14.5 19.5 10 15 5.5"/><path d="M19.5 10H10a5.5 5.5 0 0 0 0 11h3"/>',
  // ——— Места и объекты ———
  home: '<path d="M4 10.5 12 4l8 6.5V18a2 2 0 0 1-2 2h-3.5v-5.5h-5V20H6a2 2 0 0 1-2-2Z"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 10h17"/>',
  folderPlus: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M12 11v6M9 14h6"/>',
  file: '<path d="M6.5 3.5h7l5 5v10a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M13.5 3.5v5h5M8.5 13h7M8.5 16.5h5"/>',
  filePlus: '<path d="M6.5 3.5h7l5 5v10a2 2 0 0 1-2 2h-10a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M13.5 3.5v5h5M12 11.5v6M9 14.5h6"/>',
  note: '<rect x="4.5" y="3.5" width="15" height="17" rx="3"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
  photo: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 4.8-4.8 3.7 3.7 2.6-2.6 4.9 4.9"/>',
  desktop: '<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M9 20h6M12 16.5V20"/>',
  pc: '<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M9 20h6M12 16.5V20M7 13h10"/>',
  drive: '<rect x="3.5" y="7" width="17" height="10" rx="2.5"/><path d="M3.8 13.5h16.4"/><circle cx="16.5" cy="15.3" r=".7" fill="currentColor" stroke="none"/>',
  sysdrive: '<rect x="3.5" y="7" width="17" height="10" rx="2.5"/><path d="M3.8 13.5h16.4"/><path d="M7 8.8h2v1.6H7zM9.6 8.8h2v1.6h-2zM7 10.9h2v1.4H7zM9.6 10.9h2v1.4h-2z" fill="currentColor" stroke="none"/>',
  netdrive: '<rect x="3.5" y="4" width="17" height="9" rx="2.5"/><path d="M12 13v4M4 19.5h16"/><circle cx="12" cy="19.5" r="1.6"/><circle cx="16.5" cy="8.5" r=".7" fill="currentColor" stroke="none"/>',
  usb: '<rect x="7" y="8" width="10" height="13" rx="2.5"/><path d="M9 8V3.5h6V8M10.5 5.5h.01M13.5 5.5h.01M10.5 16.5h3"/>',
  disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M7.8 9.3a5 5 0 0 1 2.4-2.6"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6 3.7 3.7 0 0 1-.4 7.4Z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5Z"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8Z"/>',
  starFill: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8Z" fill="currentColor"/>',
  heart: '<path d="M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" stroke-width="2.2"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2.3 1.5M9.5 3.5h5M12 3.5v3"/>',
  checklist: '<path d="m4 6.5 1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1"/><path d="M11.5 6.5h8.5M11.5 12.5h8.5M11.5 18.5h8.5"/>',
  leaf: '<path d="M19.5 4.5C9 4 4.5 9.5 5 17c7.5.5 13-4 14.5-12.5Z"/><path d="M5 19.5 13 11.5"/>',
  brush: '<path d="M18.8 3.6a1.9 1.9 0 0 1 2.7 2.7L13 14.8l-2.7-2.7Z"/><path d="M10 13.5c-3-.6-4.5 1.6-4.8 3.3-.2 1.3-1 2.4-2.7 2.7 4.4 1.5 9 0 7.5-6Z"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 1.9-1 1.5-2-.6-1.4.3-2.5 1.7-2.5h2.3a3 3 0 0 0 3-3A9 9 0 0 0 12 3.5Z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.3" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>',
  brain: '<path d="M9 4.5a2.8 2.8 0 0 0-2.8 2.8A3 3 0 0 0 4.5 12a3 3 0 0 0 1.7 4.7A2.8 2.8 0 0 0 9 19.5a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2Z"/><path d="M15 4.5a2.8 2.8 0 0 1 2.8 2.8A3 3 0 0 1 19.5 12a3 3 0 0 1-1.7 4.7A2.8 2.8 0 0 1 15 19.5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z"/>',
  // ——— Система ———
  settings: '<path d="M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9Z"/><circle cx="12" cy="12" r="3"/>',
  power: '<path d="M12 3.5v8"/><path d="M7.2 6.5a7.5 7.5 0 1 0 9.6 0"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5M12 14.5v2.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  bellOff: '<path d="M6 16.5V11a6 6 0 0 1 9.4-4.9M18 11v5.5l1.5 2h-12"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0M4 4l16 16"/>',
  wifi: '<path d="M3 9a13.5 13.5 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9 16a4.5 4.5 0 0 1 6 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  bluetooth: '<path d="m7 7.5 10 9-5 4.5v-18l5 4.5-10 9"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="2.8"/><path d="M21 10.5v3"/><rect x="5.5" y="9.5" width="9" height="5" rx="1.2" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
  sunrise: '<path d="M3 18.5h18M7 18.5a5 5 0 0 1 10 0"/><path d="M12 4v4M9.5 6.5 12 4l2.5 2.5M4.8 12.3l1.4 1M19.2 12.3l-1.4 1"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>',
  releaseInfo: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6Z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  storage: '<rect x="3.5" y="4.5" width="17" height="6" rx="2"/><rect x="3.5" y="13.5" width="17" height="6" rx="2"/><path d="M7 7.5h.01M7 16.5h.01" stroke-width="2.4"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="3.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  brand: `<path d="${BRAND_MARK_PATH}" fill="currentColor" stroke="none"/>`,
  language: '<path d="M4 5.5h9M8.5 4v1.5M6 5.5c.8 3.2 3 5.8 6 7M11 5.5c-.8 3.6-3.4 6.4-7 8"/><path d="m12.5 20 3.5-8.5 3.5 8.5M13.7 17.2h4.6"/>',
  display: '<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M9 20h6M12 16.5V20"/><path d="M12 7.5v5.5M9.5 10.2 12 7.5l2.5 2.7"/>',
  code: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5l-3 14"/>',
  bug: '<rect x="7" y="7.5" width="10" height="12" rx="5"/><path d="M12 11v8.5M9 5.5l1.2 2M15 5.5l-1.2 2M3.5 13h3.5M17 13h3.5M4.5 8.5 7.3 10M19.5 8.5 16.7 10M4.5 18l2.8-1.5M19.5 18l-2.8-1.5"/>',
  // ——— Медиа ———
  gamepad: '<rect x="3" y="6.5" width="18" height="11" rx="4.5"/><path d="M8.5 10v4M6.5 12h4"/><circle cx="15.2" cy="11" r=".8" fill="currentColor" stroke="none"/><circle cx="17.6" cy="13" r=".8" fill="currentColor" stroke="none"/>',
  music: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  play: '<path d="M8 5.2v13.6a1 1 0 0 0 1.5.9l10.8-6.8a1 1 0 0 0 0-1.8L9.5 4.3A1 1 0 0 0 8 5.2Z" fill="currentColor"/>',
  pause: '<rect x="6.5" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/>',
  next: '<path d="M5 6.2v11.6a1 1 0 0 0 1.5.8l8.4-5.8a1 1 0 0 0 0-1.6L6.5 5.4A1 1 0 0 0 5 6.2Z" fill="currentColor"/><path d="M18.5 5.5v13"/>',
  prev: '<path d="M19 6.2v11.6a1 1 0 0 1-1.5.8l-8.4-5.8a1 1 0 0 1 0-1.6l8.4-5.8a1 1 0 0 1 1.5.8Z" fill="currentColor"/><path d="M5.5 5.5v13"/>',
  shuffle: '<path d="M3.5 7.5h3c4.5 0 6.5 9 11 9h3M3.5 16.5h3c1.6 0 2.8-1 3.9-2.4M14 9.9c1.1-1.4 2.3-2.4 3.9-2.4h2.6"/><path d="m18 5 2.5 2.5L18 10M18 14l2.5 2.5L18 19"/>',
  repeat: '<path d="M4.5 11V9.5a3 3 0 0 1 3-3h12m-3-3 3 3-3 3M19.5 13v1.5a3 3 0 0 1-3 3h-12m3 3-3-3 3-3"/>',
  // ——— Связь и интеграции ———
  windows: '<path d="M4 5.6 10.8 4.6v6.9H4ZM12.6 4.4 20 3.3v8.2h-7.4ZM4 12.9h6.8v6.9L4 18.8ZM12.6 12.9H20v8.2l-7.4-1.1Z"/>',
  orb: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="9.5" r=".9" fill="currentColor" stroke="none"/><circle cx="16" cy="9.5" r=".9" fill="currentColor" stroke="none"/><circle cx="8" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="16" cy="14.5" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="6.5" r=".8" fill="currentColor" stroke="none"/><circle cx="12" cy="17.5" r=".8" fill="currentColor" stroke="none"/>',
  // ——— Астра: небо и искры ———
  spark: '<path d="M12 3.5c.6 4.6 2.9 6.9 8.5 8.5-5.6 1.6-7.9 3.9-8.5 8.5-.6-4.6-2.9-6.9-8.5-8.5 5.6-1.6 7.9-3.9 8.5-8.5Z"/>',
  sparkles: '<path d="M10 4c.5 3.7 2.2 5.4 6 6-3.8.6-5.5 2.3-6 6-.5-3.7-2.2-5.4-6-6 3.8-.6 5.5-2.3 6-6Z"/><path d="M18 14.5c.2 1.6 1 2.4 2.5 2.7-1.5.3-2.3 1.1-2.5 2.8-.2-1.7-1-2.5-2.5-2.8 1.5-.3 2.3-1.1 2.5-2.7Z"/>',
  constellation: '<circle cx="5" cy="17" r="1.4"/><circle cx="10" cy="8" r="1.4"/><circle cx="15.5" cy="13" r="1.4"/><circle cx="19.5" cy="5" r="1.4"/><path d="m6 15.8 3.3-6.4M11.1 9l3.3 3M16.3 11.8l2.5-5.6"/>',
  // ——— Разделы Настроек ———
  layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8Z"/><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5"/>',
  wall: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="m4 16.5 5-5.5 4 4 2.5-2.5 5 4.5"/><path d="M15.5 6.8c.2 1 .8 1.6 1.8 1.8-1 .2-1.6.8-1.8 1.8-.2-1-.8-1.6-1.8-1.8 1-.2 1.6-.8 1.8-1.8Z"/>',
  tray: '<rect x="3" y="14" width="18" height="5.5" rx="2.75"/><path d="M14 16.75h.01M16.5 16.75h.01M19 16.75h.01" stroke-width="2"/><path d="M7 4.5h10M7 8h7"/>',
  dockbar: '<rect x="3" y="13.5" width="18" height="6.5" rx="3.25"/><path d="M7 16.75h.01M10.3 16.75h.01M13.6 16.75h.01M16.9 16.75h.01" stroke-width="2.4"/>',
  waveform: '<path d="M3 12h2.2l2.3-5.5 3.5 11 3.5-13 3 9.5 1.6-2H21"/>',
  access: '<circle cx="12" cy="5" r="1.8"/><path d="M4.5 8.5 12 10l7.5-1.5M12 10v4l-3.5 6.5M12 14l3.5 6.5"/>',
  keys: '<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6 9.5h.01M9 9.5h.01M12 9.5h.01M15 9.5h.01M18 9.5h.01M7 14.5h10" stroke-width="1.9"/>',
  profile: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  explorer: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><circle cx="12" cy="14" r="2.6"/><path d="m13.9 15.9 2.1 2.1"/>',
  // Совместимость с 4.x
  files: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>',
  browser: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5"/>',
  calc: '<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M8 7.5h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" stroke-width="2"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="m7 9 3 3-3 3M12.5 15h4.5"/>',
};

export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.file}</svg>`;
}
export const hasIcon = name => Object.hasOwn(paths, name);

import { materialIcons } from '../vendor/material-icons.js';
import { BRAND_MARK_PATH } from './brand.js';
import { formatDateLocale } from '../core/i18n.js';

export const editionApps = {
  museum:['Музей','spark','blue','M3 9 12 3 21 9H3ZM6 12v6m6-6v6m6-6v6M3 21h18'],
  moments:['Моменты','photo','coral','M12 21 3 12C-1 5 8 1 12 7 16 1 25 5 21 12Z'],
  timeline:['Машина времени','timer','teal','M3 5v6h6M3 11a9 9 0 1 1 2 7m7-11v6l4 2'],
  spaces:['Пространства','explorer','violet','M3 4h18v16H3ZM11 4v16m0-8h10'],
  studio:['Студия тем','palette','mauve','M12 3 3 12l9 9 9-9ZM12 3v18M3 12h18'],
  journal:['Дневник','note','yellow','M5 3h14v18H5ZM9 3v18m3-13h4m-4 4h3'],
  board:['Доска','palette','sage','M3 3h12v12H3Zm15 6h3v12H9v-3M6 7h6m-6 4h3'],
  automate:['Автоматизация','code','blue','M14 2 4 14h7l-1 8 10-12h-7Z'],
  archive:['Архиватор','explorer','tangerine','M2 4h20v5H2Zm2 5v11h16V9m-11 4h6'],
  capture:['Запись','music','coral','M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M9 9h6v6H9Z'],
  clocks:['Часы','timer','teal','M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M12 6v6l4 3'],
  shelf:['Полка','explorer','blue','M3 5h18v14H3ZM3 13h5l2 3h4l2-3h5'],
};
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
  about: { title: 'О KarrentaOS', icon: 'spark', color: 'teal' },
  tasks: { title: 'Мои планы', icon: 'checklist', color: 'teal' },
  focus: { title: 'Фокус', icon: 'timer', color: 'cream' },
  paint: { title: 'Альбом', icon: 'palette', color: 'coral' },
  windows: { title: 'Мост Windows', icon: 'orb', color: 'harmony' },
  agent: { title: 'Агент', icon: 'spark', color: 'sage' },
  games: { title: 'Игры', icon: 'gamepad', color: 'violet' },
  ide: { title: 'Студия кода', icon: 'code', color: 'teal' },
};

for(const [id,[title,icon,color]] of Object.entries(editionApps))apps[id]={title,icon,color};
const editionGlyph=id=>`<path d="${editionApps[id][3]}" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>`;
// ——— Цветные значки приложений ———
// Каждый значок — суперэллипс с собственным небесным градиентом, мягким бликом сверху и рисунком.
let uid = 0;
const SQUIRCLE = 'M32 2C9 2 2 9 2 32s7 30 30 30 30-7 30-30S55 2 32 2Z';
const art = {
  files: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc0ff"/><stop offset="1" stop-color="#2f6bff"/></linearGradient><linearGradient id="${g}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#ffb52e"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M14 20.5a3 3 0 0 1 3-3h9.4l3.6 3.8H47a3 3 0 0 1 3 3V27H14Z" fill="#f2a516"/><rect x="18" y="22" width="28" height="12" rx="2" fill="#fff" opacity=".95"/><path d="M14 26.5a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3V44a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3Z" fill="url(#${g}f)"/><path d="M14 30h36" stroke="#fff" stroke-opacity=".55" stroke-width="1.4"/>`,
  browser: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3ee6d0"/><stop offset=".55" stop-color="#1fa3f0"/><stop offset="1" stop-color="#3a5cff"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><circle cx="32" cy="32" r="16" fill="none" stroke="#fff" stroke-width="3"/><ellipse cx="32" cy="32" rx="7" ry="16" fill="none" stroke="#fff" stroke-width="2.4" opacity=".9"/><path d="M16.5 27h31M16.5 37h31" stroke="#fff" stroke-width="2.4" opacity=".9"/><path d="M45.5 13c.4 3 1.9 4.5 5 5-3.1.5-4.6 2-5 5-.4-3-1.9-4.5-5-5 3.1-.5 4.6-2 5-5Z" fill="#fff"/>`,
  notes: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe680"/><stop offset="1" stop-color="#ffae2b"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><rect x="17" y="13" width="30" height="38" rx="5" fill="#fff"/><path d="M17 20h30" stroke="#ffcf57" stroke-width="3"/><path d="M23 28h18M23 34h18M23 40h11" stroke="#c98a1a" stroke-width="2.6" stroke-linecap="round"/><path d="m41 37 6-6 3 3-6 6h-3Z" fill="#ff8a3d"/>`,
  gallery: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffa9c8"/><stop offset=".5" stop-color="#d97cff"/><stop offset="1" stop-color="#6d6bff"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><rect x="13" y="16" width="38" height="32" rx="7" fill="#fff" opacity=".96"/><circle cx="24" cy="26" r="4" fill="#ffb84d"/><path d="M15 45l11-11 7 7 6-6 10 10Z" fill="#7b6bff"/><path d="M27 45l8-8 9 8Z" fill="#c26bff"/>`,
  music: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8f8f"/><stop offset="1" stop-color="#e2306b"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M26 41V20l18-4v21" fill="none" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/><path d="M26 25l18-4" stroke="#fff" stroke-width="3.4"/><ellipse cx="21.5" cy="41.5" rx="5.5" ry="4.6" fill="#fff"/><ellipse cx="39.5" cy="37.5" rx="5.5" ry="4.6" fill="#fff"/>`,
  calendar: g => { const d = new Date(), day = d.getDate(), wd = formatDateLocale(d, { weekday: 'short' }).replace('.', '').toUpperCase(); return `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6ecf8"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><text x="32" y="22" text-anchor="middle" font-family="Onest,Roboto,Segoe UI,sans-serif" font-size="9.5" font-weight="800" fill="#ff4d5e" letter-spacing=".6">${wd}</text><text x="32" y="47" text-anchor="middle" font-family="Onest,Roboto,Segoe UI,sans-serif" font-size="25" font-weight="700" fill="#1a2348">${day}</text>`; },
  calculator: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5070"/><stop offset="1" stop-color="#1b1f33"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><rect x="15" y="14" width="34" height="9" rx="3" fill="#9fb2ff" opacity=".35"/><g fill="#d8def0"><rect x="15" y="27" width="9" height="8" rx="3"/><rect x="27.5" y="27" width="9" height="8" rx="3"/><rect x="15" y="38.5" width="9" height="8" rx="3"/><rect x="27.5" y="38.5" width="9" height="8" rx="3"/></g><rect x="40" y="27" width="9" height="19.5" rx="3.5" fill="#ff9a3c"/>`,
  terminal: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#26304f"/><stop offset="1" stop-color="#0a0f1f"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="m18 24 9 8-9 8" fill="none" stroke="#7cf5c8" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M31 41h15" stroke="#7cf5c8" stroke-width="3.6" stroke-linecap="round"/><circle cx="47" cy="17" r="2" fill="#7cf5c8" opacity=".6"/>`,
  settings: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9e1f2"/><stop offset="1" stop-color="#8c9bbd"/></linearGradient><radialGradient id="${g}c" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e4e9f5"/></radialGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M28.6 12h6.8l1 4.6 3.2 1.8 4.4-1.6 3.4 5.8-3.4 3.2v3.8l3.4 3.2-3.4 5.8-4.4-1.6-3.2 1.8-1 4.6h-6.8l-1-4.6-3.2-1.8-4.4 1.6-3.4-5.8 3.4-3.2v-3.8l-3.4-3.2 3.4-5.8 4.4 1.6 3.2-1.8Z" fill="url(#${g}c)" transform="translate(0 2)"/><circle cx="32" cy="32" r="6.5" fill="#6f7fa6"/><circle cx="32" cy="32" r="3" fill="#dfe5f2"/>`,
  trash: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2fa"/><stop offset="1" stop-color="#b9c4dc"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M18 20h28" stroke="#5c6a8c" stroke-width="3.2" stroke-linecap="round"/><path d="M27 20v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" fill="none" stroke="#5c6a8c" stroke-width="3"/><path d="m21 24 2 22a3 3 0 0 0 3 2.7h12a3 3 0 0 0 3-2.7l2-22Z" fill="#ffffff" stroke="#5c6a8c" stroke-width="2.6" stroke-linejoin="round"/><path d="M28 29v14M36 29v14" stroke="#9aa6c2" stroke-width="2.4" stroke-linecap="round"/>`,
  about: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2563eb"/><stop offset=".55" stop-color="#4f46e5"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M21 16v32M24 34l18-16M29 31l15 17" fill="none" stroke="#fff" stroke-width="6.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M47 10c.5 3.4 1.8 4.7 5 5.2-3.2.5-4.5 1.8-5 5.2-.5-3.4-1.8-4.7-5-5.2 3.2-.5 4.5-1.8 5-5.2Z" fill="#e0f2fe"/>`,
  tasks: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5eead4"/><stop offset="1" stop-color="#10a37f"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 21 3 3 5-6M16 34l3 3 5-6"/><path d="M30 21h18M30 34h18M30 46h12" opacity=".95"/></g><circle cx="20" cy="46" r="3" fill="none" stroke="#fff" stroke-width="2.6" opacity=".7"/>`,
  focus: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb35c"/><stop offset="1" stop-color="#ff5470"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><circle cx="32" cy="34" r="15" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="4.5"/><path d="M32 19a15 15 0 1 1-14.3 10.5" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M27 12h10" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><circle cx="32" cy="34" r="3" fill="#fff"/>`,
  paint: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd36e"/><stop offset=".5" stop-color="#ff8a5c"/><stop offset="1" stop-color="#f2557d"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M32 14a18 18 0 0 0 0 36c2.8 0 3.8-2 3-4-1.2-2.8.6-5 3.5-5H43a7 7 0 0 0 7-7c0-11-8-20-18-20Z" fill="#fff"/><circle cx="23" cy="30" r="3.2" fill="#ff5d7d"/><circle cx="28.5" cy="22" r="3.2" fill="#ffb02e"/><circle cx="38" cy="22.5" r="3.2" fill="#3ec7a0"/><circle cx="43" cy="31" r="3.2" fill="#5b7cff"/>`,
  windows: g => `<defs><radialGradient id="${g}b" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#7ee8ff"/><stop offset=".5" stop-color="#3a6bff"/><stop offset="1" stop-color="#6a3dff"/></radialGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><g fill="#fff">${[[32, 32, 2.6], [24, 26, 1.9], [40, 26, 1.9], [24, 38, 1.9], [40, 38, 1.9], [32, 20, 1.7], [32, 44, 1.7], [19, 32, 1.4], [45, 32, 1.4], [27, 17, 1], [37, 17, 1], [27, 47, 1], [37, 47, 1], [17, 24, .9], [47, 24, .9], [17, 40, .9], [47, 40, .9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g><circle cx="32" cy="32" r="17" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.4"/>`,
  agent: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#111a44"/><stop offset=".6" stop-color="#3b2b9a"/><stop offset="1" stop-color="#7a4dff"/></linearGradient><linearGradient id="${g}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ff3ff"/><stop offset="1" stop-color="#d7b8ff"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="M14 46c8-10 20-14 36-12" fill="none" stroke="#5ce1e6" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/><path d="M30 13c1 8.2 4.8 12 14.5 14-9.7 2-13.5 5.8-14.5 14-1-8.2-4.8-12-14.5-14 9.7-2 13.5-5.8 14.5-14Z" fill="url(#${g}s)"/><path d="M46 38c.4 3 1.8 4.4 5 5-3.2.6-4.6 2-5 5-.4-3-1.8-4.4-5-5 3.2-.6 4.6-2 5-5Z" fill="#fff"/>`,
  games: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9f7aea"/><stop offset=".55" stop-color="#6c3bc4"/><stop offset="1" stop-color="#4338ca"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><rect x="13" y="21" width="38" height="24" rx="10" fill="#fff" opacity=".95"/><path d="M23 28v10M18 33h10" stroke="#5b21b6" stroke-width="3.2" stroke-linecap="round"/><circle cx="38" cy="30" r="2.4" fill="#ef4444"/><circle cx="43" cy="35" r="2.4" fill="#10b981"/><circle cx="33" cy="35" r="2.4" fill="#3b82f6"/>`,
  ide: g => `<defs><linearGradient id="${g}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset=".55" stop-color="#0e7490"/><stop offset="1" stop-color="#1e293b"/></linearGradient></defs><path d="${SQUIRCLE}" fill="url(#${g}b)"/><path d="m24 23-9 9 9 9M40 23l9 9-9 9M35 19l-6 26" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="49" cy="15" r="2.4" fill="#67e8f9"/>`,
};
const gloss = '<path d="M32 2C14 2 6 6 3.5 20 12 15 50 15 60.5 20 58 6 50 2 32 2Z" fill="#fff" opacity=".22"/><path d="' + SQUIRCLE + '" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/>';
export function appArt(id) {
  if(Object.hasOwn(editionApps,id)) {
    const fill=({coral:'#bf4052',yellow:'#a9650c',blue:'#2856bd',violet:'#694dbc',teal:'#077876',sage:'#31735a',mauve:'#9449a3',tangerine:'#ba541c'})[apps[id].color];
    return `<svg class="as-art" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="18" fill="${fill}"/><g color="white" transform="translate(9 9) scale(1.9)">${editionGlyph(id)}</g>${gloss}</svg>`;
  }
  const draw = art[id] || art.files, g = 'as' + (++uid).toString(36);
  return `<svg class="as-art" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${draw(g)}${gloss}</svg>`;
}
export function appIcon(id, cls = '') {
  const a = apps[id] || apps.files;
  return `<span class="app-icon as-app ${a.color} as-app-${apps[id] ? id : 'files'} ${cls}">${appArt(id)}<svg class="mosaic-art" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${Object.hasOwn(editionApps,id)?editionGlyph(id):materialIcons[id] || materialIcons.files}</svg></span>`;
}

// ——— Значки файлов, папок и дисков (Проводник) ———
const EXT_KIND = { js: 'code', mjs: 'code', ts: 'code', css: 'code', html: 'code', json: 'data', csv: 'data', md: 'markdown', txt: 'text', log: 'text', py: 'code' };
export function fileKind(file) {
  if (!file) return 'text';
  if (file.type === 'folder') return 'folder';
  if (file.type === 'image' || file.type === 'art') return 'image';
  const ext = (file.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
  return EXT_KIND[ext] || 'text';
}
const pageShape = (fill, fold) => `<path d="M14 4h14l10 10v28a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" fill="${fill}" stroke="rgba(30,45,90,.32)" stroke-width="1.2"/><path d="M28 4v8a2 2 0 0 0 2 2h8" fill="${fold}" stroke="rgba(30,45,90,.22)" stroke-width="1"/>`;
const FILE_ART = {
  folder: g => `<defs><linearGradient id="${g}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd970"/><stop offset="1" stop-color="#f8b42a"/></linearGradient></defs><path d="M4 11a3 3 0 0 1 3-3h10.5l4 4.2H41a3 3 0 0 1 3 3V18H4Z" fill="#e9a21c"/><rect x="8" y="13" width="32" height="14" rx="2" fill="#fff" opacity=".92"/><path d="M4 17.5a3 3 0 0 1 3-3h34a3 3 0 0 1 3 3V39a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z" fill="url(#${g}f)"/><path d="M4 21h40" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/>`,
  folderOpen: g => `<defs><linearGradient id="${g}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#f8b42a"/></linearGradient></defs><path d="M4 11a3 3 0 0 1 3-3h10.5l4 4.2H41a3 3 0 0 1 3 3V18H4Z" fill="#e9a21c"/><rect x="8" y="12" width="32" height="16" rx="2" fill="#fff"/><path d="M7 20.5a3 3 0 0 1 2.9-2.4h34.6a2 2 0 0 1 2 2.4l-3.3 18.6a3 3 0 0 1-3 2.4H6.5a2 2 0 0 1-2-2.4Z" fill="url(#${g}f)"/>`,
  text: () => `${pageShape('#ffffff', '#dfe6f5')}<path d="M16 21h16M16 26h16M16 31h16M16 36h10" stroke="#6f84bd" stroke-width="2" stroke-linecap="round"/>`,
  markdown: () => `${pageShape('#ffffff', '#dfe6f5')}<rect x="14" y="24" width="20" height="13" rx="3" fill="#3f5bd8"/><path d="M17 34v-7l2.5 3 2.5-3v7M28 27v7m-2.4-2.4L28 34l2.4-2.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  code: () => `${pageShape('#ffffff', '#e5dcff')}<path d="m19 24-4.5 5 4.5 5M29 24l4.5 5-4.5 5M26 22l-4 14" stroke="#7a4dff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  data: () => `${pageShape('#ffffff', '#d5f3e8')}<rect x="15" y="21" width="18" height="15" rx="2" fill="none" stroke="#17a37b" stroke-width="1.8"/><path d="M15 26h18M15 31h18M21 21v15" stroke="#17a37b" stroke-width="1.6"/>`,
  image: g => `<defs><linearGradient id="${g}i" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ec8ff"/><stop offset="1" stop-color="#b07bff"/></linearGradient></defs>${pageShape(`url(#${g}i)`, 'rgba(255,255,255,.6)')}<circle cx="19" cy="22" r="3" fill="#fff6c9"/><path d="M12 40l9-10 6 6 4-4 7 8Z" fill="#fff" opacity=".92"/>`,
};
export function fileArt(file, cls = '') {
  const kind = typeof file === 'string' ? file : fileKind(file);
  const draw = FILE_ART[kind] || FILE_ART.text, g = 'fa' + (++uid).toString(36);
  return `<svg class="as-file-art kind-${kind} ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${draw(g)}</svg>`;
}
// Диски «Этого компьютера»: корпус накопителя, индикатор и, у системного, знак Karrenta.
export function driveArt(kind = 'local', cls = '') {
  const g = 'dr' + (++uid).toString(36);
  const mark = kind === 'system' ? '<path d="M24 15.5c.4 2.9 1.7 4.2 5 4.8-3.3.6-4.6 1.9-5 4.8-.4-2.9-1.7-4.2-5-4.8 3.3-.6 4.6-1.9 5-4.8Z" fill="#4c6fff"/>' : kind === 'usb' ? '<path d="M20 14h8v5h-8z" fill="#8a97b8"/>' : kind === 'network' ? '<path d="M24 36v5M14 43h20" stroke="#6b7aa3" stroke-width="2" stroke-linecap="round"/>' : kind === 'windows' ? '<path d="M18 15.5l5-.7v4.9h-5zM24.2 14.6l5.8-.8v5.9h-5.8zM18 21h5v4.9l-5-.7zM24.2 21H30v5.9l-5.8-.8z" fill="#2f7cff"/>' : '';
  return `<svg class="as-drive-art ${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f9ff"/><stop offset="1" stop-color="#c9d3ea"/></linearGradient></defs><rect x="6" y="${kind === 'network' ? 8 : 10}" width="36" height="${kind === 'network' ? 26 : 28}" rx="5" fill="url(#${g})" stroke="rgba(30,45,90,.2)"/><path d="M7 ${kind === 'network' ? 27 : 30}h34" stroke="rgba(30,45,90,.16)"/><circle cx="36" cy="${kind === 'network' ? 30.5 : 34}" r="1.4" fill="#36d39a"/>${mark}</svg>`;
}

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
