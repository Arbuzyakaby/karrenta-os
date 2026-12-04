# KarrentaOS / AstraSky

## Version 5.0 design contract — AstraSky

Light theme is a daytime sky: azure #DBE7FF to peach horizon, ink #10183A, muted #5B6488, default accent astra blue #4C6FFF, with cyan #2EC5E6, violet #8B6BFF, rose #FF6FA3 and sun #FFB547 as supporting hues. The dark theme is a night sky #070B1F with stars, aurora and nebula colours. Manrope for the interface, Unbounded (light weights) for clocks, page titles and large numerals.

Material «aether» (web/styles/themes/astrasky/materials.css): light frosted glass with a thin luminous rim (inset 1px white highlight) and a soft shadow cast from the sky above. Cards are flat clouds on a hairline; fields are hairline wells that glow with the accent on focus. Shared --kos-* tokens are defined in web/styles/themes/astrasky/tokens.css and read by the base layer.

The living sky (web/system/sky.js + styles/themes/astrasky/sky.css) is a single layer behind the windows: twinkling stars at night (optionally by day), drifting clouds by day, an aurora in the dark theme and an occasional shooting star. Everything animates only transform and opacity, and stops with «Animations off», reduced motion or the power saver.

Icons are drawn from scratch in web/ui/icons.js: a 24-grid line set (1.6 stroke, round caps), colour app icons on a 64-unit superellipse with their own gradient and gloss, and file, folder and drive art for the Explorer.

Explorer follows Windows 11: tabs, back/forward/up/refresh, breadcrumb address bar, command bar, navigation tree, Home, Gallery and This PC, eight views, grouping, details and preview panes, Windows 11 context menu, properties, inline rename, clipboard, undo, marquee selection and Windows keyboard shortcuts.

Settings are built from the registry (web/core/settings-schema.js): every row has an icon, a label, a hint and a control chosen by type; search finds individual settings. Phones get a status bar, a home screen grid and a four-app Dock.

Styles are split into a base and a theme. web/styles/base/ holds only layout: grids, sizes, spacing, positioning, display and overflow. web/styles/themes/astrasky/ holds everything visual: colour tokens (--kos-* shared tokens and --as-* theme tokens), surfaces, borders, shadows, typography, motion and wallpapers. Base files load first, then the theme, so a new theme is a new folder under styles/themes/ that defines the same tokens and surfaces.

## Version 5.2 — adaptive layout

The Dock can sit on any of the four edges (bottom, top, left, right; phones always bottom). The work area is measured from the Dock's real size through a ResizeObserver, ignoring the magnified or dragged state, and every surface reads it: maximized windows, popups (anchored to the Dock on its edge), the launcher, the widget board, desktop shortcuts and toasts. Layout rules for 5.2 live in web/styles/base/adaptive.css, which loads after the other base files.

Windows carry two size classes: data-span by width and data-vspan by height (xs < 380 px, s < 520 px). Apps hide covers, heroes and secondary chrome in short windows, and turn side lists into solid drawers in narrow ones.

Button placement is shared across apps: the sidebar toggle is the first toolbar button, "create" is a plus, popup titles carry the name and a count on the left and one action on the right, dialogs put Cancel before the primary action, and every Settings section ends with "Сбросить раздел".

## Version 5.3 — Album 2.0

The Album lives in web/apps/paint/: engine.js holds pure logic covered by tests (tools, palette, zoom, scanline flood fill, shape geometry, brush dabs and smoothing, a History with step and memory budgets), document.js holds layers as offscreen canvases with pixel, property and whole-document history entries, compositing, transforms, effects and an IndexedDB draft, tools.js runs pointer gestures, view.js renders markup and index.js wires commands, shortcuts, zoom and files. A stroke is drawn into a buffer and committed to its layer on release, so in-stroke opacity never builds up and one stroke is one undo step. Window refreshes morph the DOM in place, so the Album binds listeners once per element (a WeakSet) and only refreshes canvas references on later renders. Layout is in styles/base/paint.css, the AstraSky look in styles/themes/astrasky/paint.css.

## Version 5.4 — Простор (Air)

Spacing comes from one scale in tokens.css: `--kos-space-1…7` are `base + k * var(--air)`, and `--air` is 1 by default, 0 in compact density (the 5.3 spacing) and 1.5 in spacious. Island height is `--kos-island-h`. Nothing in the redrawn apps uses a hard-coded gap.

Toolbars are islands: `.air-island` groups related buttons into a floating glass pill instead of a full-width bar with dividers; `.air-seg` is a segmented switch, `.air-pill` a text button, `.air-round` a round icon button. Display headings use Unbounded at weight 300, `clamp(26px, 4.4cqw, 40px)`.

Redrawn apps keep their state and actions but have new markup with the `air-` prefix: Notes (sheet in the middle of the window, «Чистый лист» zen mode, Esc exits), Calendar (event chips toned by a title hash, side column with the day, a form and the upcoming list), Music (aura from the cover tone, playlist that hides itself below 640 px), Calculator (tape of the last 12 results, memory row), Plans (progress ring, today / later / someday, a folded «Готово»), Focus, Gallery (floating dock and strip), Trash (cards) and About. Explorer, Settings, Terminal and Browser only get the spacing and islands; the Album is untouched.

Empty states share `ui/empty.js` (`skyEmpty`): a small sky with a halo, orbit, clouds and stars around the app glyph. Window content fades in with `.air-rise`, scaled by `--motion-scale`, so reduced motion turns it off. New wallpaper «Высота» (altitude.svg) is a single cumulus cloud in a high sky.

Layout lives in styles/base/air.css, the look in styles/themes/astrasky/air.css; both load last in their layer.

## Version 5.4.1 — Впору (Fit) and Calculator 2.0

- Every app must work from 320 × 300 to full screen. Width rules use the `app-window` container; height rules use the window's `data-vspan` (`xs` < 380 px, `s` < 520 px). App fixes live in `styles/base/fit.css`, loaded last.
- When a window becomes narrower than 600 px (`data-narrow`), `narrowApp()` in `apps/index.js` closes side drawers once (notes list, agent chats, browser sidebar); the user can reopen them.
- Content never scrolls sideways: `.app-content` hides horizontal overflow, toolbars shrink or scroll inside themselves.
- Interface scale supports 50–90 % in addition to 100–200 %; only scales above 100 % are limited by screen size.
- Calculator keys are a grid with `--rows`/`--cols`; rows stretch between 24 and 66 px, so the keypad fills any window height. The history becomes a side column from 700 px wide.
