use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(target_os = "windows")]
use std::sync::atomic::AtomicU64;

static PANEL_CAPTURE_EXCLUDED: AtomicBool = AtomicBool::new(false);
#[cfg(target_os = "windows")]
static LAST_CAPTURE_HASH: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Serialize)]
pub struct BackdropCaptureResult {
    pub width: u32,
    pub height: u32,
    pub rgba_base64: String,
    pub unchanged: bool,
    pub capture_excluded: bool,
}

#[cfg(target_os = "windows")]
fn supports_capture_exclusion() -> bool {
    use windows::core::s;
    use windows::Win32::System::LibraryLoader::{GetModuleHandleA, GetProcAddress};

    // Earlier builds treat WDA_EXCLUDEFROMCAPTURE as WDA_MONITOR even if the call succeeds.
    #[repr(C)]
    struct OsVersionInfo {
        size: u32,
        major: u32,
        minor: u32,
        build: u32,
        platform_id: u32,
        service_pack: [u16; 128],
    }

    type RtlGetVersionFn = unsafe extern "system" fn(info: *mut OsVersionInfo) -> i32;

    let Ok(ntdll) = (unsafe { GetModuleHandleA(s!("ntdll.dll")) }) else {
        return false;
    };
    let Some(proc) = (unsafe { GetProcAddress(ntdll, s!("RtlGetVersion")) }) else {
        return false;
    };
    let rtl_get_version: RtlGetVersionFn = unsafe { std::mem::transmute(proc) };

    let mut info = OsVersionInfo {
        size: std::mem::size_of::<OsVersionInfo>() as u32,
        major: 0,
        minor: 0,
        build: 0,
        platform_id: 0,
        service_pack: [0; 128],
    };
    let status = unsafe { rtl_get_version(&mut info) };
    status == 0 && (info.major, info.build) >= (10, 19041)
}

fn apply_capture_excluded<R: tauri::Runtime>(
    window: &tauri::WebviewWindow<R>,
    excluded: bool,
) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
        };

        if window.label() != "panel" {
            return Err("capture exclusion is only supported for the panel window".to_string());
        }
        if PANEL_CAPTURE_EXCLUDED.load(Ordering::Relaxed) == excluded {
            return Ok(false);
        }
        if excluded && !supports_capture_exclusion() {
            return Err("capture exclusion requires Windows 10 version 2004 or later".to_string());
        }

        let hwnd = window
            .hwnd()
            .map_err(|e| format!("cannot get panel HWND: {e}"))?;
        let affinity = if excluded { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
        unsafe { SetWindowDisplayAffinity(HWND(hwnd.0), affinity) }
            .map_err(|e| format!("SetWindowDisplayAffinity failed: {e}"))?;
        PANEL_CAPTURE_EXCLUDED.store(excluded, Ordering::Relaxed);
        LAST_CAPTURE_HASH.store(0, Ordering::Relaxed);
        Ok(true)
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, excluded);
        Ok(false)
    }
}

#[tauri::command]
pub fn set_panel_capture_excluded<R: tauri::Runtime>(
    window: tauri::WebviewWindow<R>,
    excluded: bool,
) -> Result<bool, String> {
    apply_capture_excluded(&window, excluded)?;
    Ok(PANEL_CAPTURE_EXCLUDED.load(Ordering::Relaxed))
}

#[tauri::command]
pub fn capture_panel_backdrop<R: tauri::Runtime>(
    window: tauri::WebviewWindow<R>,
    x: Option<i32>,
    y: Option<i32>,
    width: Option<u32>,
    height: Option<u32>,
    max_dim: Option<u32>,
    force: Option<bool>,
) -> Result<BackdropCaptureResult, String> {
    #[cfg(target_os = "windows")]
    {
        use base64::{engine::general_purpose::STANDARD, Engine as _};

        let (x, y, width, height, explicit_rect) = match (x, y, width, height) {
            (Some(x), Some(y), Some(w), Some(h)) if w > 0 && h > 0 => (x, y, w, h, true),
            _ => {
                let pos = window.outer_position().map_err(|e| e.to_string())?;
                let size = window.outer_size().map_err(|e| e.to_string())?;
                (pos.x, pos.y, size.width, size.height, false)
            }
        };
        if width == 0 || height == 0 || width > 4096 || height > 4096 {
            return Err("invalid capture dimensions".to_string());
        }

        let force = force.unwrap_or(false);
        let exclusion = apply_capture_excluded(&window, true);
        let capture_excluded = PANEL_CAPTURE_EXCLUDED.load(Ordering::Relaxed);
        match exclusion {
            Ok(true) if window.is_visible().unwrap_or(false) => {
                // Let DWM apply the exclusion before reading a visible panel's backdrop.
                std::thread::sleep(std::time::Duration::from_millis(18));
            }
            // The offscreen open path supplies a target rectangle. A live capture
            // without one would sample the panel's own pixels if exclusion failed.
            Err(_) if (!force || !explicit_rect) && window.is_visible().unwrap_or(true) => {
                return Ok(BackdropCaptureResult {
                    width: 0,
                    height: 0,
                    rgba_base64: String::new(),
                    unchanged: true,
                    capture_excluded: false,
                });
            }
            _ => {}
        }

        let max_dim = max_dim.unwrap_or(220).clamp(64, 512);
        let (out_w, out_h, rgba) = capture_windows_region(x, y, width, height, max_dim)?;
        let hash = out_w
            .to_le_bytes()
            .into_iter()
            .chain(out_h.to_le_bytes())
            .chain(rgba.iter().copied())
            .fold(0xcbf29ce484222325u64, |hash, byte| {
                (hash ^ u64::from(byte)).wrapping_mul(0x100000001b3)
            });
        let prev_hash = LAST_CAPTURE_HASH.load(Ordering::Relaxed);
        let unchanged = !force && prev_hash != 0 && hash == prev_hash;
        let rgba_base64 = if unchanged {
            String::new()
        } else {
            LAST_CAPTURE_HASH.store(hash, Ordering::Relaxed);
            STANDARD.encode(&rgba)
        };

        Ok(BackdropCaptureResult {
            width: out_w,
            height: out_h,
            rgba_base64,
            unchanged,
            capture_excluded,
        })
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, x, y, width, height, max_dim, force);
        Err("backdrop capture is only supported on Windows".to_string())
    }
}

