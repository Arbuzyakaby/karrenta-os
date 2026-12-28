import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  orbit,
  orbitSrc,
  orbitRasterSize,
  orbitBitmapKey,
  pinOrbitBitmapKey,
  rasterizeOrbit,
  getCachedOrbitBitmap,
  clearOrbitBitmapCache,
  palettes,
} from '../web/anniversary/common.js';
import { syncSky, isStaticGraphicWallpaper, hasWallFilter } from '../web/system/sky.js';

function createMockElement(tag = 'div') {
  const attrs = new Map();
  const styles = new Map();
  const classes = new Set();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    hidden: false,
    dataset: {},
    innerHTML: '',
    isConnected: true,
    children,
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.get(k) ?? null;
    },
    prepend(child) {
      children.unshift(child);
    },
    append(child) {
      children.push(child);
    },
    contains(child) {
      return children.includes(child);
    },
    querySelector(sel) {
      if (sel.startsWith('.')) {
        const cls = sel.slice(1);
        return children.find((c) => c.className.split(/\s+/).includes(cls)) || null;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
    remove() {},
    classList: {
      add(...cs) {
        for (const c of cs) classes.add(c);
      },
      remove(...cs) {
        for (const c of cs) classes.delete(c);
      },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) {
            classes.delete(c);
            return false;
          }
          classes.add(c);
          return true;
        }
        if (force) classes.add(c);
        else classes.delete(c);
        return Boolean(force);
      },
      contains(c) {
        return classes.has(c);
      },
    },
    style: {
      _map: styles,
      setProperty(k, v) {
        styles.set(k, String(v));
      },
      getPropertyValue(k) {
        return styles.get(k) || '';
      },
      removeProperty(k) {
        styles.delete(k);
      },
    },
  };
  return el;
}

test('orbit() and orbitSrc() produce valid memoized SVG for all 12 orbital palettes', () => {
  assert.equal(palettes.length, 12);
  for (let i = 0; i < palettes.length; i++) {
    const svg = orbit(palettes[i], i * 17);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1600 1000"/);
    assert.match(svg, /radialGradient id="sky"/);
    assert.match(svg, /linearGradient id="ring"/);
    assert.match(svg, /radialGradient id="sphere"/);
    assert.match(svg, /<\/svg>$/);

    const src1 = orbitSrc(i);
    const src2 = orbitSrc(i);
    assert.ok(src1.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.equal(src1, src2);
  }
});

test('orbitRasterSize caps texture size and rasterizeOrbit caches + revokes evicted blob URLs', async () => {
  const prevDoc = globalThis.document;
  const prevImage = globalThis.Image;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;
  const prevW = globalThis.innerWidth;
  const prevH = globalThis.innerHeight;
  const prevDpr = globalThis.devicePixelRatio;

  let seq = 0;
  const revoked = [];
  let drawCalls = 0;

  try {
    globalThis.innerWidth = 3840;
    globalThis.innerHeight = 2160;
    globalThis.devicePixelRatio = 2;
    assert.deepEqual(orbitRasterSize(), [1920, 1200]);

    globalThis.innerWidth = 1280;
    globalThis.innerHeight = 720;
    globalThis.devicePixelRatio = 1;
    assert.deepEqual(orbitRasterSize(), [1280, 800]);

    clearOrbitBitmapCache();
    URL.createObjectURL = () => `blob:orbit-${++seq}`;
    URL.revokeObjectURL = (u) => revoked.push(u);

    globalThis.Image = class MockImage {
      set src(val) {
        this._src = val;
        queueMicrotask(() => this.onload?.());
      }
      get src() {
        return this._src;
      }
      decode() {
        return Promise.resolve();
      }
    };
    globalThis.document = {
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext() {
              return {
                drawImage() {
                  drawCalls++;
                },
              };
            },
            toBlob(cb) {
              cb(new Blob(['ok'], { type: 'image/webp' }));
            },
          };
        }
        return createMockElement(tag);
      },
    };

    const url0 = await rasterizeOrbit(0, palettes[0], [1600, 1000]);
    assert.ok(url0 && url0.startsWith('blob:orbit-'));
    assert.equal(getCachedOrbitBitmap(0, palettes[0], [1600, 1000]), url0);

    // Second call hits cache with zero extra drawImage work.
    const url0Again = await rasterizeOrbit(0, palettes[0], [1600, 1000]);
    assert.equal(url0Again, url0);
    assert.equal(drawCalls, 1);

    // Fill past LRU max (6) and verify oldest raster blob gets revoked cleanly.
    for (let i = 1; i <= 7; i++) {
      await rasterizeOrbit(i, palettes[i], [1600, 1000]);
    }
    assert.ok(revoked.includes(url0));
  } finally {
    clearOrbitBitmapCache();
    globalThis.document = prevDoc;
    globalThis.Image = prevImage;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
    globalThis.innerWidth = prevW;
    globalThis.innerHeight = prevH;
    globalThis.devicePixelRatio = prevDpr;
  }
});

