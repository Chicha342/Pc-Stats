//! Extract an executable's icon as a PNG (RGBA) for the UI.

#![cfg(target_os = "windows")]

use std::ffi::c_void;

use windows::core::PCWSTR;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HBITMAP, HDC,
};
use windows::Win32::UI::Shell::SHDefExtractIconW;
use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, HICON, ICONINFO};

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Read a bitmap as top-down 32-bpp BGRA.
unsafe fn read_bits(dc: HDC, bmp: HBITMAP, w: i32, h: i32) -> Option<Vec<u8>> {
    let mut bi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut buf = vec![0u8; (w * h * 4) as usize];
    let lines = GetDIBits(dc, bmp, 0, h as u32, Some(buf.as_mut_ptr() as *mut c_void), &mut bi, DIB_RGB_COLORS);
    (lines == h).then_some(buf)
}

unsafe fn hicon_to_png(icon: HICON) -> Option<Vec<u8>> {
    let mut info = ICONINFO::default();
    GetIconInfo(icon, &mut info).ok()?;
    let (color, mask) = (info.hbmColor, info.hbmMask);
    let cleanup = || {
        if !color.is_invalid() {
            let _ = DeleteObject(color.into());
        }
        if !mask.is_invalid() {
            let _ = DeleteObject(mask.into());
        }
    };
    if color.is_invalid() {
        cleanup();
        return None; // monochrome icon — not worth it
    }
    let mut bm = BITMAP::default();
    GetObjectW(color.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut c_void));
    let (w, h) = (bm.bmWidth, bm.bmHeight);
    if w <= 0 || h <= 0 || w > 512 || h > 512 {
        cleanup();
        return None;
    }

    let dc = CreateCompatibleDC(None);
    let mut px = read_bits(dc, color, w, h);
    // Legacy icons have no alpha channel: derive it from the AND mask.
    if let Some(p) = px.as_mut() {
        if p.chunks_exact(4).all(|c| c[3] == 0) {
            if let Some(m) = read_bits(dc, mask, w, h) {
                for (c, mm) in p.chunks_exact_mut(4).zip(m.chunks_exact(4)) {
                    c[3] = if mm[0] == 0 { 255 } else { 0 };
                }
            }
        }
    }
    let _ = DeleteDC(dc);
    cleanup();

    let mut rgba = px?;
    for c in rgba.chunks_exact_mut(4) {
        c.swap(0, 2); // BGRA -> RGBA
    }
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, w as u32, h as u32);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut wr = enc.write_header().ok()?;
        wr.write_image_data(&rgba).ok()?;
    }
    Some(out)
}

/// PNG of the exe's main icon at `size` px (Windows picks the best image).
pub fn icon_png(exe_path: &str, size: u32) -> Option<Vec<u8>> {
    unsafe {
        let p = wide(exe_path);
        let mut large = HICON::default();
        SHDefExtractIconW(PCWSTR(p.as_ptr()), 0, 0, Some(&mut large), None, size).ok().ok()?;
        if large.is_invalid() {
            return None;
        }
        let r = hicon_to_png(large);
        let _ = DestroyIcon(large);
        r
    }
}
