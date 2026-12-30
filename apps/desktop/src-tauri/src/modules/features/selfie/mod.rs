//! Tool `selfie`: a photo of Mika, wearing what she wears now, in a place that suits the conversation.
//!
//! The picture is drawn from her own model by the main window (`components/selfie/` in the renderer), so it
//! never leaves this computer to be made. [`studio`] asks for it and waits, [`album`] keeps the files,
//! [`channel`] answers the windows and [`tool`] is what the model calls.
//!
//! A photo travels as an address (`mika-selfie:<file>`): the history and the model never hold the pixels.

mod album;
mod channel;
mod studio;
mod tool;

pub(crate) use album::{read as read_photo, ALBUM_DIR};
pub(crate) use tool::register;

pub fn modules() -> Vec<Box<dyn crate::native::NativeModule>> {
    vec![Box::new(channel::SelfieModule)]
}
