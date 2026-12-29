//! Native Win32 helpers exclusively for KarrentaOS 7.2 Desktop (Windows).
//!
//! Covers:
//! - DWM titlebar & border theming (Mosaic Light / Zune Obsidian + Signal Red border)
//! - Native window opacity (`WS_EX_LAYERED` + `SetLayeredWindowAttributes`)
//! - Real Windows power/battery telemetry (`GetSystemPowerStatus`)
//! - Windows Registry autostart (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`)
//! - Native GDI screen capture (`BitBlt` → PNG bytes)
//! - Clipboard sequence counter (`GetClipboardSequenceNumber`)
//! - Single-instance mutex + window activation
//! - Programmatic Mosaic 7.0 K RGBA icon generator (for Window & System Tray)

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerStatus {
    pub on_ac: bool,
    pub has_battery: bool,
    pub charging: bool,
    pub battery_percent: Option<u8>,
    pub battery_life_seconds: Option<u32>,
    pub saver_mode: bool,
    pub source: &'static str,
}

impl Default for PowerStatus {
    fn default() -> Self {
        Self {
            on_ac: true,
            has_battery: false,
            charging: false,
            battery_percent: None,
            battery_life_seconds: None,
            saver_mode: false,
            source: "unavailable",
        }
    }
}

#[derive(Debug, Clone)]
pub struct ScreenCapture {
    pub png_bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

/// Generates a crisp RGBA icon matching KarrentaOS 7.0 Mosaic logo (favicon.svg):
/// `#0A0A0A` square, white geometric `K`, `#EF4444` signal-red top-right square.
pub fn generate_mosaic_icon_rgba(size: u32) -> Vec<u8> {
    let mut rgba = vec![0u8; (size * size * 4) as usize];
    let s = size as f32;
    for y in 0..size {
        for x in 0..size {
            // Normalize to 64x64 coordinate space (same as web/favicon.svg)
            let fx = (x as f32 + 0.5) * 64.0 / s;
            let fy = (y as f32 + 0.5) * 64.0 / s;

            // Default background: #0A0A0A
            let mut color = [10u8, 10u8, 10u8, 255u8];

            // Signal-red square: rect x=48 y=14 width=8 height=8 (#EF4444)
            if (48.0..=56.0).contains(&fx) && (14.0..=22.0).contains(&fy) {
                color = [239, 68, 68, 255];
            } else if (15.0..=23.0).contains(&fx) && (14.0..=50.0).contains(&fy) {
                // Left vertical stem of K
                color = [250, 250, 250, 255];
            } else if (14.0..=50.0).contains(&fy) {
                // Upper diagonal arm of K: from (26, 32) to (41..50, 14)
                if fy <= 32.0 {
                    let t = (32.0 - fy) / 18.0; // 0 at y=32, 1 at y=14
                    let left_x = 26.0 + t * 15.0;
                    let right_x = 34.5 + t * 15.5;
                    if fx >= left_x && fx <= right_x {
                        color = [250, 250, 250, 255];
                    }
                } else {
                    // Lower diagonal leg of K: from (26..35.5, 32) to (42.3..51.5, 50)
                    let t = (fy - 32.0) / 18.0; // 0 at y=32, 1 at y=50
                    let left_x = 26.0 + t * 16.3;
                    let right_x = 35.5 + t * 16.0;
                    if fx >= left_x && fx <= right_x {
                        color = [250, 250, 250, 255];
                    }
                }
            }

            let idx = ((y * size + x) * 4) as usize;
            rgba[idx..idx + 4].copy_from_slice(&color);
        }
    }
    rgba
}

/// Real Windows battery / AC power status via `GetSystemPowerStatus`.
#[cfg(windows)]
pub fn get_power_status() -> PowerStatus {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    let mut st = SYSTEM_POWER_STATUS {
        ACLineStatus: 255,
        BatteryFlag: 255,
        BatteryLifePercent: 255,
        SystemStatusFlag: 0,
        BatteryLifeTime: u32::MAX,
        BatteryFullLifeTime: u32::MAX,
    };
    let ok = unsafe { GetSystemPowerStatus(&mut st) };
    if ok == 0 {
        return PowerStatus::default();
    }
    let has_battery = (st.BatteryFlag & 128) == 0 && st.BatteryFlag != 255;
    let charging = (st.BatteryFlag & 8) != 0;
    let on_ac = st.ACLineStatus == 1 || (!has_battery && st.ACLineStatus != 0);
    let battery_percent = if has_battery && st.BatteryLifePercent <= 100 {
        Some(st.BatteryLifePercent)
    } else {
        None
    };
    let battery_life_seconds = if has_battery && st.BatteryLifeTime != u32::MAX {
        Some(st.BatteryLifeTime)
    } else {
        None
    };
    PowerStatus {
        on_ac,
        has_battery,
        charging,
        battery_percent,
        battery_life_seconds,
        saver_mode: st.SystemStatusFlag == 1,
        source: "win32",
    }
}

#[cfg(not(windows))]
pub fn get_power_status() -> PowerStatus {
    PowerStatus::default()
}

/// Returns the current Win32 clipboard sequence number (changes on every copy in any Windows app).
#[cfg(windows)]
pub fn clipboard_sequence_number() -> u32 {
    use windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber;
    unsafe { GetClipboardSequenceNumber() }
}

#[cfg(not(windows))]
pub fn clipboard_sequence_number() -> u32 {
    0
}

/// Applies Windows 11 DWM immersive dark mode, caption color, text color, and Mosaic border color.
#[cfg(windows)]
pub fn apply_dwm_theme(hwnd: isize, dark: bool, red_border: bool) {
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;

    const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_CAPTION_COLOR: u32 = 35;
    const DWMWA_TEXT_COLOR: u32 = 36;

    let hwnd_ptr = hwnd as windows_sys::Win32::Foundation::HWND;
    let dark_val: i32 = if dark { 1 } else { 0 };
    // COLORREF is 0x00BBGGRR
    let caption_color: u32 = if dark { 0x000A0A0A } else { 0x00FAFAFA };
    let text_color: u32 = if dark { 0x00FAFAFA } else { 0x000A0A0A };
    let border_color: u32 = if red_border {
        0x004444EF // #EF4444
    } else if dark {
        0x00262626
    } else {
        0x000A0A0A
    };

    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_val as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_CAPTION_COLOR,
            &caption_color as *const u32 as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_TEXT_COLOR,
            &text_color as *const u32 as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd_ptr,
            DWMWA_BORDER_COLOR,
            &border_color as *const u32 as *const _,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

#[cfg(not(windows))]
pub fn apply_dwm_theme(_hwnd: isize, _dark: bool, _red_border: bool) {}

/// Sets native Windows window opacity (percent clamped to 45..=100).
#[cfg(windows)]
pub fn apply_window_opacity(hwnd: isize, opacity_pct: u8) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, GWL_EXSTYLE, LWA_ALPHA,
        WS_EX_LAYERED,
    };

