use serde::Serialize;
use tauri::{AppHandle, Runtime};
use std::sync::Mutex;

// Polling cannot observe a partially published image before its sequence is returned.
static CLIPBOARD_ACCESS: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize)]
pub struct ClipboardImageState {
    sequence: u32,
    has_image: bool,
    has_text: bool,
}

#[tauri::command]
pub fn clipboard_image_state() -> ClipboardImageState {
    let _guard = CLIPBOARD_ACCESS.lock().unwrap_or_else(|e| e.into_inner());
    clipboard_image_state_unlocked()
}

fn clipboard_image_state_unlocked() -> ClipboardImageState {
    #[cfg(target_os = "windows")]
    unsafe {
        use std::sync::OnceLock;
        use windows::core::w;
        use windows::Win32::System::DataExchange::{
            GetClipboardSequenceNumber, IsClipboardFormatAvailable, RegisterClipboardFormatW,
        };
        static PNG_FORMAT: OnceLock<u32> = OnceLock::new();
        let png_fmt = *PNG_FORMAT.get_or_init(|| RegisterClipboardFormatW(w!("PNG")));
        // CF_BITMAP(2), CF_DIB(8), CF_DIBV5(17), plus registered "PNG" format used by Snipping Tool / modern screenshot tools.
        let has_standard = [2u32, 8, 17]
            .iter()
            .any(|format| IsClipboardFormatAvailable(*format).is_ok());
        let has_png = png_fmt != 0 && IsClipboardFormatAvailable(png_fmt).is_ok();
        // CF_UNICODETEXT(13), CF_TEXT(1)
        let has_text = [13u32, 1]
            .iter()
            .any(|format| IsClipboardFormatAvailable(*format).is_ok());
        ClipboardImageState {
            sequence: GetClipboardSequenceNumber(),
            has_image: has_standard || has_png,
            has_text,
        }
    }
    #[cfg(not(target_os = "windows"))]
    ClipboardImageState { sequence: 0, has_image: false, has_text: false }
}

#[tauri::command]
pub async fn copy_clipboard_text<R: Runtime>(app: AppHandle<R>, text: String) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_clipboard_manager::ClipboardExt;
        let _guard = CLIPBOARD_ACCESS.lock().map_err(|_| "剪贴板暂不可用")?;
        app.clipboard().write_text(text).map_err(|_| "无法写入剪贴板，请重试")?;
        Ok(clipboard_image_state_unlocked().sequence)
    }).await.map_err(|_| "复制文本失败".to_string())?
}

#[tauri::command]
pub async fn copy_screenshot_image<R: Runtime>(app: AppHandle<R>, png: Vec<u8>) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use tauri_plugin_clipboard_manager::ClipboardExt;
        let image = tauri::image::Image::from_bytes(&png).map_err(|_| "无法读取截图图片")?;
        let _guard = CLIPBOARD_ACCESS.lock().map_err(|_| "剪贴板暂不可用")?;
        app.clipboard().write_image(&image).map_err(|_| "无法写入剪贴板，请重试")?;
        Ok(clipboard_image_state_unlocked().sequence)
    }).await.map_err(|_| "复制截图失败".to_string())?
}

#[derive(Clone, Serialize)]
pub struct StashedFileMeta {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub is_dir: bool,
    pub exists: bool,
}

#[tauri::command]
pub fn inspect_file_paths(paths: Vec<String>) -> Vec<StashedFileMeta> {
    use std::path::Path;
    paths
        .into_iter()
        .filter_map(|raw| {
            let trimmed = raw.trim().to_string();
            if trimmed.is_empty() {
                return None;
            }
            let p = Path::new(&trimmed);
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .filter(|n| !n.is_empty())
                .unwrap_or_else(|| trimmed.clone());
            let ext = p
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            match std::fs::metadata(p) {
                Ok(meta) => Some(StashedFileMeta {
                    path: trimmed,
                    name,
                    ext,
                    size: if meta.is_dir() { 0 } else { meta.len() },
                    is_dir: meta.is_dir(),
                    exists: true,
                }),
                Err(_) => Some(StashedFileMeta {
                    path: trimmed,
                    name,
                    ext,
                    size: 0,
                    is_dir: false,
                    exists: false,
                }),
            }
        })
        .collect()
}

