//! Concessões e bloqueios permanentes de tool ("Permitir sempre" / "Negar sempre"): a chave que
//! identifica uma chamada e as três listas do `ConfigStore` que a tela de Permissões edita.
//!
//! A chave carrega o ALVO quando a ação tem um (`desktop:launch:calculadora`): "sempre" para a
//! calculadora não libera abrir qualquer app. A chave antiga sem alvo (`desktop:launch`) continua
//! valendo para quem já a tinha gravado.

use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use super::access;
use crate::config::store::ConfigStore;
use crate::modules::features::desktop;

pub const ALLOW_PATH: &str = "brain.autoApproveTools";
pub const DENY_PATH: &str = "brain.autoDenyTools";
const TIMES_PATH: &str = "brain.toolGrantTimes";
const ONCE_PATH: &str = "brain.toolOnceApprovals";
/// Aprovações "só desta vez" da mesma chave antes de o diálogo sugerir "Permitir sempre".
const SUGGEST_ALWAYS_AFTER: u64 = 2;

#[derive(Debug, PartialEq, Eq)]
pub struct GrantKeys {
    /// O que uma decisão "sempre"/"sessão" grava. `None`: o alvo não resolve para nada conhecido,
    /// então não há o que lembrar (gravar a chave sem alvo liberaria todo alvo).
    pub exact: Option<String>,
    /// Chave larga gravada por versões anteriores, ainda honrada na leitura.
    pub legacy: Option<String>,
}

pub fn grant_keys(name: &str, args: &Value) -> GrantKeys {
    let clean_name = super::registry::ToolRegistry::normalize_name(name);
    let action = args.get("action").and_then(Value::as_str);
    let Some(action) = action.filter(|_| access::has_action_scoped_risk(&clean_name)) else {
        return GrantKeys { exact: Some(clean_name), legacy: None };
    };
    let by_action = format!("{clean_name}:{action}");
    let target = args.get("target").and_then(Value::as_str);
    let about = |target: Option<String>| target.map(|target| format!("{by_action}:{target}"));
    match (clean_name.as_str(), action) {
        ("desktop", "launch") => GrantKeys { exact: about(target.and_then(desktop::launch_grant_target)), legacy: Some(by_action) },
        ("desktop", "close") => GrantKeys { exact: about(target.and_then(desktop::close::grant_target)), legacy: None },
        _ => GrantKeys { exact: Some(by_action), legacy: None },
    }
}

fn listed(store: &ConfigStore, path: &str) -> Vec<Value> {
    store.get(path).and_then(|value| value.as_array().cloned()).unwrap_or_default()
}

/// A chave exata ou a larga antiga está na lista `path`.
pub fn is_listed(store: Option<&ConfigStore>, path: &str, keys: &GrantKeys) -> bool {
    let Some(store) = store else { return false };
    let entries = listed(store, path);
    let holds = |key: &str| entries.iter().filter_map(Value::as_str).any(|entry| entry == key || is_older_name(entry, key));
    [&keys.exact, &keys.legacy].into_iter().flatten().any(|key| holds(key))
}

const LAUNCH_PREFIX: &str = "desktop:launch:";

/// Up to Dec/2026 the key had the executable (`calc.exe`), not the app's name: a "never" saved then
/// must keep holding.
fn is_older_name(entry: &str, key: &str) -> bool {
    let (Some(older), Some(target)) = (entry.strip_prefix(LAUNCH_PREFIX), key.strip_prefix(LAUNCH_PREFIX)) else { return false };
    crate::modules::features::desktop::launch_grant_target(older).as_deref() == Some(target)
}

/// Grava `key` em `path` com a data da decisão. Falha de escrita só perde a memória da decisão:
/// a próxima chamada pergunta de novo.
pub fn remember(store: &ConfigStore, path: &str, key: &str) {
    let mut entries = listed(store, path);
    if entries.iter().any(|entry| entry.as_str() == Some(key)) {
        return;
    }
    entries.push(json!(key));
    if let Err(error) = store.set(path, Value::Array(entries)) {
        log::warn!("could not persist the tool decision in {path}: {error}");
        return;
    }
    let mut times = store.get(TIMES_PATH).and_then(|value| value.as_object().cloned()).unwrap_or_default();
    let now_ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|elapsed| elapsed.as_millis() as u64).unwrap_or_default();
    times.insert(key.to_string(), json!(now_ms));
    let _ = store.set(TIMES_PATH, Value::Object(times));
    // Decidido para sempre: a contagem que levava à sugestão não tem mais o que sugerir.
    let mut counts = once_counts(store);
    if counts.remove(key).is_some() {
        let _ = store.set(ONCE_PATH, Value::Object(counts));
    }
}