test('pinOrbitBitmapKey protects active orbit blob URL from LRU eviction under >6 rapid rasterizations', async () => {
  const prevDoc = globalThis.document;
  const prevImage = globalThis.Image;
  const prevCreate = URL.createObjectURL;
  const prevRevoke = URL.revokeObjectURL;

  let seq = 0;
  const revoked = [];

  try {
    clearOrbitBitmapCache();
    URL.createObjectURL = () => `blob:pinned-${++seq}`;
    URL.revokeObjectURL = (u) => revoked.push(u);

    globalThis.Image = class MockImage {
      set src(val) {
        this._src = val;
        queueMicrotask(() => this.onload?.());
      }
      get src() {
        return this._src;
      }
      decode() {
        return Promise.resolve();
      }
    };
    globalThis.document = {
      createElement(tag) {
        if (tag === 'canvas') {
          return {
            width: 0,
            height: 0,
            getContext() {
              return { drawImage() {} };
            },
            toBlob(cb) {
              cb(new Blob(['ok'], { type: 'image/webp' }));
            },
          };
        }
        return createMockElement(tag);
      },
    };

    const size = [1600, 1000];
    const pinnedKey = orbitBitmapKey(0, palettes[0], size);
    pinOrbitBitmapKey(pinnedKey);
    const url0 = await rasterizeOrbit(0, palettes[0], size);
    assert.ok(url0 && url0.startsWith('blob:pinned-'));

    // Rapidly rasterize 10 other orbits (> LRU max of 6).
    const otherUrls = [];
    for (let i = 1; i <= 10; i++) {
      otherUrls.push(await rasterizeOrbit(i, palettes[i], size));
    }

    // Pinned orbit0 must survive without ever being revoked.
    assert.equal(revoked.includes(url0), false, 'pinned orbit blob URL must never be revoked');
    assert.equal(getCachedOrbitBitmap(0, palettes[0], size), url0, 'pinned orbit remains cached');
    // Older unpinned entries must still be evicted and revoked.
    assert.equal(revoked.includes(otherUrls[0]), true, 'unpinned older orbit must be evicted');

    // Unpinning allows normal eviction again.
    pinOrbitBitmapKey(null);
  } finally {
    clearOrbitBitmapCache();
    globalThis.document = prevDoc;
    globalThis.Image = prevImage;
    URL.createObjectURL = prevCreate;
    URL.revokeObjectURL = prevRevoke;
  }
});

