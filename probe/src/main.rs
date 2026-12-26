#![allow(dead_code)]
mod config { pub mod store { pub struct ConfigStore; } }
mod modules {
    pub mod memory { pub mod text { use unicode_normalization::UnicodeNormalization;
        pub fn strip_diacritics(t: &str) -> String { t.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c)).collect() } } }
    pub mod privacy { use crate::config::store::ConfigStore; pub const OFFLINE_MODE_PATH: &str = "";
        pub fn is_offline_mode_enabled(_: &ConfigStore) -> bool { false }
        pub fn assert_network_allowed(_: &ConfigStore, _: &str, _: &str) -> Result<(), String> { Ok(()) } }
    pub mod desktop {
        #[path = "../../../../apps/desktop/src-tauri/src/modules/features/desktop/apps/mod.rs"] mod apps;
        #[path = "../../../../apps/desktop/src-tauri/src/modules/features/desktop/launch.rs"] mod launch;
        #[path = "../../../../apps/desktop/src-tauri/src/modules/features/desktop/launch_target.rs"] mod launch_target;
        pub async fn probe() {
            for app in apps::installed().iter() { println!("{app:?}"); }
            for (t, r) in [("calc","abre a calculadora"),("calculator","open the calculator"),("notepad","open notepad"),("cmd","open cmd"),("explorer","open explorer")] {
                println!("{t}: {:?} named={}", launch_target::resolve_launch_target(t).map_err(|e| e.chars().take(80).collect::<String>()), launch_target::launch_was_asked_for(t, r));
            }
            for t in std::env::args().skip(1) { println!("launch {t}: {}", launch::run_launch(Some(&t), &crate::config::store::ConfigStore).await); }
        }
    }
}
#[tokio::main]
async fn main() { modules::desktop::probe().await }
