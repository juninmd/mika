//! Porte MÍNIMO de `GoalsService.addGoal` (`services/brain/services/brain-goals.service.ts`) —
//! só o suficiente para [`super::run_reflection`] chamar depois de uma reflexão bem avaliada
//! (`Events.REFLECTED` → `addReflectionGoals` em `brain-event-handlers.ts`).
//!
//! **Lado de LEITURA — RESOLVIDO em rodada posterior**: `getBrainContext()` (TS) injeta `goals`
//! ativas no `dynamicContext` pull-based do turno de chat regular (via `ContextRegistry`, não o
//! prompt raw). [`get_active_goals`] agora tem chamador real:
//! `brain::persona::build_goals_context_block` (`persona/mod.rs`), no MESMO lugar que
//! `gaming_context`/`slang_context` já injetam — mesmo formato do TS (`getBrainContext`), 3 metas de
//! maior prioridade.
//!
//! `dedupeBy` de tags e o resto do CRUD (`addSubtask`/`completeGoal`/`updateGoal`/...) ficam de
//! fora: nenhum chamador em Rust os precisa ainda, e "mínimo" aqui significa só `addGoal`.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::modules::memory::MemoryStore;

/// Chave de hash única para todas as metas — mesmo padrão de armazenamento que
/// `memory::social::store` usa para fatos (uma tabela lógica, um campo por `id`).
const GOALS_KEY: &str = "brain:goals";

/// = `SIMILARITY_THRESHOLD` (`brain.types.ts`): abaixo disso, uma observação nova vira meta nova.
const SIMILARITY_THRESHOLD: f64 = 0.6;

/// Teto do texto de uma meta criada pelo usuário: o bloco vai em todo turno, então uma descrição
/// gigante viraria prompt inteiro.
pub const MAX_GOAL_DESCRIPTION_CHARS: usize = 160;
pub const MIN_GOAL_PRIORITY: f64 = 0.0;
pub const MAX_GOAL_PRIORITY: f64 = 10.0;

const REFLECTION_PREFIX: &str = "Improve based on self-reflection: ";

/// Monta a descrição de uma meta vinda da reflexão dentro do teto de `validate_goal`.
pub fn reflection_goal_description(observation: &str) -> String {
    let budget = MAX_GOAL_DESCRIPTION_CHARS.saturating_sub(REFLECTION_PREFIX.chars().count());
    let clipped: String = observation.trim().chars().take(budget).collect();
    format!("{REFLECTION_PREFIX}{}", clipped.trim_end())
}

/// Valida e normaliza (trim) o texto e a prioridade de uma meta. Devolve a descrição já limpa.
pub fn validate_goal(description: &str, priority: f64) -> Result<String, String> {
    let description = description.trim();
    let chars = description.chars().count();
    if chars == 0 {
        return Err("goal description is required".to_string());
    }
    if chars > MAX_GOAL_DESCRIPTION_CHARS {
        return Err(format!("goal description must be at most {MAX_GOAL_DESCRIPTION_CHARS} characters"));
    }
    if !priority.is_finite() || !(MIN_GOAL_PRIORITY..=MAX_GOAL_PRIORITY).contains(&priority) {
        return Err(format!("goal priority must be between {MIN_GOAL_PRIORITY} and {MAX_GOAL_PRIORITY}"));
    }
    Ok(description.to_string())
}

/// Porte reduzido de `GoalEntry` (`brain.types.ts`) — só os campos que `addGoal` preenche;
/// `completed`/`progress`/`subtasks`/`deadline`/`tags` do TS não têm chamador em Rust ainda.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GoalEntry {
    pub id: String,
    pub description: String,
    pub priority: f64,
    pub created_at: i64,
}

/// Porte de `normalizeText` + `textSimilarity` (`brain-similarity.ts`): interseção sobre união dos
/// conjuntos de palavras (Jaccard), depois de baixar caixa e tirar pontuação.
fn text_similarity(a: &str, b: &str) -> f64 {
    let normalize = |text: &str| -> Vec<String> {
        text.to_lowercase().chars().filter(|c| c.is_alphanumeric() || c.is_whitespace()).collect::<String>().split_whitespace().map(str::to_string).collect()
    };
    let words_a: std::collections::HashSet<String> = normalize(a).into_iter().collect();
    let words_b: std::collections::HashSet<String> = normalize(b).into_iter().collect();
    let intersection = words_a.intersection(&words_b).count();
    let union = words_a.len() + words_b.len() - intersection;
    if union == 0 {
        0.0
    } else {
        intersection as f64 / union as f64
    }
}

fn read_goals(mem: &MemoryStore) -> Result<HashMap<String, GoalEntry>, String> {
    let raw = mem.h_get_all(GOALS_KEY)?;
    Ok(raw.into_iter().filter_map(|(id, json)| serde_json::from_str::<GoalEntry>(&json).ok().map(|g| (id, g))).collect())
}

