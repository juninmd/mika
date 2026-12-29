//! Pastas dos projetos do usuário: fatos dele com `predicate` próprio e o caminho em `object`. Moram na
//! mesma tabela dos outros fatos, então aparecem, são editados e apagados no painel de memória. A
//! identidade é o caminho, nunca a semelhança do texto: duas pastas irmãs quase iguais são dois projetos.

use std::path::Path;

use super::fact_rules::fact_content_hash;
use super::rules::{normalize_text, USER_SUBJECT};
use super::types::{LearnedFact, SOCIAL_TABLE_FACTS};
use super::{query, store};
use crate::modules::memory::redact::redact_for_storage;
use crate::modules::memory::MemoryStore;

const PREDICATE: &str = "project folder";
const MAX_PATH_CHARS: usize = 300;
const MAX_KNOWN: usize = 300;

pub fn is_project_folder(fact: &LearnedFact) -> bool {
    fact.predicate.as_deref() == Some(PREDICATE)
}

/// O nome pelo qual o usuário chama o projeto: o da pasta.
pub fn project_name(path: &str) -> &str {
    path.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or(path)
}

/// Um caminho que não cabe inteiro no prompt, ou que a redação alteraria, não serve para abrir a pasta.
fn storable(path: &str) -> bool {
    let named = !matches!(project_name(path), "") && !project_name(path).ends_with(':');
    named && path.chars().count() <= MAX_PATH_CHARS && !path.chars().any(char::is_control) && redact_for_storage(path) == path
}

pub(super) fn known(mem: &MemoryStore) -> Result<Vec<LearnedFact>, String> {
    // Sem `subject`: a leitura por dono só alcança os fatos mais novos.
    query::query_facts(mem, None, Some(PREDICATE), MAX_KNOWN)
}

/// Mesmo nome, e a pasta antiga não existe mais: o projeto mudou de lugar.
fn moved_from(old: &LearnedFact, path: &str) -> bool {
    let old_path = old.object.as_deref().unwrap_or_default();
    old_path != path && normalize_text(project_name(old_path)) == normalize_text(project_name(path)) && !Path::new(old_path).is_dir()
}

/// `Ok(None)`: nada novo a guardar.
pub(super) fn remember(mem: &MemoryStore, folder: &Path, locale: &str, now: i64) -> Result<Option<LearnedFact>, String> {
    // `dunce`: o Windows devolve `\\?\D:\...` ao resolver uma pasta, e ninguém escreve assim.
    let path = dunce::simplified(folder).to_string_lossy().to_string();
    let known = known(mem)?;
    if !storable(&path) || known.iter().any(|fact| fact.object.as_deref() == Some(path.as_str())) {
        return Ok(None);
    }
    let text = crate::modules::settings::tf("memory.projectFolder.fact", locale, &[("name", project_name(&path)), ("path", &path)]);
    let fact = LearnedFact {
        id: format!("{}:{}", normalize_text(USER_SUBJECT), fact_content_hash(&format!("{PREDICATE}:{path}"))),
        subject: USER_SUBJECT.to_string(),
        fact: text,
        confidence: 1.0,
        predicate: Some(PREDICATE.to_string()),
        object: Some(path.clone()),
        active: Some(true),
        superseded_by: None,
        source_turn_id: None,
        created_at: Some(now),
        updated_at: now,
        tidied: None,
        kept: false,
    };
    store::upsert(mem, SOCIAL_TABLE_FACTS, &fact.id, now as f64, &fact)?;
    for old in known.into_iter().filter(|old| moved_from(old, &path)) {
        let retired = LearnedFact { active: Some(false), superseded_by: Some(fact.id.clone()), updated_at: now, ..old };
        store::upsert(mem, SOCIAL_TABLE_FACTS, &retired.id, now as f64, &retired)?;
    }
    Ok(Some(fact))
}

#[cfg(test)]
mod tests {
    use super::super::{AddFactInput, SocialMemoryService};
    use super::*;

