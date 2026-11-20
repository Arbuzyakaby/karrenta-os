# KarrentaOS / AstraSky

## Version 5.0 design contract — AstraSky

Sky instead of water. Light theme is a daytime sky: azure #DBE7FF to peach horizon, ink #10183A, muted #5B6488, default accent astra blue #4C6FFF, with cyan #2EC5E6, violet #8B6BFF, rose #FF6FA3 and sun #FFB547 as supporting hues. The dark theme is a night sky #070B1F with stars, aurora and nebula colours. Manrope for the interface, Unbounded (light weights) for clocks, page titles and large numerals.

Material «aether» (web/styles/astrasky/materials.css): light frosted glass with a thin luminous rim (inset 1px white highlight) and a soft shadow cast from the sky above. No ceramic relief, no light-angle shadows. Cards are flat clouds on a hairline; fields are hairline wells that glow with the accent on focus. The SkeuoMint token names are kept and remapped in web/styles/astrasky/tokens.css, so older structural layers inherit the new palette.

The living sky (web/system/sky.js + styles/astrasky/sky.css) is a single layer behind the windows: twinkling stars at night (optionally by day), drifting clouds by day, an aurora in the dark theme and an occasional shooting star. Everything animates only transform and opacity, and stops with «Animations off», reduced motion or the power saver.

Icons are drawn from scratch in web/ui/icons.js: a 24-grid line set (1.6 stroke, round caps), colour app icons on a 64-unit superellipse with their own gradient and gloss, and file, folder and drive art for the Explorer.

Explorer follows Windows 11: tabs, back/forward/up/refresh, breadcrumb address bar, command bar, navigation tree, Home, Gallery and This PC, eight views, grouping, details and preview panes, Windows 11 context menu, properties, inline rename, clipboard, undo, marquee selection and Windows keyboard shortcuts.

Settings are built from the registry (web/core/settings-schema.js): every row has an icon, a label, a hint and a control chosen by type; search finds individual settings. Phones get a status bar, a home screen grid and a four-app Dock.

---

# Version 4 (SkeuoMint), kept for history

## Version 4.0 design contract — SkeuoMint

Neo-skeuomorphism in mint: soft ceramic holds the form, water replaces glass. Palette: mint #9ED9C3, foam #F2FBF7, sea #4FB8B0, ink #15312B, muted #557870, default accent #2FA58A; the dark theme is night water #0E1D1B with bioluminescent mint. Onest for clocks, headings and large numerals; Segoe UI Variable for compact controls.

Materials (web/styles/skeuomint/materials.css): ceramic — matte raised surfaces with fine noise and a highlight from the light source; well — inset fields, tracks and groups; water — translucent depth with a bright meniscus on top, a darker bottom and slow caustics; drop — buttons, badges and window controls. Every shadow is computed from the light angle (Settings → Material) and the relief depth, so all surfaces agree about where the light is.

Water is stylized by default (highlights, caustics, press ripples, splashes). «Living water» adds a real SVG displacement backdrop under the Dock, the corner drop, popups and the active window title (Chromium only, silent fallback). «Calm» stops all water motion. Reduced transparency and reduced motion override everything.

There is no top bar. The clock, search, status, notifications and a quick question to the agent live in the Dock tray or in a water drop in a chosen screen corner; the system menu opens from the launcher, the drop and the Control Center. The current app name moved into the window title, whose app glyph opens the window menu (snap halves and quarters, minimize others, new window, close). Hot corners run a chosen action.

Motion is physical and short: windows emerge from a drop and evaporate when closed, minimize as a genie into the Dock icon with a splash, maximize and snap with a spring FLIP; the Dock magnifies like a lens; toggles fill like a tube of water; sliders show a liquid level that always ends under the thumb. Durations scale with «Animation speed», springs with «Springiness». Shaking a window by its title minimizes all others; shaking again brings them back.

Layout: one settings registry (web/core/settings-schema.js) defines every setting, its range, section and agent access. Container size governs app layouts; each window also carries data-span (xs–xl) from a ResizeObserver. The work area starts at the top edge and reserves only the Dock side; a «smart» Dock hides only while a window covers it.