/// 将一个或多个本机文件路径以原生 CF_HDROP 格式写入系统剪贴板，
/// 可直接在微信、QQ、浏览器、邮箱或资源管理器中 Ctrl+V 粘贴文件本身（零内容拷贝）。
#[tauri::command]
pub async fn copy_files_to_clipboard(paths: Vec<String>) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::ffi::OsStrExt;
            use std::path::Path;
            use windows::Win32::Foundation::{GlobalFree, HANDLE};
            use windows::Win32::System::DataExchange::{
                CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
            };
            use windows::Win32::System::Memory::{
                GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT,
            };

            let valid: Vec<String> = paths
                .into_iter()
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty() && Path::new(p).exists())
                .collect();
            if valid.is_empty() {
                return Err("目标文件不存在或已被移动".to_string());
            }

            #[repr(C)]
            struct DropFilesHeader {
                p_files: u32,
                pt_x: i32,
                pt_y: i32,
                f_nc: i32,
                f_wide: i32,
            }

            let mut wide_chars: Vec<u16> = Vec::new();
            for p in &valid {
                wide_chars.extend(std::ffi::OsStr::new(p).encode_wide());
                wide_chars.push(0);
            }
            wide_chars.push(0); // double NUL terminator

            let header_size = std::mem::size_of::<DropFilesHeader>();
            let total_bytes = header_size + wide_chars.len() * 2;
            let header = DropFilesHeader {
                p_files: header_size as u32,
                pt_x: 0,
                pt_y: 0,
                f_nc: 0,
                f_wide: 1,
            };

            let _guard = CLIPBOARD_ACCESS.lock().map_err(|_| "剪贴板暂不可用".to_string())?;
            unsafe {
                let hmem = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, total_bytes)
                    .map_err(|_| "分配剪贴板内存失败".to_string())?;
                let ptr = GlobalLock(hmem) as *mut u8;
                if ptr.is_null() {
                    let _ = GlobalFree(Some(hmem));
                    return Err("锁定剪贴板内存失败".to_string());
                }
                std::ptr::copy_nonoverlapping(
                    &header as *const DropFilesHeader as *const u8,
                    ptr,
                    header_size,
                );
                std::ptr::copy_nonoverlapping(
                    wide_chars.as_ptr() as *const u8,
                    ptr.add(header_size),
                    wide_chars.len() * 2,
                );
                let _ = GlobalUnlock(hmem);

                if OpenClipboard(None).is_err() {
                    let _ = GlobalFree(Some(hmem));
                    return Err("无法打开系统剪贴板，请重试".to_string());
                }
                let _ = EmptyClipboard();
                // CF_HDROP = 15
                if SetClipboardData(15u32, Some(HANDLE(hmem.0))).is_err() {
                    let _ = CloseClipboard();
                    let _ = GlobalFree(Some(hmem));
                    return Err("写入文件剪贴板失败".to_string());
                }
                let _ = CloseClipboard();
                Ok(clipboard_image_state_unlocked().sequence)
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = paths;
            Err("当前仅支持 Windows".to_string())
        }
    })
    .await
    .map_err(|_| "复制文件失败".to_string())?
}

#[tauri::command]
pub fn reveal_file_in_explorer(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || !std::path::Path::new(trimmed).exists() {
        return Err("文件不存在或已被移动".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{trimmed}"))
            .spawn()
            .map_err(|e| format!("无法打开资源管理器: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前仅支持 Windows".to_string())
    }
}

#[tauri::command]
pub fn open_stashed_file(path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || !std::path::Path::new(trimmed).exists() {
        return Err("文件不存在或已被移动".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("无法打开文件: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("当前仅支持 Windows".to_string())
    }
}

#[tauri::command]
pub fn start_clipboard_watch<R: Runtime>(_app: AppHandle<R>) {
    #[cfg(target_os = "windows")]
    {
        use std::sync::atomic::{AtomicBool, Ordering};
        use tauri::Emitter;
        static STARTED: AtomicBool = AtomicBool::new(false);
        if STARTED.swap(true, Ordering::SeqCst) { return; }
        // Native polling continues when the panel WebView is hidden. Existing clipboard
        // contents are deliberately skipped when starting the app.
        let mut previous = clipboard_image_state().sequence;
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_millis(500));
            let state = clipboard_image_state();
            if state.sequence != previous {
                previous = state.sequence;
                let _ = _app.emit_to("panel", "clipboard-image-changed", state);
            }
        });
    }
}