    fn paths(svc: &SocialMemoryService) -> Vec<String> {
        svc.project_folders().unwrap().into_iter().filter_map(|fact| fact.object).collect()
    }

    struct TempDir(std::path::PathBuf);
    impl TempDir {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("mika-projects-{}", uuid::Uuid::new_v4())))
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn folder(root: &Path, name: &str) -> std::path::PathBuf {
        let path = root.join(name);
        std::fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn sibling_folders_are_separate_projects_and_a_known_one_is_not_written_again() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let svc = SocialMemoryService::new(&mem);
        let tmp = TempDir::new();
        let (app, site) = (folder(&tmp.0, "work/clients/shop/app"), folder(&tmp.0, "work/clients/shop/app-site"));
        assert!(svc.remember_project(true, &app, "pt-BR", 1).unwrap().is_some());
        svc.remember_project(true, &site, "pt-BR", 2).unwrap();
        assert!(svc.remember_project(true, &app, "pt-BR", 3).unwrap().is_none(), "usar de novo não reabre a revisão da semana");
        // Um fato comum parecido não pode trocar o texto de uma pasta e deixar o caminho antigo.
        svc.add_fact(true, AddFactInput { fact: format!("Projeto app: {}-old", app.display()), ..Default::default() }, 4).unwrap();
        assert_eq!(paths(&svc), vec![site.to_string_lossy().to_string(), app.to_string_lossy().to_string()]);
        assert!(svc.project_folders().unwrap()[1].fact.ends_with(&*app.to_string_lossy()));
    }

    #[test]
    fn a_moved_project_replaces_the_folder_that_is_gone_but_a_namesake_stays() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let svc = SocialMemoryService::new(&mem);
        let tmp = TempDir::new();
        let (old, namesake, new) = (folder(&tmp.0, "a/mika"), folder(&tmp.0, "b/mika"), folder(&tmp.0, "c/mika"));
        svc.remember_project(true, &old, "pt-BR", 1).unwrap();
        svc.remember_project(true, &namesake, "pt-BR", 2).unwrap();
        std::fs::remove_dir(&old).unwrap();
        svc.remember_project(true, &new, "pt-BR", 3).unwrap();
        assert_eq!(paths(&svc), vec![new.to_string_lossy().to_string(), namesake.to_string_lossy().to_string()]);
    }

    #[test]
    fn nothing_is_kept_with_memory_off_or_for_a_folder_without_a_name() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let svc = SocialMemoryService::new(&mem);
        svc.remember_project(false, Path::new("/home/ana/loja"), "pt-BR", 1).unwrap();
        svc.remember_project(true, Path::new("/"), "pt-BR", 1).unwrap();
        svc.remember_project(true, Path::new("D:\\"), "pt-BR", 1).unwrap();
        assert!(paths(&svc).is_empty());
    }

    /// A consulta por dono para nos 300 fatos mais novos: a pasta guardada uma vez só sumia depois deles.
    #[test]
    fn an_old_project_outlives_hundreds_of_newer_facts() {
        let mem = MemoryStore::open_in_memory().unwrap();
        let svc = SocialMemoryService::new(&mem);
        svc.remember_project(true, Path::new("/home/ana/loja"), "pt-BR", 1).unwrap();
        for i in 0..301 {
            let fact = LearnedFact { id: format!("f{i}"), predicate: None, object: None, updated_at: i + 2, ..svc.get_graph().unwrap().facts.remove(0) };
            store::upsert(&mem, SOCIAL_TABLE_FACTS, &fact.id, fact.updated_at as f64, &fact).unwrap();
        }
        assert_eq!(paths(&svc), vec!["/home/ana/loja"]);
    }

    #[test]
    fn the_name_comes_from_the_folder_on_either_kind_of_path() {
        assert_eq!(project_name("D:\\Solutions\\mika"), "mika");
        assert_eq!(project_name("/home/ana/loja virtual/"), "loja virtual");
    }
}
