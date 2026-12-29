//! Where a local MCP server runs, and how the browser it opens keeps its logins.
//!
//! A child process inherits the folder Mika was started from, and that changes with how she was
//! started (Start menu, autostart, updater, `pnpm dev`). Servers key their state on it: Playwright's
//! picks the browser profile by a hash of the folder, so another way of opening Mika meant another
//! profile, with every site logged out. Autostart on Windows also put them in `System32`.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::json;

use super::config::ServerSpec;

const BROWSER_PACKAGE: &str = "@playwright/mcp";
const BROWSER_ENV_PREFIX: &str = "PLAYWRIGHT_MCP_";
const CLOSE_RESTORED_TABS: &str = include_str!("own_browser_tabs.cjs");

/// Fills in what `spec` leaves open: a fixed folder, and a browser that remembers its sessions.
/// What the user wrote always stays. A disk failure is logged and the server still starts.
pub(super) fn settle(spec: &mut ServerSpec, data_dir: &Path) {
    if spec.url.is_some() {
        return;
    }
    if spec.cwd.is_none() {
        match create(data_dir.join("workspace")) {
            Ok(dir) => spec.cwd = Some(dir.to_string_lossy().into_owned()),
            Err(error) => log::warn!("mcp: no fixed folder for the servers: {error}"),
        }
    }
    if opens_our_browser(spec) {
        match write_browser_config(data_dir) {
            Ok(path) => drop(spec.env.insert(format!("{BROWSER_ENV_PREFIX}CONFIG"), path.to_string_lossy().into_owned())),
            Err(error) => log::warn!("mcp: the browser will not keep session cookies: {error}"),
        }
    }
}

/// Only the server exactly as the template installs it. Any option of the user's may point it at
/// their own Chrome (`--extension`, `--cdp-endpoint`), whose tabs are not ours to close.
fn opens_our_browser(spec: &ServerSpec) -> bool {
    let is_package = |arg: &String| arg.strip_prefix(BROWSER_PACKAGE).is_some_and(|rest| rest.is_empty() || rest.starts_with('@'));
    spec.args.last().is_some_and(is_package) && !spec.env.keys().any(|name| name.to_ascii_uppercase().starts_with(BROWSER_ENV_PREFIX))
}

fn write_browser_config(data_dir: &Path) -> std::io::Result<PathBuf> {
    let dir = create(data_dir.join("browser"))?;
    let script = dir.join("own-browser-tabs.cjs");
    fs::write(&script, CLOSE_RESTORED_TABS)?;
    let config = json!({ "browser": {
        "launchOptions": { "args": ["--restore-last-session"] },
        "initPage": [script],
    } });
    let path = dir.join("config.json");
    fs::write(&path, config.to_string())?;
    Ok(path)
}

fn create(dir: PathBuf) -> std::io::Result<PathBuf> {
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[cfg(test)]
#[path = "workspace_tests.rs"]
mod tests;