    let pct = opacity_pct.clamp(45, 100);
    let hwnd_ptr = hwnd as windows_sys::Win32::Foundation::HWND;
    unsafe {
        let ex = GetWindowLongW(hwnd_ptr, GWL_EXSTYLE);
        if pct >= 100 {
            if (ex & (WS_EX_LAYERED as i32)) != 0 {
                let _ = SetLayeredWindowAttributes(hwnd_ptr, 0, 255, LWA_ALPHA);
                SetWindowLongW(hwnd_ptr, GWL_EXSTYLE, ex & !(WS_EX_LAYERED as i32));
            }
        } else {
            if (ex & (WS_EX_LAYERED as i32)) == 0 {
                SetWindowLongW(hwnd_ptr, GWL_EXSTYLE, ex | (WS_EX_LAYERED as i32));
            }
            let alpha = ((pct as u32 * 255) / 100) as u8;
            let _ = SetLayeredWindowAttributes(hwnd_ptr, 0, alpha, LWA_ALPHA);
        }
    }
}

#[cfg(not(windows))]
pub fn apply_window_opacity(_hwnd: isize, _opacity_pct: u8) {}

/// Captures the primary Windows display using native Win32 GDI (`BitBlt`) and encodes to PNG.
#[cfg(windows)]
pub fn capture_primary_screen_png() -> Result<ScreenCapture, String> {
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN,
    };

    unsafe {
        let width = GetSystemMetrics(SM_CXSCREEN);
        let height = GetSystemMetrics(SM_CYSCREEN);
        if width <= 0 || height <= 0 {
            return Err("Не удалось определить разрешение экрана".to_string());
        }
        let hdc_screen = GetDC(std::ptr::null_mut());
        if hdc_screen.is_null() {
            return Err("GetDC вернул null".to_string());
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        if hdc_mem.is_null() {
            ReleaseDC(std::ptr::null_mut(), hdc_screen);
            return Err("CreateCompatibleDC вернул null".to_string());
        }
        let hbm = CreateCompatibleBitmap(hdc_screen, width, height);
        if hbm.is_null() {
            DeleteDC(hdc_mem);
            ReleaseDC(std::ptr::null_mut(), hdc_screen);
            return Err("CreateCompatibleBitmap вернул null".to_string());
        }
        let old = SelectObject(hdc_mem, hbm);
        let blt_ok = BitBlt(hdc_mem, 0, 0, width, height, hdc_screen, 0, 0, SRCCOPY);
        SelectObject(hdc_mem, old);

        if blt_ok == 0 {
            DeleteObject(hbm);
            DeleteDC(hdc_mem);
            ReleaseDC(std::ptr::null_mut(), hdc_screen);
            return Err("BitBlt не смог захватить экран".to_string());
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed()],
        };

        let mut buf = vec![0u8; (width as usize) * (height as usize) * 4];
        let lines = GetDIBits(
            hdc_mem,
            hbm,
            0,
            height as u32,
            buf.as_mut_ptr() as *mut _,
            &mut bmi,
            DIB_RGB_COLORS,
        );

        DeleteObject(hbm);
        DeleteDC(hdc_mem);
        ReleaseDC(std::ptr::null_mut(), hdc_screen);

        if lines == 0 {
            return Err("GetDIBits не вернул пиксели экрана".to_string());
        }

        // Convert BGRA -> RGBA (opaque alpha = 255)
        for px in buf.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }

        let mut png_bytes = Vec::with_capacity((width as usize * height as usize) / 4);
        {
            let mut encoder = png::Encoder::new(&mut png_bytes, width as u32, height as u32);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.set_compression(png::Compression::Fast);
            let mut writer = encoder
                .write_header()
                .map_err(|e| format!("PNG header error: {e}"))?;
            writer
                .write_image_data(&buf)
                .map_err(|e| format!("PNG encode error: {e}"))?;
        }

        Ok(ScreenCapture {
            png_bytes,
            width: width as u32,
            height: height as u32,
        })
    }
}