---

# Version 3 (SB Glass), kept for history

## Version 3 design contract

Keep sage #7e9690, fog #e9eee7, chalk #f8f9f3, ink #293d38, copper #b4764f and muted ink #718079. Use Segoe UI Variable for compact application controls and Georgia only for the desktop clock and small Karrenta marks. Window chrome stays quiet; content determines each layout.

Browser: persistent library navigation, compact tabs and address bar, a left-aligned start page with one search action. Calendar: month/week/day board beside an editable agenda, stacked in narrow windows. Agent: chats beside conversation, file attachments beside the composer, expandable action results and inline approvals. Settings expose the three access modes with precise behavioral descriptions.

Use 8px controls, 10–13px grouped surfaces and the user's existing window radius. Every application needs empty/error/loading states and keyboard focus. Container size governs application layouts; Dock geometry governs the whole workspace. Avoid oversized cards and decorative animations. Motion follows user actions and respects reduced motion.

An interactive fictional desktop, in Russian. The primary action is opening apps and working in overlapping, movable windows. No external reference was supplied; this direction is based on the requested material, sand-blasted glass.

Palette: sage #7e9690, fog #e9eee7, chalk #f8f9f3, ink #293d38, copper #b4764f, muted ink #718079.

Typography: Segoe UI Variable / Segoe UI for compact, readable controls; Georgia for the large desktop clock. Left-aligned application content. Dense desktop chrome contrasts with a spacious file browser. One sculptural frosted-glass loop supplies the visual focus.

Layout: top menu bar, left desktop shortcuts, central file browser, offset note window, bottom centered dock. Small screens use maximized single-window layouts and horizontally scrolling docks. Keep all window controls reachable, preserve focus indicators, honor reduced motion.

Material contract: grain, translucent pale surfaces, blurred wallpaper, narrow illuminated edges, restrained diffused shadows. Different radii for desktop icons, dock, and window frames. Reject neon colors, shiny liquid-glass refraction, giant app cards, and marketing hero layouts.

Behavior: open/close/minimize/maximize/drag/resize windows; application launcher, search, notifications, context menus, persisted virtual files and notes, browser tabs and history, settings, calculator, terminal, gallery, calendar, music, recycle bin, and lock screen. External browsing opens a real browser tab because arbitrary sites may disallow framing.

## Version 2.0 additions

The central glass sculpture remains the identifying visual. Customization changes material density and edges without scaling the window's rendered text. Text size is applied to font metrics, and the wallpaper alone receives blur and color filters. User accents compute a readable foreground and hover color.

Settings now separate appearance, desktop, dock, and accessibility. Preserve the user's saved data and visual preferences when migrating. Own styles contain only appearance fields; import cannot replace profile names, volume, files or notes. Four material palettes give useful starting points, while custom accent, type, dock, shortcuts and clock controls allow personal arrangements.

New applications are tasks, focus, painting, and Windows integration. Three workspaces and snapping provide actual organization. Motion answers opening, closing, minimizing and workspace changes; no window-wide scale animation or ancestor brightness filter. Reduced motion overrides animation preferences.

The online browser routes Google and other external pages to a native browser tab; an embedded preview is optional for non-Google sites. Native Windows operations are implemented in a loopback-only local companion, with same-origin checks, per-run authentication, a dedicated shared folder, and four fixed application actions.

3.7.1: The Windows bridge follows HarmonyOS: a large left-aligned title, a 3D sphere of about a thousand dots (Fibonacci lattice, slow rotation, breathing waves, depth-sized dots, cyan to brand blue #0A59F7 to violet), drives as round cards in two columns beside it with a usage ring and their own glyphs, round quick actions and grouped cards below. It has full light and dark palettes through CSS variables. Whatever is dropped on the sphere crosses to the other side, and the mini sphere at the screen edge accepts the same drops when the window is away. One desktop replaces three; Notes and Files may have several windows, each with its own note or folder, while the Dock keeps one icon per app with a dot per window. Interface scale works like Windows display scaling: CSS zoom on the desktop, with every pointer and rectangle converted through one module so windows follow the cursor exactly.
