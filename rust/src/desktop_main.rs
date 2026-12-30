#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use karrenta_server::{
    agent::AgentState,
    bridge::BridgeState,
    build_app_with_security,
    desktop::{win32_native, DesktopCommand, DesktopState},
    security::SecurityState,
};
use serde_json::json;
use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::{Fullscreen, Icon as WindowIcon, WindowBuilder},
};
#[cfg(windows)]
use tao::platform::windows::WindowExtWindows;
use tokio::{net::TcpListener, sync::mpsc};
use tray_icon::{
    menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    Icon as TrayIconImage, MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent,
};
use wry::WebViewBuilder;
#[cfg(windows)]
use wry::WebViewBuilderExtWindows;

#[derive(Debug)]
enum UserEvent {
    Command(DesktopCommand),
    TrayMenu(String),
    TrayClick,
    HotKey(i32),
}

fn load_dotenv(path: &Path) {
    let Ok(content) = std::fs::read_to_string(path) else {
        return;
    };
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let line = line.strip_prefix("export ").unwrap_or(line);
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let key = k.trim();
        if key.is_empty() || std::env::var_os(key).is_some() {
            continue;
        }
        let mut val = v.trim();
        if (val.starts_with('"') && val.ends_with('"') && val.len() >= 2)
            || (val.starts_with('\'') && val.ends_with('\'') && val.len() >= 2)
        {
            val = &val[1..val.len() - 1];
        }
        std::env::set_var(key, val);
    }
}

