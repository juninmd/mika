//! Feature `computer_use` — WP5, "computer use" (agent-harness defect P0 in `defects.md`: no
//! input-simulation tool existed). Tool `computer`: `find`/`click_element` (through the
//! accessibility service of each OS) and `click`/`type_text`/`key` (via `enigo`), so a chat request like
//! "abre a calculadora e clica no 7" can actually move the mouse and type.
//!
//! One directory (not a single file) for the same reason `features::desktop` is one: each concern
//! is independently testable —
//! - [`key_combo`]: parses `"ctrl+c"`/`"enter"` into `enigo::Key`s. Pure.
//! - [`input_backend`]: the trait that actually moves the mouse/keyboard (`EnigoBackend`) plus a
//!   recording fake (`#[cfg(test)] pub(crate) mod fake`) so nothing in this feature's tests ever
//!   touches the real cursor.
//! - [`foreground_guard`]: refuses `click`/`type_text`/`key` when the CURRENT foreground window is
//!   this process (Mika clicking herself).
//! - [`ui_automation`]: `find`/`click_element` over what the window declares (`ui_tree` is the flow;
//!   `ui_windows`, `ui_macos` and `ui_linux` + `atspi` read each OS), plus the password-field refusal
//!   `type_text` also consults.
//! - [`system_volume`]: the volume of the default sound output, read and set.
//! - [`element_match`]: which of the listed elements a name means. Pure.
//! - [`window_focus`]: which window an action lands on, and bringing it to the front.
//! - [`click_sequence`]: `click_element` over one name or a list, stopping at the first miss.
//! - [`tool`]: the `computer` tool itself — argument validation, action routing, the
//!   `computerUse.enabled` config gate — wired to `ToolRegistry::register_destructive` so every
//!   call goes through the approval broker (see `tool.rs`'s header for why that choice, not
//!   `desktop`'s plain `register`).
//! - [`pointer`]: `move`/`double_click`/`scroll`/`drag`, with the same own-window refusal.
//! - [`screen_facts`]: what a click by position would hit, for the risk check of the permission modes.
//! - [`cursor_overlay`]: Mika's visible pointer, shown where every pointer action lands.
//! - [`pc_control`] + [`window_focus`]: tool `pc_control` — volume and switching windows by voice,
//!   low-risk, so plain `register` (no dialog per call), still behind `computer-use.enabled`.
//! - [`emergency_stop`]: Ctrl+Alt+End turns `computer-use.enabled` off and hides the cursor.
//! - [`settings`]: the `computer-use` settings tab (`ComputerUsePanel`,
//!   `apps/desktop/src/features/computer-use/renderer/settings.tsx`).
//!
//! **One registration pass, not two.** Unlike `mood`/`desktop`/`person_catalog`, this tool needs
//! `ConfigStore` (the `computerUse.enabled` switch) from the moment it exists — there is no
//! config-free capability worth exposing before that. So [`register`] is called ONLY from
//! `modules::register_config_bound_tools` (the second pass, with `AppHandle`); there is no
//! `register_tools()`/first-pass stub, the same shape `vision`/`user_profile`/`reminder` already
//! use.

#[cfg(target_os = "linux")]
mod atspi;
#[cfg(target_os = "macos")]
mod ax;
mod click_sequence;
mod cursor_overlay;
mod element_match;
mod emergency_stop;
mod foreground_guard;
mod input_backend;
mod key_combo;
mod pc_control;
mod plugin_test;
mod pointer;
mod screen_facts;
mod settings;
mod system_volume;
mod tool;
mod ui_automation;
pub(crate) mod window_focus;

pub(crate) use emergency_stop::ACCELERATOR as EMERGENCY_STOP_ACCELERATOR;
pub(crate) use screen_facts::screen_facts;
pub(crate) use settings::register;
#[cfg(test)]
pub(crate) use settings::register_tool_and_tab;