test('sky.js disables sky animations, hides .as-sky for orbit0..11/glass26, and gates wallpaper filter via data-wall-filter', () => {
  assert.equal(isStaticGraphicWallpaper('orbit0'), true);
  assert.equal(isStaticGraphicWallpaper('orbit11'), true);
  assert.equal(isStaticGraphicWallpaper('glass26'), true);
  assert.equal(isStaticGraphicWallpaper('mosaic'), true);
  assert.equal(isStaticGraphicWallpaper('petals'), true);
  assert.equal(isStaticGraphicWallpaper('dawn'), false);

  assert.equal(hasWallFilter({ wallpaperBlur: 0, wallpaperDim: 100, wallpaperSaturation: 100 }), false);
  assert.equal(hasWallFilter({ wallpaperBlur: 2, wallpaperDim: 100, wallpaperSaturation: 100 }), true);
  assert.equal(hasWallFilter({ wallpaperBlur: 0, wallpaperDim: 80, wallpaperSaturation: 100 }), true);
  assert.equal(hasWallFilter({ wallpaperBlur: 0, wallpaperDim: 100, wallpaperSaturation: 120 }), true);

  const prevDoc = globalThis.document;
  try {
    const desktop = createMockElement('div');
    const body = createMockElement('body');
    const docEl = createMockElement('html');
    globalThis.document = {
      hidden: false,
      body,
      documentElement: docEl,
      createElement: (tag) => createMockElement(tag),
      createElementNS: (_ns, tag) => createMockElement(tag),
      querySelector(sel) {
        if (sel === '#desktop') return desktop;
        return null;
      },
      querySelectorAll: () => [],
      addEventListener() {},
    };

    for (let i = 0; i < 12; i++) {
      desktop.dataset.wallpaper = 'orbit' + i;
      syncSky({
        wallpaper: 'orbit' + i,
        skyMotion: 'living',
        motion: true,
        powerMode: 'balanced',
        wallpaperBlur: 0,
        wallpaperDim: 100,
        wallpaperSaturation: 100,
      });
      assert.equal(desktop.dataset.sky, 'still', `orbit${i} must force sky=still`);
      assert.equal(desktop.dataset.wallFilter, 'false', `orbit${i} neutral settings must not activate filter`);
      const skyLayer = desktop.querySelector('.as-sky');
      assert.ok(skyLayer, 'sky layer exists');
      assert.equal(skyLayer.hidden, true, `orbit${i} must hide .as-sky`);
    }

    // glass26 also hides .as-sky and forces still.
    desktop.dataset.wallpaper = 'glass26';
    syncSky({ wallpaper: 'glass26', skyMotion: 'living', motion: true });
    assert.equal(desktop.dataset.sky, 'still');
    assert.equal(desktop.querySelector('.as-sky').hidden, true);

    // AstraSky dawn wallpaper re-enables living sky and enables wallFilter when blur > 0.
    desktop.dataset.wallpaper = 'dawn';
    syncSky({ wallpaper: 'dawn', skyMotion: 'living', motion: true, wallpaperBlur: 4, wallpaperFit: 'contain' });
    assert.equal(desktop.dataset.sky, 'living');
    assert.equal(desktop.querySelector('.as-sky').hidden, false);
    assert.equal(desktop.dataset.wallFilter, 'true');
    assert.equal(desktop.dataset.wallpaperFit, 'contain');

    // Custom wallpaper over orbit0 does not hide .as-sky.
    desktop.dataset.wallpaper = 'orbit0';
    syncSky({ wallpaper: 'orbit0', customWallpaper: './assets/wallpaper.webp', skyMotion: 'living', motion: true });
    assert.equal(desktop.dataset.sky, 'living');
    assert.equal(desktop.querySelector('.as-sky').hidden, false);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('index.js does not mutate --an-drift on #desktop root and uses isolated rAF drift layer', async () => {
  const indexSrc = await readFile(new URL('../web/anniversary/index.js', import.meta.url), 'utf8');
  assert.doesNotMatch(indexSrc, /--an-drift/, 'must never set --an-drift on #desktop root');
  assert.match(indexSrc, /an-orbit-layer/, 'creates isolated .an-orbit-layer');
  assert.match(indexSrc, /an-orbit-drift/, 'creates isolated .an-orbit-drift');
  assert.match(indexSrc, /an-orbit-scene/, 'creates isolated .an-orbit-scene');
  assert.match(indexSrc, /requestAnimationFrame/, 'throttles pointer drift via rAF');
  assert.match(indexSrc, /rasterizeOrbit/, 'pre-rasterizes active orbit wallpaper');
  assert.match(indexSrc, /is-dragging/, 'skips drift updates while dragging windows');
});

test('edition.css and sky.css avoid animated SVG on #desktop::before and unconditional fullscreen filter', async () => {
  const editionCss = await readFile(new URL('../web/anniversary/edition.css', import.meta.url), 'utf8');
  const skyCss = await readFile(new URL('../web/styles/themes/astrasky/sky.css', import.meta.url), 'utf8');
  const desktopCss = await readFile(new URL('../web/styles/base/desktop.css', import.meta.url), 'utf8');

  assert.doesNotMatch(editionCss, /#desktop\.an-live::before/, 'must not animate SVG directly on #desktop::before');
  assert.doesNotMatch(editionCss, /--an-drift/, 'must not rely on root --an-drift custom property');
  assert.match(
    editionCss,
    /#desktop\.an-live \.an-orbit-layer\[data-raster='true'\] \.an-orbit-scene/,
    'only animates pre-rasterized orbit scene',
  );
  assert.match(editionCss, /\.is-dragging/, 'pauses orbit animation while dragging windows');
  assert.match(editionCss, /\.is-resizing/, 'pauses orbit animation while resizing windows');
  assert.match(editionCss, /\[data-wall-filter='true'\] \.an-orbit-layer/, 'only applies filter when non-neutral');
  assert.match(editionCss, /\[data-wallpaper\^='orbit'\].*\.as-sky/, 'hides .as-sky on orbit wallpapers');

  // sky.css must gate base wallpaper filter behind data-wall-filter="true"
  const baseBeforeMatch = skyCss.match(/#desktop::before\s*\{[^}]*\}/);
  assert.ok(baseBeforeMatch, '#desktop::before rule present in sky.css');
  assert.doesNotMatch(baseBeforeMatch[0], /\bfilter\s*:/, '#desktop::before must not unconditionally set filter');
  assert.match(
    skyCss,
    /#desktop\[data-wall-filter="true"\]::before\s*\{[^}]*filter:/,
    'filter is applied only when data-wall-filter="true"',
  );
  assert.match(desktopCss, /#desktop::before\s*\{[^}]*contain:\s*strict/, '#desktop::before uses strict containment');
});