fn find_project_root() -> PathBuf {
    if let Ok(root) = std::env::var("KARRENTA_ROOT") {
        let p = PathBuf::from(root);
        if p.join("web").is_dir() {
            return p;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().skip(1) {
            if ancestor.join("web").is_dir() {
                return ancestor.to_path_buf();
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        if cwd.join("web").is_dir() {
            return cwd;
        }
        if let Some(parent) = cwd.parent() {
            if parent.join("web").is_dir() {
                return parent.to_path_buf();
            }
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
}

fn read_version(root: &Path) -> String {
    let pkg = root.join("package.json");
    if let Ok(raw) = std::fs::read_to_string(pkg) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(ver) = v.get("version").and_then(|s| s.as_str()) {
                return ver.to_string();
            }
        }
    }
    env!("CARGO_PKG_VERSION").to_string()
}

fn webview_data_dir(root: &Path) -> PathBuf {
    if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
        let dir = PathBuf::from(local_app).join("KarrentaOS").join("WebView2");
        if std::fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
    }
    let fallback = root.join(".karrenta-webview");
    let _ = std::fs::create_dir_all(&fallback);
    fallback
}

fn main() {
    let root = find_project_root();
    load_dotenv(&root.join(".env"));
    let version = read_version(&root);
    let window_title = format!("KarrentaOS {version} — How Welcome is Your Love");

    if !win32_native::acquire_single_instance(&window_title) {
        return;
    }

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let (cmd_tx, mut cmd_rx) = mpsc::unbounded_channel::<DesktopCommand>();
    let desktop_state = DesktopState::new_native(version.clone(), root.clone(), cmd_tx);

    // Start the in-process Rust Axum server + Win32 Clipboard Watcher on a background thread.
    let (port_tx, port_rx) = std::sync::mpsc::channel::<Result<(u16, String), String>>();
    let server_root = root.clone();
    let server_version = version.clone();
    let server_desktop = Arc::clone(&desktop_state);
    let server_proxy = proxy.clone();

    std::thread::spawn(move || {
        let rt = match tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
        {
            Ok(rt) => rt,
            Err(err) => {
                let _ = port_tx.send(Err(format!("Tokio runtime error: {err}")));
                return;
            }
        };

        rt.block_on(async move {
            let preferred_port: u16 = std::env::var("PORT")
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or(4173);

            let listener = match TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], preferred_port))).await {
                Ok(l) => l,
                Err(_) => match TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).await {
                    Ok(l) => l,
                    Err(err) => {
                        let _ = port_tx.send(Err(format!("Bind error: {err}")));
                        return;
                    }
                },
            };

            let bound_port = listener.local_addr().map(|a| a.port()).unwrap_or(preferred_port);
            let web_root = server_root.join("web");
            let shared_folder = server_root.join("Karrenta Shared");
            let bridge = BridgeState::new(shared_folder, bound_port, server_version);
            let agent = AgentState::new(bound_port, std::env::var("OPENROUTER_API_KEY").ok());
            let security = SecurityState::new(bound_port, true);
            let session_token = security.session_token.clone();
            let app = build_app_with_security(
                web_root,
                server_root,
                bridge,
                agent,
                Arc::clone(&server_desktop),
                security,
            );

            // Forward HTTP DesktopCommands to the GUI event loop.
            let forward_proxy = server_proxy.clone();
            tokio::spawn(async move {
                while let Some(cmd) = cmd_rx.recv().await {
                    let _ = forward_proxy.send_event(UserEvent::Command(cmd));
                }
            });

            // Background Win32 clipboard sequence watcher -> Live Clipboard Shelf.
            let clip_desktop = Arc::clone(&server_desktop);
            tokio::spawn(async move {
                let mut last_seq = win32_native::clipboard_sequence_number();
                let mut ticker = tokio::time::interval(Duration::from_millis(350));
                loop {
                    ticker.tick().await;
                    let enabled = clip_desktop.config.read().await.clipboard_watch;
                    if !enabled {
                        last_seq = win32_native::clipboard_sequence_number();
                        continue;
                    }
                    let seq = win32_native::clipboard_sequence_number();
                    if seq != last_seq && seq != 0 {
                        last_seq = seq;
                        if let Ok(text) = karrenta_server::bridge::win32::get_clipboard_text() {
                            if !text.trim().is_empty() {
                                let _ = clip_desktop.push_clipboard_text(text).await;
                            }
                        }
                    }
                }
            });

            let _ = port_tx.send(Ok((bound_port, session_token)));
            let _ = axum::serve(listener, app).await;
        });
    });

    let (bound_port, session_token) = match port_rx.recv_timeout(Duration::from_secs(10)) {
        Ok(Ok(pair)) => pair,
        Ok(Err(err)) => {
            eprintln!("KarrentaOS server failed: {err}");
            return;
        }
        Err(_) => {
            eprintln!("KarrentaOS server startup timed out");
            return;
        }
    };

    // Build Mosaic 7.0 K window icon.
    let icon_rgba = win32_native::generate_mosaic_icon_rgba(64);
    let win_icon = WindowIcon::from_rgba(icon_rgba, 64, 64).ok();

    let window = WindowBuilder::new()
        .with_title(&window_title)
        .with_inner_size(LogicalSize::new(1366.0, 840.0))
        .with_min_inner_size(LogicalSize::new(900.0, 600.0))
        .with_window_icon(win_icon)
        .build(&event_loop)
        .expect("Failed to create KarrentaOS window");

    #[cfg(windows)]
    let hwnd_raw: isize = window.hwnd();
    #[cfg(not(windows))]
    let hwnd_raw: isize = 0;

    win32_native::apply_dwm_theme(hwnd_raw, false, true);

    let url = format!("http://127.0.0.1:{bound_port}/");
    let init_script = format!(
        r#"(function() {{
  const __tok = {tok};
  const __origin = "http://127.0.0.1:{port}";
  const __origFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {{
    try {{
      const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
      const resolved = new URL(urlStr, window.location.href);
      if (resolved.origin === __origin || resolved.origin === window.location.origin) {{
        const nextInit = Object.assign({{}}, init || {{}});
        const hdrs = new Headers(nextInit.headers || (input instanceof Request ? input.headers : undefined));
        if (!hdrs.has('X-Karrenta-Token')) hdrs.set('X-Karrenta-Token', __tok);
        nextInit.headers = hdrs;
        return __origFetch(input, nextInit);
      }}
    }} catch (_) {{}}
    return __origFetch(input, init);
  }};
  Object.defineProperty(window, '__KARRENTA_DESKTOP__', {{
    value: Object.freeze({{
      native: true,
      embedded: true,
      version: {ver},
      codename: 'How Welcome is Your Love',
      codenameRu: 'How Welcome is Your Love',
      studio: 'Karrenta Nova Studios',
      platform: 'windows',
      port: {port},
      security: 'maximum'
    }}),
    writable: false,
    configurable: false
  }});
  // Bind HttpOnly SameSite=Strict session cookie for EventSource & <img> previews.
  window.__KARRENTA_SESSION_READY__ = __origFetch('/system/security/session', {{
    method: 'POST',
    headers: {{ 'X-Karrenta-Token': __tok }}
  }}).catch(function() {{}});

  // Native EXE mode: eliminate browser/web UI artifacts immediately.
  try {{
    if (document.documentElement) {{
      document.documentElement.classList.add('kos-exe-mode');
    }}
  }} catch (_) {{}}

  function __purgeWebBanner() {{
    try {{
      if (document.documentElement) {{
        document.documentElement.classList.add('kos-exe-mode');
      }}
      const banner = document.getElementById('web-sunset-banner');
      if (banner) banner.remove();
    }} catch (_) {{}}
  }}
  if (document.readyState === 'loading') {{
    document.addEventListener('DOMContentLoaded', __purgeWebBanner, {{ once: true }});
  }} else {{
    __purgeWebBanner();
  }}
  try {{
    const __obs = new MutationObserver(function() {{
      const banner = document.getElementById('web-sunset-banner');
      if (banner) banner.remove();
    }});
    __obs.observe(document.documentElement || document, {{ childList: true, subtree: true }});
  }} catch (_) {{}}

  // Block browser-only keyboard shortcuts (reload, print, view-source, save, find, history nav, zoom).
  window.addEventListener('keydown', function(e) {{
    const key = e.key || '';
    const low = key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    const alt = e.altKey;
    if (ctrl && low === 's') {{
      e.preventDefault();
      return;
    }}
    if (
      key === 'F5' ||
      key === 'F3' ||
      key === 'F7' ||
      (ctrl && (low === 'r' || low === 'p' || low === 'u')) ||
      (ctrl && (key === '+' || key === '=' || key === '-' || key === '_' || key === '0')) ||
      (alt && (key === 'ArrowLeft' || key === 'ArrowRight'))
    ) {{
      e.preventDefault();
      e.stopPropagation();
    }}
  }}, true);

  // Block Ctrl+Wheel browser zoom.
  window.addEventListener('wheel', function(e) {{
    if (e.ctrlKey || e.metaKey) {{
      e.preventDefault();
    }}
  }}, {{ passive: false }});

  // Suppress native browser context menu outside editable fields (while letting KOS handlers run).
  document.addEventListener('contextmenu', function(e) {{
    if (e.defaultPrevented) return;
    const t = e.target;
    const editable = t && (
      t.tagName === 'INPUT' ||
      t.tagName === 'TEXTAREA' ||
      t.isContentEditable ||
      (typeof t.closest === 'function' && t.closest('input, textarea, [contenteditable="true"], [contenteditable=""]'))
    );
    if (!editable) {{
      e.preventDefault();
    }}
  }});

  // Prevent accidental browser file drag-and-drop navigation unless handled by KOS.
  window.addEventListener('dragover', function(e) {{
    if (!e.defaultPrevented) e.preventDefault();
  }});
  window.addEventListener('drop', function(e) {{
    if (!e.defaultPrevented) e.preventDefault();
  }});
}})();"#,
        tok = serde_json::to_string(&session_token).unwrap_or_else(|_| "\"\"".to_string()),
        ver = serde_json::to_string(&version).unwrap_or_else(|_| "\"7.8.0\"".to_string()),
        port = bound_port
    );

    let allowed_prefix = format!("http://127.0.0.1:{bound_port}/");
    let allowed_exact = format!("http://127.0.0.1:{bound_port}");
    let mut web_ctx = wry::WebContext::new(Some(webview_data_dir(&root)));
    let builder = WebViewBuilder::new_with_web_context(&mut web_ctx)
        .with_url(&url)
        .with_initialization_script(&init_script)
        .with_devtools(cfg!(debug_assertions))
        .with_navigation_handler(move |nav_url| {
            nav_url == allowed_exact
                || nav_url.starts_with(&allowed_prefix)
                || nav_url == "about:blank"
        });
    #[cfg(windows)]
    let builder = builder.with_browser_accelerator_keys(false);
    let _webview = builder
        .build(&window)
        .expect("Failed to initialize WebView2");

    // Windows System Tray + Context Menu.
    let tray_menu = Menu::new();
    let item_toggle = MenuItem::with_id("toggle", "Показать / Скрыть (Ctrl+Alt+K)", true, None);
    let item_spotlight = MenuItem::with_id("spotlight", "Быстрый поиск (Ctrl+Alt+Space)", true, None);
    let item_snap = MenuItem::with_id("snap", "Снимок экрана Windows", true, None);
    let item_topmost = CheckMenuItem::with_id("topmost", "Поверх всех окон", true, false, None);
    let item_fullscreen = CheckMenuItem::with_id("fullscreen", "Полный экран (F11)", true, false, None);
    let item_autostart = CheckMenuItem::with_id(
        "autostart",
        "Запускать с Windows",
        true,
        win32_native::is_autostart_enabled(),
        None,
    );
    let item_quit = MenuItem::with_id("quit", "Выход из KarrentaOS", true, None);

    let _ = tray_menu.append_items(&[
        &item_toggle,
        &item_spotlight,
        &item_snap,
        &PredefinedMenuItem::separator(),
        &item_topmost,
        &item_fullscreen,
        &item_autostart,
        &PredefinedMenuItem::separator(),
        &item_quit,
    ]);

    let tray_rgba = win32_native::generate_mosaic_icon_rgba(32);
    let tray_icon_img = TrayIconImage::from_rgba(tray_rgba, 32, 32).ok();
    let _tray = tray_icon_img.and_then(|img| {
        TrayIconBuilder::new()
            .with_menu(Box::new(tray_menu))
            .with_tooltip(format!("KarrentaOS {version} — How Welcome is Your Love · Karrenta Nova Studios"))
            .with_icon(img)
            .build()
            .ok()
    });

    // Forward tray menu and icon events into tao event loop.
    let menu_proxy = proxy.clone();
    MenuEvent::set_event_handler(Some(Arc::new(move |ev: MenuEvent| {
        let _ = menu_proxy.send_event(UserEvent::TrayMenu(ev.id.0));
    })));

    let tray_proxy = proxy.clone();
    TrayIconEvent::set_event_handler(Some(move |ev: TrayIconEvent| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = ev
        {
            let _ = tray_proxy.send_event(UserEvent::TrayClick);
        }
    }));

    // Register Global Hotkeys via native Win32 RegisterHotKey:
    // Ctrl+Alt+K (toggle) and Ctrl+Alt+Space (spotlight).
    let hk_proxy = proxy.clone();
    win32_native::spawn_global_hotkey_listener(move |id| {
        let _ = hk_proxy.send_event(UserEvent::HotKey(id));
    });

    let mut minimize_to_tray = true;
    let mut is_fullscreen = false;
    let mut is_topmost = false;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        let show_and_focus = |w: &tao::window::Window| {
            w.set_visible(true);
            w.set_minimized(false);
            w.set_focus();
        };

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if minimize_to_tray {
                    window.set_visible(false);
                } else {
                    *control_flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(UserEvent::TrayClick) => {
                if window.is_visible() && !window.is_minimized() {
                    window.set_visible(false);
                } else {
                    show_and_focus(&window);
                }
            }
            Event::UserEvent(UserEvent::HotKey(id)) => {
                if id == win32_native::HOTKEY_TOGGLE_WINDOW {
                    if window.is_visible() && !window.is_minimized() && window.is_focused() {
                        window.set_visible(false);
                    } else {
                        show_and_focus(&window);
                    }
                } else if id == win32_native::HOTKEY_SPOTLIGHT {
                    show_and_focus(&window);
                    desktop_state.emit_event("hotkey", json!({ "action": "spotlight" }));
                }
            }
            Event::UserEvent(UserEvent::TrayMenu(id)) => match id.as_str() {
                "toggle" => {
                    if window.is_visible() && !window.is_minimized() {
                        window.set_visible(false);
                    } else {
                        show_and_focus(&window);
                    }
                }
                "spotlight" => {
                    show_and_focus(&window);
                    desktop_state.emit_event("hotkey", json!({ "action": "spotlight" }));
                }
                "snap" => {
                    desktop_state.emit_event("tray", json!({ "action": "screenshot" }));
                }
                "topmost" => {
                    is_topmost = !is_topmost;
                    window.set_always_on_top(is_topmost);
                    item_topmost.set_checked(is_topmost);
                    if let Ok(mut cfg) = desktop_state.config.try_write() {
                        cfg.always_on_top = is_topmost;
                    }
                    desktop_state.emit_event("topmost", json!({ "alwaysOnTop": is_topmost }));
                }
                "fullscreen" => {
                    is_fullscreen = !is_fullscreen;
                    window.set_fullscreen(if is_fullscreen {
                        Some(Fullscreen::Borderless(None))
                    } else {
                        None
                    });
                    item_fullscreen.set_checked(is_fullscreen);
                    if let Ok(mut cfg) = desktop_state.config.try_write() {
                        cfg.fullscreen = is_fullscreen;
                    }
                    desktop_state.emit_event("fullscreen", json!({ "fullscreen": is_fullscreen }));
                }
                "autostart" => {
                    let target = !win32_native::is_autostart_enabled();
                    if let Ok(enabled) = win32_native::set_autostart_enabled(target) {
                        item_autostart.set_checked(enabled);
                        if let Ok(mut cfg) = desktop_state.config.try_write() {
                            cfg.autostart = enabled;
                        }
                        desktop_state.emit_event("autostart", json!({ "enabled": enabled }));
                    }
                }
                "quit" => {
                    *control_flow = ControlFlow::Exit;
                }
                _ => {}
            },
            Event::UserEvent(UserEvent::Command(cmd)) => match cmd {
                DesktopCommand::SetAlwaysOnTop(v) => {
                    is_topmost = v;
                    window.set_always_on_top(v);
                    item_topmost.set_checked(v);
                }
                DesktopCommand::SetFullscreen(v) => {
                    is_fullscreen = v;
                    window.set_fullscreen(if v {
                        Some(Fullscreen::Borderless(None))
                    } else {
                        None
                    });
                    item_fullscreen.set_checked(v);
                }
                DesktopCommand::SetOpacity(pct) => {
                    win32_native::apply_window_opacity(hwnd_raw, pct);
                }
                DesktopCommand::SetDwmTheme { dark, red_border } => {
                    win32_native::apply_dwm_theme(hwnd_raw, dark, red_border);
                }
                DesktopCommand::SetMinimizeToTray(v) => {
                    minimize_to_tray = v;
                }
                DesktopCommand::ShowWindow => {
                    show_and_focus(&window);
                }
                DesktopCommand::HideWindow => {
                    window.set_visible(false);
                }
                DesktopCommand::ToggleWindow => {
                    if window.is_visible() && !window.is_minimized() {
                        window.set_visible(false);
                    } else {
                        show_and_focus(&window);
                    }
                }
                DesktopCommand::Quit => {
                    *control_flow = ControlFlow::Exit;
                }
            },
            _ => {}
        }
    });
}