#[cfg(not(windows))]
pub fn capture_primary_screen_png() -> Result<ScreenCapture, String> {
    Err("Нативный захват экрана доступен только в Windows Desktop".to_string())
}

const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const AUTOSTART_NAME: &str = "KarrentaOS";

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Checks whether KarrentaOS is registered in Windows startup (`HKCU\...\Run`).
#[cfg(windows)]
pub fn is_autostart_enabled() -> bool {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    };

    let subkey = to_wide(RUN_SUBKEY);
    let value_name = to_wide(AUTOSTART_NAME);
    let mut hkey: HKEY = std::ptr::null_mut();
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_READ,
            &mut hkey,
        )
    };
    if status != 0 {
        return false;
    }
    let mut size: u32 = 0;
    let exists = unsafe {
        RegQueryValueExW(
            hkey,
            value_name.as_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut size,
        ) == 0
            && size > 2
    };
    unsafe {
        RegCloseKey(hkey);
    }
    exists
}

#[cfg(not(windows))]
pub fn is_autostart_enabled() -> bool {
    false
}

/// Enables or disables KarrentaOS Windows startup in `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`.
#[cfg(windows)]
pub fn set_autostart_enabled(enabled: bool) -> Result<bool, String> {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_WRITE, REG_SZ,
    };

    let subkey = to_wide(RUN_SUBKEY);
    let value_name = to_wide(AUTOSTART_NAME);
    let mut hkey: HKEY = std::ptr::null_mut();
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_WRITE,
            &mut hkey,
        )
    };
    if status != 0 {
        return Err(format!("Не удалось открыть ветку реестра Run (код {status})"));
    }

    let result = if enabled {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Не удалось определить путь к exe: {e}"))?;
        let cmd = format!("\"{}\"", exe.display());
        let wide = to_wide(&cmd);
        let bytes_len = (wide.len() * 2) as u32;
        let rc = unsafe {
            RegSetValueExW(
                hkey,
                value_name.as_ptr(),
                0,
                REG_SZ,
                wide.as_ptr() as *const u8,
                bytes_len,
            )
        };
        if rc == 0 {
            Ok(true)
        } else {
            Err(format!("Не удалось записать автозапуск в реестр (код {rc})"))
        }
    } else {
        let rc = unsafe { RegDeleteValueW(hkey, value_name.as_ptr()) };
        // ERROR_FILE_NOT_FOUND = 2 is fine when disabling
        if rc == 0 || rc == 2 {
            Ok(false)
        } else {
            Err(format!("Не удалось удалить автозапуск из реестра (код {rc})"))
        }
    };

    unsafe {
        RegCloseKey(hkey);
    }
    result
}