/// Porte de `GoalsService.addGoal` (sem `tags`/`deadline`, sem chamador em Rust): existe meta
/// similar (`text_similarity >= SIMILARITY_THRESHOLD`) → só sobe a prioridade se a nova for maior;
/// senão → grava meta nova. Mesma regra de dedup do TS, sem o CRUD que ninguém chama ainda.
pub fn add_goal(mem: &MemoryStore, id: &str, description: &str, priority: f64, now_ms: i64) -> Result<(), String> {
    let description = validate_goal(description, priority)?;
    let mut goals = read_goals(mem)?;

    if let Some(existing) = goals.values_mut().find(|g| text_similarity(&g.description, &description) >= SIMILARITY_THRESHOLD) {
        if priority > existing.priority {
            existing.priority = priority;
            let json = serde_json::to_string(existing).map_err(|e| e.to_string())?;
            let existing_id = existing.id.clone();
            mem.h_set(GOALS_KEY, &existing_id, &json)?;
        }
        return Ok(());
    }

    let entry = GoalEntry { id: id.to_string(), description, priority, created_at: now_ms };
    let json = serde_json::to_string(&entry).map_err(|e| e.to_string())?;
    mem.h_set(GOALS_KEY, id, &json)
}

/// Remove uma meta pelo id, sem tocar nas outras nem em nenhum outro dado do `MemoryStore`.
/// `Ok(false)` quando o id não existe.
pub fn delete_goal(mem: &MemoryStore, id: &str) -> Result<bool, String> {
    Ok(mem.h_del(GOALS_KEY, id)? > 0)
}

/// Todas as metas gravadas — sem filtro de `completed` (o campo não existe neste porte reduzido).
/// Chamada por `brain::persona::build_goals_context_block` a cada turno de chat (ver o cabeçalho do
/// arquivo), e pelos testes abaixo para provar que `add_goal` gravou de verdade.
pub fn get_active_goals(mem: &MemoryStore) -> Result<Vec<GoalEntry>, String> {
    let mut goals: Vec<GoalEntry> = read_goals(mem)?.into_values().collect();
    goals.sort_by(|a, b| {
        b.priority
            .partial_cmp(&a.priority)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.created_at.cmp(&b.created_at))
            .then_with(|| a.id.cmp(&b.id))
    });
    Ok(goals)
}

