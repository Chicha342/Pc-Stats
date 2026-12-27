//! macOS counterpart of `win.rs`: the same functions, polled once a second.
//! Window titles need the Accessibility permission; without it they are empty.

use std::collections::HashSet;
use std::ffi::{c_char, c_void, CStr};

use core_foundation::array::{CFArray, CFArrayRef};
use core_foundation::base::{CFType, CFTypeRef, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::AnyObject;
use objc2::{class, msg_send};

#[derive(Debug, Clone)]
pub struct Foreground {
    pub exe_path: String,
    pub title: String,
}

#[repr(C)]
#[derive(Clone, Copy, PartialEq)]
struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[link(name = "AppKit", kind = "framework")]
extern "C" {}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
    fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
    fn CGWindowListCopyWindowInfo(option: u32, window: u32) -> CFArrayRef;
    fn CGRectMakeWithDictionaryRepresentation(dict: CFDictionaryRef, rect: *mut Rect) -> bool;
    fn CGGetActiveDisplayList(max: u32, displays: *mut u32, count: *mut u32) -> i32;
    fn CGDisplayBounds(display: u32) -> Rect;
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> u8;
    fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
    fn AXUIElementCopyAttributeValue(element: CFTypeRef, attribute: CFStringRef, value: *mut CFTypeRef) -> i32;
}

/// NSString -> String.
pub(super) unsafe fn text(s: Option<Retained<AnyObject>>) -> Option<String> {
    let s = s?;
    let p: *const c_char = msg_send![&*s, UTF8String];
    (!p.is_null()).then(|| CStr::from_ptr(p).to_string_lossy().into_owned())
}

/// Process id and executable path of the app in front.
fn front() -> Option<(i32, String)> {
    autoreleasepool(|_| unsafe {
        let ws: Retained<AnyObject> = msg_send![class!(NSWorkspace), sharedWorkspace];
        let app: Option<Retained<AnyObject>> = msg_send![&*ws, frontmostApplication];
        let app = app?;
        let pid: i32 = msg_send![&*app, processIdentifier];
        let url: Option<Retained<AnyObject>> = msg_send![&*app, executableURL];
        let path: Option<Retained<AnyObject>> = msg_send![&*url?, path];
        let path = text(path)?;
        // The lock screen is not an app the user works in.
        (!path.ends_with("/loginwindow")).then_some((pid, path))
    })
}

fn ax_attribute(element: &CFType, name: &str) -> Option<CFType> {
    let mut value: CFTypeRef = std::ptr::null();
    let key = CFString::new(name);
    let err = unsafe { AXUIElementCopyAttributeValue(element.as_CFTypeRef(), key.as_concrete_TypeRef(), &mut value) };
    (err == 0 && !value.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(value) })
}

fn focused_window(pid: i32) -> Option<CFType> {
    // Asking ourselves would run AppKit accessibility code off the main thread.
    if pid as u32 == std::process::id() {
        return None;
    }
    let app = unsafe { AXUIElementCreateApplication(pid) };
    if app.is_null() {
        return None;
    }
    let app = unsafe { CFType::wrap_under_create_rule(app) };
    ax_attribute(&app, "AXFocusedWindow")
}

/// Shows the system prompt for the Accessibility permission if it is missing.
pub fn request_accessibility() {
    let options = CFDictionary::from_CFType_pairs(&[(CFString::new("AXTrustedCheckOptionPrompt"), CFBoolean::true_value())]);
    unsafe { AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef()) };
}

pub fn foreground() -> Option<Foreground> {
    let (pid, exe_path) = front()?;
    let title = focused_window(pid)
        .and_then(|w| ax_attribute(&w, "AXTitle"))
        .and_then(|t| t.downcast::<CFString>())
        .map(|s| s.to_string())
        .unwrap_or_default();
    Some(Foreground { exe_path, title })
}

/// Milliseconds since the last keyboard/mouse input (session-wide).
pub fn idle_ms() -> i64 {
    // kCGEventSourceStateCombinedSessionState, kCGAnyInputEventType.
    let secs = unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) };
    (secs.max(0.0) * 1000.0) as i64
}

fn dict_value(dict: &CFDictionary<CFString, CFType>, key: &str) -> Option<CFType> {
    dict.find(&CFString::new(key)).map(|v| v.clone())
}

pub fn is_locked() -> bool {
    let dict = unsafe { CGSessionCopyCurrentDictionary() };
    if dict.is_null() {
        return false;
    }
    let dict: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_create_rule(dict) };
    let Some(v) = dict_value(&dict, "CGSSessionScreenIsLocked") else { return false };
    v.downcast::<CFBoolean>().map(bool::from).or_else(|| v.downcast::<CFNumber>().and_then(|n| n.to_i64()).map(|n| n != 0)).unwrap_or(false)
}

fn display_bounds() -> Vec<Rect> {
    let mut ids = [0u32; 16];
    let mut n = 0u32;
    if unsafe { CGGetActiveDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut n) } != 0 {
        return Vec::new();
    }
    ids.iter().take(n as usize).map(|&id| unsafe { CGDisplayBounds(id) }).collect()
}