#[cfg(target_os = "windows")]
fn capture_windows_region(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    max_dim: u32,
) -> Result<(u32, u32, Vec<u8>), String> {
    use std::ffi::c_void;
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        HBITMAP, HDC, HGDIOBJ, SRCCOPY,
    };

    unsafe {
        let screen_dc: HDC = GetDC(None);
        if screen_dc.is_invalid() {
            return Err("GetDC failed".to_string());
        }

        let mem_dc: HDC = CreateCompatibleDC(Some(screen_dc));
        if mem_dc.is_invalid() {
            let _ = ReleaseDC(None, screen_dc);
            return Err("CreateCompatibleDC failed".to_string());
        }

        let bitmap: HBITMAP = CreateCompatibleBitmap(screen_dc, width as i32, height as i32);
        if bitmap.is_invalid() {
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(None, screen_dc);
            return Err("CreateCompatibleBitmap failed".to_string());
        }

        let old_obj: HGDIOBJ = SelectObject(mem_dc, HGDIOBJ(bitmap.0));
        if old_obj.is_invalid() {
            let _ = DeleteObject(HGDIOBJ(bitmap.0));
            let _ = DeleteDC(mem_dc);
            let _ = ReleaseDC(None, screen_dc);
            return Err("SelectObject failed".to_string());
        }
        let blt_res = BitBlt(
            mem_dc,
            0,
            0,
            width as i32,
            height as i32,
            Some(screen_dc),
            x,
            y,
            SRCCOPY,
        );
        let restored_bitmap = !SelectObject(mem_dc, old_obj).is_invalid();

        let mut raw_bgra = vec![0u8; (width as usize) * (height as usize) * 4];
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width as i32,
                biHeight: -(height as i32), // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let lines = if blt_res.is_ok() && restored_bitmap {
            GetDIBits(
                mem_dc,
                bitmap,
                0,
                height,
                Some(raw_bgra.as_mut_ptr() as *mut c_void),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        let _ = DeleteDC(mem_dc);
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        let _ = ReleaseDC(None, screen_dc);

        if blt_res.is_err() || lines != height as i32 {
            return Err("BitBlt/GetDIBits failed".to_string());
        }

        // Compute downsampled output dimensions (preserves aspect ratio)
        let largest = width.max(height);
        let (out_w, out_h) = if largest > max_dim {
            let scale = max_dim as f32 / largest as f32;
            (
                ((width as f32 * scale).round() as u32).max(1),
                ((height as f32 * scale).round() as u32).max(1),
            )
        } else {
            (width, height)
        };

        let mut rgba = vec![0u8; (out_w as usize) * (out_h as usize) * 4];
        let sx_step = width as f32 / out_w as f32;
        let sy_step = height as f32 / out_h as f32;

        // 2x2 area average downsample + BGRA -> RGBA conversion
        for oy in 0..out_h {
            let y0 = ((oy as f32 * sy_step) as u32).min(height - 1);
            let y1 = (((oy as f32 + 0.5) * sy_step) as u32).min(height - 1);
            for ox in 0..out_w {
                let x0 = ((ox as f32 * sx_step) as u32).min(width - 1);
                let x1 = (((ox as f32 + 0.5) * sx_step) as u32).min(width - 1);

                let idx00 = ((y0 * width + x0) * 4) as usize;
                let idx10 = ((y0 * width + x1) * 4) as usize;
                let idx01 = ((y1 * width + x0) * 4) as usize;
                let idx11 = ((y1 * width + x1) * 4) as usize;

                let b = (raw_bgra[idx00] as u32
                    + raw_bgra[idx10] as u32
                    + raw_bgra[idx01] as u32
                    + raw_bgra[idx11] as u32)
                    >> 2;
                let g = (raw_bgra[idx00 + 1] as u32
                    + raw_bgra[idx10 + 1] as u32
                    + raw_bgra[idx01 + 1] as u32
                    + raw_bgra[idx11 + 1] as u32)
                    >> 2;
                let r = (raw_bgra[idx00 + 2] as u32
                    + raw_bgra[idx10 + 2] as u32
                    + raw_bgra[idx01 + 2] as u32
                    + raw_bgra[idx11 + 2] as u32)
                    >> 2;

                let dst = ((oy * out_w + ox) * 4) as usize;
                rgba[dst] = r as u8;
                rgba[dst + 1] = g as u8;
                rgba[dst + 2] = b as u8;
                rgba[dst + 3] = 255;
            }
        }

        Ok((out_w, out_h, rgba))
    }
}
