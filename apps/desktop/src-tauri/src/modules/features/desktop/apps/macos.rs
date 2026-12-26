//! Application bundles, under the name Finder shows in the user's language.

use std::path::{Path, PathBuf};

use objc2_foundation::{NSFileManager, NSString};

use super::{InstalledApp, OpenWith};

const FOLDERS: [&str; 4] = ["/Applications", "/Applications/Utilities", "/System/Applications", "/System/Applications/Utilities"];
const FINDER: &str = "/System/Library/CoreServices/Finder.app";

pub(super) fn system_apps() -> Vec<InstalledApp> {
    let own = std::env::var_os("HOME").map(|home| PathBuf::from(home).join("Applications"));
    let folders = FOLDERS.map(PathBuf::from).into_iter().chain(own);
    let bundles = folders.flat_map(|folder| std::fs::read_dir(folder).into_iter().flatten().flatten().map(|entry| entry.path()));
    bundles.chain([PathBuf::from(FINDER)]).filter(|path| path.extension().is_some_and(|ext| ext == "app")).filter_map(|path| read_bundle(&path)).collect()
}

fn read_bundle(path: &Path) -> Option<InstalledApp> {
    let info = plist::Value::from_file(path.join("Contents/Info.plist")).ok()?.into_dictionary()?;
    if runs_shell(&info) {
        return None;
    }
    let text = |key: &str| info.get(key).and_then(plist::Value::as_string).map(String::from);
    let stem = path.file_stem()?.to_string_lossy().into_owned();
    let full = path.to_string_lossy().into_owned();
    let shown = NSFileManager::defaultManager().displayNameAtPath(&NSString::from_str(&full)).to_string();
    let mut names = vec![shown.strip_suffix(".app").unwrap_or(&shown).to_string(), stem.clone()];
    names.extend(text("CFBundleIdentifier"));
    names.dedup();
    Some(InstalledApp { names, program: text("CFBundleExecutable").unwrap_or(stem), open: OpenWith::System(full) })
}

/// A terminal declares itself as the shell of a document type.
fn runs_shell(info: &plist::Dictionary) -> bool {
    let types = info.get("CFBundleDocumentTypes").and_then(plist::Value::as_array);
    types.into_iter().flatten().filter_map(plist::Value::as_dictionary).any(|kind| kind.get("CFBundleTypeRole").and_then(plist::Value::as_string) == Some("Shell"))
}
