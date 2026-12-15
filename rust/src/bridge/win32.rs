use crate::bridge::validation::DriveInfo;

/// Перечисление логических дисков через нативный Win32 API (без запуска PowerShell!).
#[cfg(windows)]
pub fn list_drives_native() -> Vec<DriveInfo> {
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
    };

    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;
    const DRIVE_REMOTE: u32 = 4;
    const DRIVE_CDROM: u32 = 5;

    let system_drive = std::env::var("SystemDrive")
        .ok()
        .and_then(|s| s.chars().next())
        .map(|c| c.to_ascii_uppercase())
        .unwrap_or('C');

    let mask = unsafe { GetLogicalDrives() };
    let mut result = Vec::new();

    for i in 0..26u32 {
        if (mask & (1 << i)) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let root_wide: Vec<u16> = format!("{letter}:\\\0").encode_utf16().collect();
        let dtype = unsafe { GetDriveTypeW(root_wide.as_ptr()) };
        let kind = match dtype {
            DRIVE_REMOVABLE => "removable",
            DRIVE_FIXED => "fixed",
            DRIVE_REMOTE => "network",
            DRIVE_CDROM => "optical",
            _ => continue,
        };

        let mut free_avail: u64 = 0;
        let mut total_bytes: u64 = 0;
        let mut total_free: u64 = 0;
        let ok_space = unsafe {
            GetDiskFreeSpaceExW(
                root_wide.as_ptr(),
                &mut free_avail,
                &mut total_bytes,
                &mut total_free,
            )
        };
        let (free, total) = if ok_space != 0 {
            (free_avail, total_bytes)
        } else {
            (0, 0)
        };

        if kind == "optical" && total == 0 {
            continue;
        }

        let mut vol_buf = [0u16; 128];
        let ok_vol = unsafe {
            GetVolumeInformationW(
                root_wide.as_ptr(),
                vol_buf.as_mut_ptr(),
                vol_buf.len() as u32,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                0,
            )
        };
        let label = if ok_vol != 0 {
            let len = vol_buf.iter().position(|&c| c == 0).unwrap_or(vol_buf.len());
            String::from_utf16_lossy(&vol_buf[..len])
                .chars()
                .take(60)
                .collect()
        } else {
            String::new()
        };

        result.push(DriveInfo {
            drive: letter.to_string(),
            label,
            kind: kind.to_string(),
            free,
            total,
            system: Some(letter == system_drive),
        });
    }

    result
}

#[cfg(not(windows))]
pub fn list_drives_native() -> Vec<DriveInfo> {
    Vec::new()
}

/// Чтение текста из буфера обмена Windows через нативный Win32 API (мгновенно, без PowerShell).
#[cfg(windows)]
pub fn get_clipboard_text() -> Result<String, String> {
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
    };
    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
    use windows_sys::Win32::System::Ole::CF_UNICODETEXT;

    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err("Буфер обмена недоступен".to_string());
        }
        let result = (|| {
            if IsClipboardFormatAvailable(CF_UNICODETEXT as u32) == 0 {
                return Ok(String::new());
            }
            let handle = GetClipboardData(CF_UNICODETEXT as u32);
            if handle.is_null() {
                return Ok(String::new());
            }
            let ptr = GlobalLock(handle) as *const u16;
            if ptr.is_null() {
                return Err("Буфер обмена недоступен".to_string());
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            GlobalUnlock(handle);
            Ok(text)
        })();
        CloseClipboard();
        result
    }
}

#[cfg(not(windows))]
pub fn get_clipboard_text() -> Result<String, String> {
    Err("Эта функция доступна в Windows".to_string())
}

/// Запись текста в буфер обмена Windows через нативный Win32 API.
#[cfg(windows)]
pub fn set_clipboard_text(text: &str) -> Result<(), String> {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };
    use windows_sys::Win32::System::Ole::CF_UNICODETEXT;

    let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let byte_len = wide.len() * std::mem::size_of::<u16>();

    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err("Буфер обмена недоступен".to_string());
        }
        let result = (|| {
            EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, byte_len);
            if hmem.is_null() {
                return Err("Не удалось выделить память для буфера обмена".to_string());
            }
            let ptr = GlobalLock(hmem) as *mut u16;
            if ptr.is_null() {
                GlobalFree(hmem);
                return Err("Буфер обмена недоступен".to_string());
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
            GlobalUnlock(hmem);
            if SetClipboardData(CF_UNICODETEXT as u32, hmem).is_null() {
                GlobalFree(hmem);
                return Err("Буфер обмена недоступен".to_string());
            }
            Ok(())
        })();
        CloseClipboard();
        result
    }
}

#[cfg(not(windows))]
pub fn set_clipboard_text(_text: &str) -> Result<(), String> {
    Err("Эта функция доступна в Windows".to_string())
}

/// Запуск приложения Windows без окна командной оболочки.
pub fn launch_detached(program: &str, args: &[&str]) -> Result<(), String> {
    std::process::Command::new(program)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Не удалось запустить {program}: {e}"))
}