#[cfg(not(windows))]
pub fn set_autostart_enabled(_enabled: bool) -> Result<bool, String> {
    Err("Автозапуск поддерживается только в Windows".to_string())
}

/// Acquires a per-user Windows named mutex to ensure a single KarrentaOS desktop instance.
/// Returns `Ok(true)` if this process is the primary instance, or `Ok(false)` if another instance
/// is already running (in which case it activates the existing KarrentaOS window).
#[cfg(windows)]
pub fn acquire_single_instance(window_title_prefix: &str) -> bool {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS, HANDLE};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(
            lpMutexAttributes: *const std::ffi::c_void,
            bInitialOwner: i32,
            lpName: *const u16,
        ) -> HANDLE;
    }

    let mutex_name = to_wide("Local\\KarrentaOS_Desktop_SingleInstance_7_2");
    unsafe {
        let handle = CreateMutexW(std::ptr::null(), 1, mutex_name.as_ptr());
        if !handle.is_null() && GetLastError() == ERROR_ALREADY_EXISTS {
            let title = to_wide(window_title_prefix);
            let hwnd = FindWindowW(std::ptr::null(), title.as_ptr());
            if !hwnd.is_null() {
                ShowWindow(hwnd, SW_RESTORE);
                SetForegroundWindow(hwnd);
            }
            return false;
        }
        // Intentionally leak the handle so the OS holds the mutex until process exit.
        let _ = handle;
    }
    true
}

#[cfg(not(windows))]
pub fn acquire_single_instance(_window_title_prefix: &str) -> bool {
    true
}

pub const HOTKEY_TOGGLE_WINDOW: i32 = 1;
pub const HOTKEY_SPOTLIGHT: i32 = 2;

/// Spawns a dedicated Win32 message-loop thread that registers global hotkeys:
/// - `Ctrl + Alt + K` (`HOTKEY_TOGGLE_WINDOW`)
/// - `Ctrl + Alt + Space` (`HOTKEY_SPOTLIGHT`)
/// and invokes `on_hotkey(id)` whenever pressed from any Windows application.
#[cfg(windows)]
pub fn spawn_global_hotkey_listener<F>(on_hotkey: F)
where
    F: Fn(i32) + Send + 'static,
{
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, VK_K, VK_SPACE,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    std::thread::spawn(move || unsafe {
        let mods = MOD_CONTROL | MOD_ALT | MOD_NOREPEAT;
        let _ = RegisterHotKey(std::ptr::null_mut(), HOTKEY_TOGGLE_WINDOW, mods, VK_K as u32);
        let _ = RegisterHotKey(std::ptr::null_mut(), HOTKEY_SPOTLIGHT, mods, VK_SPACE as u32);

        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
            if msg.message == WM_HOTKEY {
                on_hotkey(msg.wParam as i32);
            }
        }
    });
}

#[cfg(not(windows))]
pub fn spawn_global_hotkey_listener<F>(_on_hotkey: F)
where
    F: Fn(i32) + Send + 'static,
{
}
