//! "Palavras que você usa" (`voice.vocabulary`): nomes de jogos, amigos e projetos que o STT erra.
//!
//! A lista vira o PROMPT do reconhecedor — o mesmo recurso do Whisper original
//! (`<|startofprev|>` + texto antes da transcrição, `inference::whisper`) e o campo `prompt` das APIs
//! Groq/OpenAI (`stt_cloud`). Não reescreve o texto depois: o modelo ouve com as palavras em mente e
//! decide; uma troca por similaridade de letras trocaria palavras certas por erradas.
//!
//! Parakeet e Nemotron não têm prompt, então a lista não muda nada neles (a tela de voz avisa).
//! A ideia veio do "Words you use" do Versailles (graseeel/Versailles, Apache-2.0); nenhum código
//! foi copiado.

use crate::config::store::ConfigStore;

pub(crate) const VOCABULARY_PATH: &str = "voice.vocabulary";
/// Teto do prompt montado. O Whisper aceita até 223 tokens de contexto anterior; 400 caracteres
/// ficam bem abaixo e deixam a janela para o que a pessoa falou.
const MAX_PROMPT_CHARS: usize = 400;

/// Separa por vírgula, ponto e vírgula ou quebra de linha; tira espaços, vazios e repetidos
/// (sem diferenciar maiúscula), na ordem em que a pessoa escreveu.
pub(crate) fn parse(raw: &str) -> Vec<String> {
    let mut words: Vec<String> = Vec::new();
    for item in raw.split([',', ';', '\n']).map(str::trim).filter(|w| !w.is_empty()) {
        if !words.iter().any(|w| w.eq_ignore_ascii_case(item)) {
            words.push(item.to_string());
        }
    }
    words
}

/// O texto do prompt (`"Pobrelingo, Canto Widget, juninmd"`), cortado em palavra inteira no teto.
pub(crate) fn prompt_from(raw: &str) -> Option<String> {
    let mut prompt = String::new();
    for word in parse(raw) {
        let extra = if prompt.is_empty() { word.len() } else { word.len() + 2 };
        if prompt.len() + extra > MAX_PROMPT_CHARS {
            break;
        }
        if !prompt.is_empty() {
            prompt.push_str(", ");
        }
        prompt.push_str(&word);
    }
    (!prompt.is_empty()).then_some(prompt)
}

pub(crate) fn resolve(store: &ConfigStore) -> Option<String> {
    store.get(VOCABULARY_PATH).and_then(|v| v.as_str().map(str::to_string)).and_then(|raw| prompt_from(&raw))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_splits_trims_and_drops_repeats_keeping_the_order() {
        assert_eq!(parse(" Pobrelingo, canto widget;\njuninmd,, POBRELINGO "), vec!["Pobrelingo", "canto widget", "juninmd"]);
    }

    #[test]
    fn an_empty_list_is_no_prompt() {
        assert_eq!(prompt_from(""), None);
        assert_eq!(prompt_from(" , ;\n "), None);
    }

    #[test]
    fn the_prompt_joins_with_commas_and_stops_at_a_whole_word() {
        assert_eq!(prompt_from("Pobrelingo\nCanto Widget").as_deref(), Some("Pobrelingo, Canto Widget"));
        let long: String = (0..200).map(|i| format!("palavra{i}")).collect::<Vec<_>>().join(",");
        let prompt = prompt_from(&long).unwrap();
        assert!(prompt.len() <= MAX_PROMPT_CHARS);
        assert!(prompt.ends_with(|c: char| c.is_ascii_digit()), "corta em palavra inteira: {prompt}");
    }

    #[test]
    fn the_setting_is_declared_in_the_voice_schema() {
        assert!(crate::config::schemas::registry().validate(VOCABULARY_PATH, &serde_json::json!("Pobrelingo")).is_ok());
    }
}
