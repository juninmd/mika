//! Liga o trabalho dos agentes de código à memória de longo prazo: a pasta em que um agente trabalhou
//! passa a ser uma pasta de projeto conhecida ([`SocialMemoryService::remember_project`]), e a Mika não
//! pergunta de novo onde o projeto fica.

use std::path::{Path, PathBuf};

use tauri::AppHandle;

use super::acp::metadata::{load_sessions, AcpSessionMetadata};
use super::settings::{self, Settings};
use crate::config::locale::app_locale;
use crate::modules::memory::social::SocialMemoryService;
use crate::modules::memory::{memory_recording_allowed, memory_store, MemoryStore};

/// Marca de que as pastas usadas antes desta memória existir já entraram. Sem ela, uma pasta que o
/// usuário apagou da memória voltaria a cada abertura do app.
const PAST_FOLDERS_DONE: &str = "mika:project-folders:past-done";

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn remember_now(app: &AppHandle, folder: &Path) -> Result<(), String> {
    let config = crate::state::config_store(app)?;
    let memory = SocialMemoryService::new(memory_store(app)?);
    memory.remember_project(memory_recording_allowed(&config), folder, &app_locale(&config), now_ms()).map(|_| ())
}

/// Nunca atrapalha a tarefa: uma falha aqui só vira aviso no log.
pub(super) async fn remember(app: &AppHandle, folder: PathBuf) {
    let app = app.clone();
    let saved = tokio::task::spawn_blocking(move || remember_now(&app, &folder)).await;
    if let Err(error) = saved.map_err(|e| e.to_string()).and_then(|saved| saved) {
        log::warn!("pasta de projeto não guardada na memória: {error}");
    }
}

/// Da mais antiga para a mais recente: a última a entrar é a primeira que a Mika vê.
fn past_folders(settings: &Settings, mut sessions: Vec<AcpSessionMetadata>) -> Vec<PathBuf> {
    sessions.sort_by_key(|session| session.updated_at);
    let configured = settings.acp_projects.iter().map(|project| project.cwd.clone());
    configured.chain(sessions.into_iter().map(|session| session.cwd)).map(PathBuf::from).filter(|folder| folder.is_absolute() && folder.is_dir()).collect()
}

fn import_past(mem: &MemoryStore, allowed: bool, folders: impl FnOnce() -> Vec<PathBuf>, locale: &str, now: i64) -> Result<(), String> {
    if !allowed || mem.get(PAST_FOLDERS_DONE)?.is_some() {
        return Ok(());
    }
    let folders = folders();
    let first = now - folders.len() as i64;
    for (at, folder) in (first..).zip(&folders) {
        SocialMemoryService::new(mem).remember_project(allowed, folder, locale, at)?;
    }
    mem.set(PAST_FOLDERS_DONE, "1", None)
}

/// Uma vez só, na primeira abertura com a memória ligada: as pastas das sessões que já existiam.
pub(super) fn remember_past(app: &AppHandle) -> Result<(), String> {
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let config = crate::state::config_store(app)?;
    let folders = || past_folders(&settings::load(&dir, &config), load_sessions(&dir));
    import_past(memory_store(app)?, memory_recording_allowed(&config), folders, &app_locale(&config), now_ms())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folders_used_before_come_in_once_and_a_forgotten_one_stays_forgotten() {
        let root = std::env::temp_dir().join(format!("mika-project-memory-{}", uuid::Uuid::new_v4()));
        let session = |name: &str, updated_at: u64| {
            std::fs::create_dir_all(root.join(name)).unwrap();
            AcpSessionMetadata { cwd: root.join(name).to_string_lossy().to_string(), updated_at, ..Default::default() }
        };
        let gone = AcpSessionMetadata { cwd: root.join("gone").to_string_lossy().to_string(), updated_at: 9, ..Default::default() };
        let sessions = vec![session("loja", 20), session("mika", 10), session("loja", 5), gone];
        let folders = || past_folders(&Settings::default(), sessions.clone());

        let mem = MemoryStore::open_in_memory().unwrap();
        let memory = SocialMemoryService::new(&mem);
        import_past(&mem, false, folders, "pt-BR", 100).unwrap();
        assert!(memory.project_folders().unwrap().is_empty(), "memória desligada não guarda nem gasta a importação");

        import_past(&mem, true, folders, "pt-BR", 100).unwrap();
        let known = memory.project_folders().unwrap();
        let mut names: Vec<_> = known.iter().filter_map(|fact| fact.object.as_deref()).map(crate::modules::memory::social::project_name).collect();
        names.sort_unstable();
        assert_eq!(names, vec!["loja", "mika"]);

        memory.delete_fact(&known[0].id).unwrap();
        import_past(&mem, true, folders, "pt-BR", 200).unwrap();
        assert_eq!(memory.project_folders().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(root);
    }
}
