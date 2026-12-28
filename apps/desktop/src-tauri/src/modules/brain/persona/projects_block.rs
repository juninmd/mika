//! Pastas dos projetos do usuário no prompt do turno: sem elas a Mika pedia o caminho de um projeto em
//! que já tinha trabalhado.

use crate::modules::brain::tools::prompts;
use crate::modules::memory::episodic::tokenize_query;
use crate::modules::memory::social::{project_name, types::LearnedFact};

const MAX_FOLDERS: usize = 10;

pub(super) fn build_projects_block(message: &str) -> String {
    let Some(social) = crate::modules::memory::social_reader() else { return String::new() };
    format_projects_block(social.project_folders().unwrap_or_default(), message)
}

/// `known` vem da mais nova para a mais antiga; os projetos citados na mensagem passam na frente.
fn format_projects_block(known: Vec<LearnedFact>, message: &str) -> String {
    let words = tokenize_query(message);
    let mut paths: Vec<String> = known.into_iter().filter_map(|fact| fact.object).collect();
    paths.sort_by_key(|path| !tokenize_query(project_name(path)).iter().any(|word| words.contains(word)));
    paths.truncate(MAX_FOLDERS);
    if paths.is_empty() {
        return String::new();
    }
    let folders = paths.iter().map(|path| format!("- {}: {path}", project_name(path))).collect::<Vec<_>>().join("\n");
    format!("\n\n{}", prompts::render(prompts::PROJECT_FOLDERS, &[("folders", &folders)]).trim_end())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(path: &str) -> LearnedFact {
        serde_json::from_value(serde_json::json!({ "id": path, "subject": "usuário", "fact": path, "confidence": 1.0, "object": path, "updatedAt": 1 })).unwrap()
    }

    #[test]
    fn the_project_the_user_names_is_there_even_when_many_newer_ones_exist() {
        let mut known: Vec<LearnedFact> = (0..MAX_FOLDERS).map(|i| folder(&format!("/work/novo-{i}"))).collect();
        known.push(folder("D:\\Solutions\\loja"));
        let block = format_projects_block(known.clone(), "arruma o login da loja");
        assert!(block.contains("\n- loja: D:\\Solutions\\loja\n- novo-0: /work/novo-0\n"), "{block}");
        assert!(!format_projects_block(known, "bora jogar").contains("loja"), "o teto vale para o que não foi citado");
        assert_eq!(format_projects_block(Vec::new(), "oi"), "");
    }
}