fn once_counts(store: &ConfigStore) -> serde_json::Map<String, Value> {
    store.get(ONCE_PATH).and_then(|value| value.as_object().cloned()).unwrap_or_default()
}

/// O usuário já aprovou `key` "só desta vez" vezes o bastante para valer sugerir "sempre".
pub fn should_suggest_always(store: Option<&ConfigStore>, key: &str) -> bool {
    store.is_some_and(|store| once_counts(store).get(key).and_then(Value::as_u64).unwrap_or(0) >= SUGGEST_ALWAYS_AFTER)
}

/// Conta mais uma aprovação "só desta vez" de `key`. Persistida: quem abre a calculadora uma vez
/// por dia nunca juntaria aprovações numa sessão só.
pub fn count_once(store: &ConfigStore, key: &str) {
    let mut counts = once_counts(store);
    let seen = counts.get(key).and_then(Value::as_u64).unwrap_or(0);
    counts.insert(key.to_string(), json!(seen + 1));
    let _ = store.set(ONCE_PATH, Value::Object(counts));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A chave de concessão é o que separa "aprovei ver a janela" de "aprovei executar binário".
    /// Sem o sufixo de ação, um `scope: 'always'` em `desktop:window` liberaria `desktop:launch`
    /// para sempre — escalada de privilégio por reuso de chave.
    #[test]
    fn the_grant_key_carries_the_action_for_action_scoped_tools() {
        let exact = |name: &str, args: Value| grant_keys(name, &args).exact;
        assert_eq!(exact("desktop", json!({ "action": "window" })).as_deref(), Some("desktop:window"));
        assert_eq!(exact("clear_history", json!({})).as_deref(), Some("clear_history"));
        // Sem `action` legível, cai para o nome — nunca para uma chave inventada.
        assert_eq!(exact("desktop", json!({})).as_deref(), Some("desktop"));
    }

    /// "Always" for the calculator, clicked on a card, must not let a page have the text editor closed.
    #[test]
    fn a_close_key_carries_the_program() {
        let exact = |target: &str| grant_keys("desktop", &json!({ "action": "close", "target": target })).exact;
        assert_eq!(exact(" Calc.exe").as_deref(), Some("desktop:close:calc"));
        assert_eq!(exact("  "), None);
    }

    /// Site vira o host (sem caminho/consulta): "sempre abrir o YouTube" não é "sempre abrir esta URL".
    #[test]
    fn a_launch_key_carries_the_resolved_target_and_never_an_unknown_one() {
        let keys = grant_keys("desktop", &json!({ "action": "launch", "target": "https://www.youtube.com/watch?v=1" }));
        assert_eq!(keys.exact.as_deref(), Some("desktop:launch:site:youtube.com"));
        assert_eq!(keys.legacy.as_deref(), Some("desktop:launch"));
        // "Sempre" para https://youtube.com não cobre outra porta nem http puro.
        let other_door = grant_keys("desktop", &json!({ "action": "launch", "target": "http://youtube.com:8080/x" }));
        assert_eq!(other_door.exact.as_deref(), Some("desktop:launch:site:http://youtube.com:8080"));

        let unknown = grant_keys("desktop", &json!({ "action": "launch", "target": "definitely-not-an-app" }));
        assert_eq!(unknown.exact, None, "alvo desconhecido não pode virar concessão larga");
    }

    #[test]
    fn a_decision_saved_with_the_executable_still_covers_the_app() {
        assert!(is_older_name("desktop:launch:calc.exe", "desktop:launch:calculadora"));
        assert!(!is_older_name("desktop:launch:firefox", "desktop:launch:calculadora"));
        assert!(!is_older_name("desktop:window", "desktop:launch:calculadora"));
    }
}
