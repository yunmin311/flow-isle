use serde::Serialize;

#[derive(Clone, Serialize)]
pub struct BackdropCaptureResult {
    pub width: u32,
    pub height: u32,
    pub rgba_base64: String,
}

#[tauri::command]
pub fn capture_panel_backdrop(
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    max_dim: Option<u32>,
) -> Result<BackdropCaptureResult, String> {
    if width == 0 || height == 0 || width > 4096 || height > 4096 {
        return Err("invalid capture dimensions".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        capture_windows_region(x, y, width, height, max_dim.unwrap_or(280).clamp(64, 512))
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (x, y, max_dim);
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
) -> Result<BackdropCaptureResult, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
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

        let lines = if blt_res.is_ok() {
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

        let _ = SelectObject(mem_dc, old_obj);
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        let _ = DeleteDC(mem_dc);
        let _ = ReleaseDC(None, screen_dc);

        if blt_res.is_err() || lines == 0 {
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

        Ok(BackdropCaptureResult {
            width: out_w,
            height: out_h,
            rgba_base64: STANDARD.encode(&rgba),
        })
    }
}
