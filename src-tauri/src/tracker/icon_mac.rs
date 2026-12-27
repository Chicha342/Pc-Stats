//! A bundle's icon as a PNG for the UI.

use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::AnyObject;
use objc2::{class, msg_send};

use super::mac::{bundle_of, ns_string};

/// NSBitmapImageFileTypePNG.
const PNG: usize = 4;

/// PNG of the app's icon, the smallest stored picture of at least `size` px.
pub fn icon_png(exe_path: &str, size: u32) -> Option<Vec<u8>> {
    let bundle = bundle_of(exe_path);
    if !std::path::Path::new(bundle).exists() {
        return None;
    }
    autoreleasepool(|_| unsafe {
        let ws: Retained<AnyObject> = msg_send![class!(NSWorkspace), sharedWorkspace];
        let path = ns_string(bundle)?;
        let image: Option<Retained<AnyObject>> = msg_send![&*ws, iconForFile: &*path];
        let tiff: Option<Retained<AnyObject>> = msg_send![&*image?, TIFFRepresentation];
        let reps: Option<Retained<AnyObject>> = msg_send![class!(NSBitmapImageRep), imageRepsWithData: &*tiff?];
        let reps = reps?;
        let count: usize = msg_send![&*reps, count];
        let mut best: Option<(isize, Retained<AnyObject>)> = None;
        for i in 0..count {
            let rep: Retained<AnyObject> = msg_send![&*reps, objectAtIndex: i];
            let w: isize = msg_send![&*rep, pixelsWide];
            let better = match &best {
                None => true,
                Some((b, _)) => {
                    let want = size as isize;
                    if *b >= want { w >= want && w < *b } else { w > *b }
                }
            };
            if better {
                best = Some((w, rep));
            }
        }
        let props: Retained<AnyObject> = msg_send![class!(NSDictionary), dictionary];
        let data: Option<Retained<AnyObject>> = msg_send![&*best?.1, representationUsingType: PNG, properties: &*props];
        let data = data?;
        let len: usize = msg_send![&*data, length];
        let mut out = vec![0u8; len];
        let _: () = msg_send![&*data, getBytes: out.as_mut_ptr().cast::<std::ffi::c_void>(), length: len];
        Some(out)
    })
}