/// The app in front has a window covering a whole display, or a native fullscreen one.
pub fn fullscreen_busy() -> bool {
    let Some((pid, _)) = front() else { return false };
    let native = focused_window(pid).and_then(|w| ax_attribute(&w, "AXFullScreen")).and_then(|v| v.downcast::<CFBoolean>());
    if native.is_some_and(bool::from) {
        return true;
    }
    // On screen only, without desktop elements.
    let list = unsafe { CGWindowListCopyWindowInfo(1 | 16, 0) };
    if list.is_null() {
        return false;
    }
    let list: CFArray<*const c_void> = unsafe { CFArray::wrap_under_create_rule(list) };
    let displays = display_bounds();
    for item in list.iter() {
        let info: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(*item as CFDictionaryRef) };
        let number = |key: &str| dict_value(&info, key).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_i64());
        if number("kCGWindowOwnerPID") != Some(pid as i64) || number("kCGWindowLayer") != Some(0) {
            continue;
        }
        let Some(bounds) = dict_value(&info, "kCGWindowBounds") else { continue };
        let mut r = Rect { x: 0.0, y: 0.0, w: 0.0, h: 0.0 };
        let ok = unsafe { CGRectMakeWithDictionaryRepresentation(bounds.as_CFTypeRef() as CFDictionaryRef, &mut r) };
        if ok && displays.iter().any(|d| *d == r) {
            return true;
        }
    }
    false
}

/// Wall-clock time of the last boot, UTC ms.
pub fn boot_time_ms(now_ms: i64) -> i64 {
    let mut tv = libc::timeval { tv_sec: 0, tv_usec: 0 };
    let mut len = std::mem::size_of::<libc::timeval>();
    let r = unsafe {
        libc::sysctlbyname(c"kern.boottime".as_ptr(), (&mut tv as *mut libc::timeval).cast(), &mut len, std::ptr::null_mut(), 0)
    };
    if r == 0 && tv.tv_sec > 0 {
        tv.tv_sec as i64 * 1000 + tv.tv_usec as i64 / 1000
    } else {
        now_ms
    }
}

/// The `.app` an executable belongs to, or the path itself.
pub(super) fn bundle_of(exe_path: &str) -> &str {
    match exe_path.rfind(".app/Contents/MacOS/") {
        Some(i) => &exe_path[..i + 4],
        None => exe_path,
    }
}

/// The name Finder shows: "Visual Studio Code" instead of "Electron".
pub fn file_description(path: &str) -> Option<String> {
    let bundle = bundle_of(path);
    if bundle == path {
        return None;
    }
    let name = autoreleasepool(|_| unsafe {
        let fm: Retained<AnyObject> = msg_send![class!(NSFileManager), defaultManager];
        let p = ns_string(bundle)?;
        let name: Option<Retained<AnyObject>> = msg_send![&*fm, displayNameAtPath: &*p];
        text(name)
    })?;
    let name = name.strip_suffix(".app").unwrap_or(&name).trim().to_string();
    (!name.is_empty()).then_some(name)
}

pub(super) unsafe fn ns_string(s: &str) -> Option<Retained<AnyObject>> {
    let c = std::ffi::CString::new(s).ok()?;
    msg_send![class!(NSString), stringWithUTF8String: c.as_ptr()]
}

/// Fallback display name: the file name.
pub fn exe_stem_name(path: &str) -> String {
    let file = path.rsplit('/').next().unwrap_or(path);
    let mut c = file.chars();
    match c.next() {
        Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
        None => String::new(),
    }
}

/// Full paths (lower-case) of running processes whose file name is in `names` (lower-case).
pub fn running_paths(names: &HashSet<String>) -> HashSet<String> {
    let mut out = HashSet::new();
    if names.is_empty() {
        return out;
    }
    let mut pids = vec![0i32; 8192];
    let n = unsafe { libc::proc_listallpids(pids.as_mut_ptr().cast(), (pids.len() * 4) as i32) };
    let mut buf = [0u8; 4096];
    for &pid in pids.iter().take(n.max(0) as usize) {
        let len = unsafe { libc::proc_pidpath(pid, buf.as_mut_ptr().cast(), buf.len() as u32) };
        if len <= 0 {
            continue;
        }
        let path = String::from_utf8_lossy(&buf[..len as usize]).to_lowercase();
        if names.contains(path.rsplit('/').next().unwrap_or("")) {
            out.insert(path);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEXTEDIT: &str = "/System/Applications/TextEdit.app/Contents/MacOS/TextEdit";

    #[test]
    fn names_and_icons_come_from_the_bundle() {
        assert_eq!(bundle_of(TEXTEDIT), "/System/Applications/TextEdit.app");
        assert_eq!(file_description(TEXTEDIT).as_deref(), Some("TextEdit"));
        let png = super::super::icon::icon_png(TEXTEDIT, 64).expect("icon");
        assert!(png.starts_with(b"\x89PNG"));
    }

    #[test]
    fn finds_this_process_and_boot_time() {
        let me = std::env::current_exe().unwrap().to_string_lossy().to_lowercase();
        let name = me.rsplit('/').next().unwrap().to_string();
        assert!(running_paths(&HashSet::from([name])).contains(&me));
        let now = chrono::Utc::now().timestamp_millis();
        let boot = boot_time_ms(now);
        assert!(boot > 0 && boot < now);
        assert!(idle_ms() >= 0);
        // Must not crash without a window or a permission.
        let _ = (foreground(), fullscreen_busy(), is_locked());
    }
}