/// Apaga TODAS as metas — `del` sobre a MESMA chave que `h_set`/`h_get_all` usam, então nenhum
/// campo sobrevive. Usado por `features::privacy::clear`.
pub fn clear_goals(mem: &MemoryStore) -> Result<(), String> {
    mem.del(GOALS_KEY).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> MemoryStore {
        MemoryStore::open_in_memory().unwrap()
    }

    #[test]
    fn clear_goals_removes_every_field_of_the_hash() {
        let mem = store();
        add_goal(&mem, "g1", "aprender rust", 0.5, 1000).unwrap();
        add_goal(&mem, "g2", "terminar o jogo", 0.9, 1000).unwrap();
        assert_eq!(get_active_goals(&mem).unwrap().len(), 2, "setup: as 2 metas precisam existir antes do clear");

        clear_goals(&mem).unwrap();

        assert!(get_active_goals(&mem).unwrap().is_empty(), "metas sobreviveram ao clear_goals");
    }

    #[test]
    fn text_similarity_e_1_para_frases_identicas() {
        assert_eq!(text_similarity("seja mais direta", "seja mais direta"), 1.0);
    }

    #[test]
    fn text_similarity_e_0_sem_nenhuma_palavra_em_comum() {
        assert_eq!(text_similarity("gosta de rpg", "detesta futebol americano"), 0.0);
    }

    #[test]
    fn text_similarity_ignora_pontuacao_e_caixa() {
        let a = text_similarity("Seja mais Direta!", "seja mais direta");
        assert_eq!(a, 1.0);
    }

    #[test]
    fn add_goal_grava_uma_meta_nova() {
        let mem = store();
        add_goal(&mem, "auto-reflect-1", "Improve based on self-reflection: ser mais direta", 6.0, 1000).unwrap();

        let goals = get_active_goals(&mem).unwrap();
        assert_eq!(goals.len(), 1);
        assert_eq!(goals[0].description, "Improve based on self-reflection: ser mais direta");
        assert_eq!(goals[0].priority, 6.0);
    }

    /// Mesma regra do TS: meta parecida existente não duplica, só sobe prioridade se a nova for maior.
    #[test]
    fn add_goal_funde_com_meta_parecida_em_vez_de_duplicar() {
        let mem = store();
        add_goal(&mem, "auto-reflect-1", "Improve based on self-reflection: ser mais direta", 4.0, 1000).unwrap();
        add_goal(&mem, "auto-reflect-2", "Improve based on self-reflection: ser mais direta e objetiva", 8.0, 2000).unwrap();

        let goals = get_active_goals(&mem).unwrap();
        assert_eq!(goals.len(), 1, "meta parecida não deveria duplicar");
        assert_eq!(goals[0].priority, 8.0, "prioridade maior da nova deveria vencer");
    }

    #[test]
    fn add_goal_nao_abaixa_prioridade_quando_a_nova_e_menor() {
        let mem = store();
        add_goal(&mem, "auto-reflect-1", "ser mais direta", 8.0, 1000).unwrap();
        add_goal(&mem, "auto-reflect-2", "ser mais direta", 2.0, 2000).unwrap();

        let goals = get_active_goals(&mem).unwrap();
        assert_eq!(goals.len(), 1);
        assert_eq!(goals[0].priority, 8.0);
    }

    #[test]
    fn add_goal_grava_metas_distintas_separadamente() {
        let mem = store();
        add_goal(&mem, "auto-reflect-1", "ser mais direta", 6.0, 1000).unwrap();
        add_goal(&mem, "auto-reflect-2", "falar menos sobre política", 7.0, 2000).unwrap();

        let goals = get_active_goals(&mem).unwrap();
        assert_eq!(goals.len(), 2);
    }

    #[test]
    fn get_active_goals_ordena_da_maior_prioridade_para_a_menor() {
        let mem = store();
        add_goal(&mem, "g1", "aprender rust", 3.0, 1000).unwrap();
        add_goal(&mem, "g2", "terminar o jogo", 9.0, 1000).unwrap();
        add_goal(&mem, "g3", "dormir cedo", 6.0, 1000).unwrap();

        let descriptions: Vec<String> = get_active_goals(&mem).unwrap().into_iter().map(|g| g.description).collect();
        assert_eq!(descriptions, ["terminar o jogo", "dormir cedo", "aprender rust"]);
    }

    #[test]
    fn delete_goal_remove_so_a_meta_pedida_sem_tocar_no_resto_do_store() {
        let mem = store();
        mem.h_set("social:facts", "f1", "{\"fact\":\"gosta de rust\"}").unwrap();
        add_goal(&mem, "g1", "ser mais direta", 8.0, 1000).unwrap();
        add_goal(&mem, "g2", "falar menos sobre política", 6.0, 1000).unwrap();

        assert!(delete_goal(&mem, "g1").unwrap());
        assert!(!delete_goal(&mem, "g1").unwrap(), "apagar duas vezes o mesmo id não pode fingir sucesso");

        let left: Vec<String> = get_active_goals(&mem).unwrap().into_iter().map(|g| g.id).collect();
        assert_eq!(left, ["g2"]);
        assert_eq!(mem.h_get_all("social:facts").unwrap().len(), 1, "outra chave do store não é tocada");
    }

    #[test]
    fn add_goal_recusa_texto_vazio_ou_acima_do_teto_e_prioridade_fora_da_faixa() {
        let mem = store();
        assert_eq!(add_goal(&mem, "g1", "   ", 5.0, 1000), Err("goal description is required".into()));
        let long = "a".repeat(MAX_GOAL_DESCRIPTION_CHARS + 1);
        assert!(add_goal(&mem, "g1", &long, 5.0, 1000).is_err());
        assert!(add_goal(&mem, "g1", "ser mais direta", -0.1, 1000).is_err());
        assert!(add_goal(&mem, "g1", "ser mais direta", 10.1, 1000).is_err());
        assert!(add_goal(&mem, "g1", "ser mais direta", f64::NAN, 1000).is_err());
        assert!(get_active_goals(&mem).unwrap().is_empty(), "meta inválida não pode ser gravada");
    }

    #[test]
    fn reflection_goal_description_corta_a_observacao_dentro_do_teto() {
        let short = reflection_goal_description("  ser mais direta  ");
        assert_eq!(short, "Improve based on self-reflection: ser mais direta");

        let long = reflection_goal_description(&"a".repeat(300));
        assert_eq!(long.chars().count(), MAX_GOAL_DESCRIPTION_CHARS);
        assert!(long.starts_with("Improve based on self-reflection: "));
        assert!(validate_goal(&long, 8.0).is_ok(), "a meta da reflexão não pode ser recusada pelo próprio teto");
    }

    #[test]
    fn add_goal_aceita_os_extremos_e_guarda_o_texto_sem_espacos_nas_pontas() {
        let mem = store();
        let exact = "b".repeat(MAX_GOAL_DESCRIPTION_CHARS);
        add_goal(&mem, "g1", &format!("  {exact}  "), 10.0, 1000).unwrap();
        add_goal(&mem, "g2", "outra meta", 0.0, 1000).unwrap();

        let goals = get_active_goals(&mem).unwrap();
        assert_eq!(goals.len(), 2);
        assert_eq!(goals[0].description.chars().count(), MAX_GOAL_DESCRIPTION_CHARS);
        assert!(!goals[0].description.starts_with(' '));
        assert_eq!(goals[1].priority, 0.0);
    }
}
