//! A mensagem que o usuário lê quando um turno de chat falha. Antes, `send.rs` colava
//! `err.to_string()` no chat: texto cru do provedor, em português fixo, e — no Gemini — com a URL da
//! requisição inteira, `?key=<segredo>` incluso. Aqui o erro vira uma frase localizada
//! (`settings::t`, chaves `chat.error.*`) e o que sobra de detalhe passa por `log_redact::redact`.
//!
//! A classificação lê o texto CRU só para decidir a chave; nada dele é mostrado sem redação.

use crate::modules::brain::turn::TurnError;
use crate::modules::llm::is_self_hosted;
use crate::modules::llm::provider_health::{extract_http_status, is_context_overflow, is_data_policy_mismatch};
use crate::modules::settings::{t, tf};
use crate::modules::system::log_redact::redact;

/// Teto do detalhe técnico anexado ao erro genérico — o suficiente para diagnosticar, não para
/// despejar o corpo de uma resposta HTTP inteira no balão.
const DETAIL_MAX_CHARS: usize = 200;

const NETWORK_MARKERS: [&str; 8] = ["error sending request", "connection refused", "connect error", "dns", "timed out", "timeout", "unreachable", "connection reset"];
const KEY_MARKERS: [&str; 5] = ["api key", "api_key", "unauthorized", "authentication", "permission denied"];

/// `provider` é o provedor configurado (`ollama`, `google`, …): a mesma falha de conexão é "Ollama
/// ausente" no local e "rede" num provedor remoto.
pub(super) fn user_message(err: &TurnError, provider: &str, locale: &str) -> String {
    match err {
        TurnError::Provider(reason) | TurnError::ProviderBeforeSideEffects(reason) => provider_message(reason, provider, locale),
        // Stopping is what the user asked for, not an internal error to be read out ("turno abortado").
        TurnError::Aborted => t("chat.stopped", locale),
        other => redact(&other.to_string()),
    }
}

fn provider_message(reason: &str, provider: &str, locale: &str) -> String {
    match classify(reason, provider) {
        Some(key) => advice(key, "settings.llm.tab.label", locale),
        None => {
            let detail: String = redact(reason).chars().take(DETAIL_MAX_CHARS).collect();
            format!("{} ({detail})", t("chat.error.generic", locale))
        }
    }
}

/// `screen` is the label key of the tab where this model is chosen.
fn advice(key: &str, screen: &str, locale: &str) -> String {
    tf(key, locale, &[("screen", &t(screen, locale))])
}

/// The Settings test buttons say what to do and keep the raw detail: whoever clicks "Testar" is
/// diagnosing. The caller redacts, since the detail can carry the request URL.
pub(crate) fn with_advice(reason: &str, provider: &str, screen: &str, locale: &str) -> String {
    match classify(reason, provider) {
        Some(key) => format!("{} ({reason})", advice(key, screen, locale)),
        None => reason.to_string(),
    }
}

/// The provider refused the credential (as opposed to being down).
pub(super) fn is_invalid_key(reason: &str) -> bool {
    let lower = reason.to_lowercase();
    // A firewall refusing the socket also says "permission denied", but as an error of the system.
    let from_provider = !lower.contains("os error");
    matches!(http_status(reason), Some(401 | 403)) || from_provider && KEY_MARKERS.iter().any(|marker| lower.contains(marker))
}

/// Chat and vision errors carry the status in rig's format; the embedding fetchers write `failed (404)`.
fn http_status(reason: &str) -> Option<u16> {
    extract_http_status(reason).or_else(|| reason.split("failed (").nth(1)?.split(')').next()?.parse().ok())
}

fn classify(reason: &str, provider: &str) -> Option<&'static str> {
    if is_data_policy_mismatch(reason) {
        return Some("chat.error.noZdrEndpoint");
    }
    if is_context_overflow(reason) {
        return Some("chat.error.conversationTooLong");
    }
    let by_status = match http_status(reason) {
        Some(402) => Some("chat.error.noCredits"),
        Some(404) => Some("chat.error.modelMissing"),
        Some(429) => Some("chat.error.rateLimited"),
        _ => None,
    };
    if by_status.is_some() {
        return by_status;
    }
    if is_invalid_key(reason) {
        // Um agente entra com a conta dele: não há chave na Mika para conferir.
        let has_own_login = crate::modules::llm::external_provider::get(provider).is_some();
        return Some(if has_own_login { "chat.error.agentLogin" } else { "chat.error.invalidKey" });
    }
    let lower = reason.to_lowercase();
    // It accepted the request and went silent: the server is up, the model is slow. "Start Ollama" misled.
    if is_self_hosted(provider) && lower.contains("timed out") && !lower.contains("connect") {
        return Some("chat.error.modelTooSlow");
    }
    if NETWORK_MARKERS.iter().any(|marker| lower.contains(marker)) {
        return Some(if provider == "ollama" { "chat.error.ollamaMissing" } else { "chat.error.network" });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn provider(reason: &str) -> TurnError {
        TurnError::Provider(reason.to_string())
    }

    const GEMINI_URL: &str = "https://generativelanguage.googleapis.com/v1beta/models/m:streamGenerateContent?key=SEGREDO123&alt=sse";

    #[test]
    fn a_network_failure_on_a_remote_provider_is_the_network_message_without_the_url_key() {
        let message = user_message(&provider(&format!("HttpError: error sending request for url ({GEMINI_URL})")), "google", "pt-BR");
        assert_eq!(message, t("chat.error.network", "pt-BR"));
        assert!(!message.contains("SEGREDO123"), "{message}");
    }

    #[test]
    fn a_rejected_key_is_the_invalid_key_message_whatever_the_status_text_says() {
        let by_status = format!("HttpError: Invalid status code 403 Forbidden with message: denied for {GEMINI_URL}");
        let by_text = "Invalid status code 400 Bad Request with message: API key not valid. Please pass a valid API key.";
        for reason in [by_status.as_str(), by_text] {
            let message = user_message(&provider(reason), "google", "en-US");
            assert_eq!(message, t("chat.error.invalidKey", "en-US"), "{reason}");
            assert!(!message.contains("SEGREDO123"), "{message}");
        }
    }

    /// "Confira a chave" mandaria o usuário procurar um campo que não existe para esse provedor.
    #[test]
    fn a_refused_login_of_an_agent_provider_points_to_the_agent_and_not_to_a_key() {
        let _ = crate::modules::features::modules();
        let message = user_message(&provider("AI_APICallError: Unauthorized"), "acp", "en-US");
        assert_eq!(message, t("chat.error.agentLogin", "en-US"));
    }

    #[test]
    fn the_same_connection_failure_is_ollama_missing_only_for_the_local_provider() {
        let reason = "HttpError: error sending request for url (http://localhost:11434/api/chat): Connection refused";
        assert_eq!(user_message(&provider(reason), "ollama", "en-US"), t("chat.error.ollamaMissing", "en-US"));
        assert_eq!(user_message(&provider(reason), "openrouter", "en-US"), t("chat.error.network", "en-US"));
    }

    #[test]
    fn a_connection_refused_by_the_system_is_not_a_wrong_key() {
        let reason = "HttpError: error sending request: tcp connect error: Permission denied (os error 13)";
        assert_eq!(user_message(&provider(reason), "openrouter", "en-US"), t("chat.error.network", "en-US"));
    }

    /// The failure text of a real request to `base_url`, from a client that gives up after `patience`.
    async fn failure_of(base_url: &str, patience: Duration) -> String {
        use crate::modules::brain::turn::provider_error_text;
        use rig_core::completion::CompletionRequest;
        let client = crate::modules::llm::client_with_read_timeout(patience);
        let model = rig_core::providers::ollama::OllamaConfig::new()
            .with_base_url(base_url)
            .connect(rig_reqwest::ReqwestClient::from(client))
            .native_completion("m")
            .erase();
        match model.stream(CompletionRequest::new("oi")) {
            Ok(stream) => provider_error_text(&stream.finish().await.err().expect("the server never answers")),
            Err(error) => provider_error_text(&error),
        }
    }

    // A long prompt on a CPU takes minutes before the first byte: the user was told to start an Ollama
    // that was running.
    #[tokio::test]
    async fn a_server_that_accepts_and_goes_silent_is_a_slow_model_and_a_closed_port_is_a_missing_ollama() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let silent = failure_of(&format!("http://{}", listener.local_addr().unwrap()), Duration::from_millis(200)).await;
        assert_eq!(user_message(&provider(&silent), "ollama", "pt-BR"), t("chat.error.modelTooSlow", "pt-BR"), "{silent}");
        assert_eq!(user_message(&provider(&silent), "google", "pt-BR"), t("chat.error.network", "pt-BR"), "{silent}");

        let closed = listener.local_addr().unwrap();
        drop(listener);
        // Windows retries a closed local port for about two seconds before it reports the refusal.
        let refused = failure_of(&format!("http://{closed}"), Duration::from_secs(30)).await;
        assert_eq!(user_message(&provider(&refused), "ollama", "pt-BR"), t("chat.error.ollamaMissing", "pt-BR"), "{refused}");
    }

    #[test]
    fn an_unclassified_failure_keeps_a_redacted_and_capped_detail() {
        let reason = format!("modelo recusou o pedido ({GEMINI_URL}) {}", "x".repeat(500));
        let message = user_message(&provider(&reason), "google", "en-US");
        assert!(message.starts_with(&t("chat.error.generic", "en-US")), "{message}");
        assert!(message.contains("modelo recusou"), "o detalhe ajuda a diagnosticar: {message}");
        assert!(!message.contains("SEGREDO123"), "{message}");
        assert!(message.chars().count() < t("chat.error.generic", "en-US").chars().count() + DETAIL_MAX_CHARS + 5, "{message}");
    }

    /// B2: OpenRouter sem endpoint ZDR (404) caía em `chat.error.generic` com o JSON cru — a pessoa
    /// não sabia que bastava trocar de modelo. Agora a frase é acionável, nos 10 locales.
    #[test]
    fn a_model_without_a_zdr_endpoint_gets_an_actionable_message_in_every_locale() {
        let reason = "HttpError: Invalid status code 404 Not Found with message: {\"error\":{\"message\":\"No endpoints found matching your data policy (Zero data retention). Configure: https://openrouter.ai/settings/privacy\",\"code\":404}}";
        for locale in ["en-US", "pt-BR", "es-ES", "fr-FR", "it-IT", "ja-JP", "zh-CN", "ko-KR", "ru-RU", "de-DE"] {
            let message = user_message(&provider(reason), "openrouter", locale);
            assert_eq!(message, t("chat.error.noZdrEndpoint", locale), "{locale}");
            assert_ne!(message, "chat.error.noZdrEndpoint", "{locale}: chave sem tradução");
            assert!(!message.contains("openrouter.ai"), "{locale}: {message}");
        }
    }

    #[test]
    fn the_message_follows_the_requested_locale() {
        let reason = "error sending request for url (https://api.example.com)";
        assert_ne!(user_message(&provider(reason), "google", "pt-BR"), user_message(&provider(reason), "google", "en-US"));
    }

    /// These three fell into "falhou ao responder" plus raw JSON: nothing told the user to add credits,
    /// pick another model or wait.
    #[test]
    fn credits_model_and_limit_failures_say_what_to_do_in_every_locale() {
        let cases = [
            ("ProviderResponseError: status 402 Payment Required: {}", "chat.error.noCredits"),
            ("HttpError: Invalid status code 404 Not Found with message: model \"x\" not found, try pulling it first", "chat.error.modelMissing"),
            ("OpenRouter embeddings failed (404)", "chat.error.modelMissing"),
            ("ProviderResponseError: status 429 Too Many Requests: slow down", "chat.error.rateLimited"),
            ("ProviderResponseError: status 400 Bad Request: This model's maximum context length is 8192 tokens", "chat.error.conversationTooLong"),
        ];
        for (reason, key) in cases {
            for locale in ["en-US", "pt-BR", "es-ES", "fr-FR", "it-IT", "ja-JP", "zh-CN", "ko-KR", "ru-RU", "de-DE"] {
                let chat = user_message(&provider(reason), "openrouter", locale);
                assert_eq!(chat, t(key, locale).replace("{{screen}}", &t("settings.llm.tab.label", locale)), "{reason}");
                assert_ne!(t(key, locale), key, "{locale}: missing translation");
                for tab in ["settings.llm.tab.label", "settings.vision.tab.label", "settings.embeddings.tab.label"] {
                    let message = with_advice(reason, "openrouter", tab, locale);
                    let names_tab = message.contains(&format!("> {}", t(tab, locale)));
                    assert!(names_tab && !message.contains("{{"), "{locale}: {message}");
                }
            }
        }
    }

    #[test]
    fn a_test_button_gets_the_advice_and_keeps_the_detail() {
        let reason = "Ollama embeddings failed (404)";
        let message = with_advice(reason, "ollama", "settings.embeddings.tab.label", "pt-BR");
        // Regression: Embeddings and Visão sent the user to the LLM tab, which does not pick their model.
        assert!(message.contains("Configurações > Embeddings") && message.contains(reason), "{message}");
        assert_eq!(with_advice("falha estranha", "ollama", "settings.vision.tab.label", "pt-BR"), "falha estranha");
    }

    /// Stopping is the user's own choice: it reads as such, in their language, not as an internal error.
    #[test]
    fn a_stopped_reply_is_told_in_the_language_of_the_user() {
        assert_eq!(user_message(&TurnError::Aborted, "ollama", "en-US"), "Reply stopped.");
        assert_eq!(user_message(&TurnError::Aborted, "ollama", "pt-BR"), "Resposta interrompida.");
    }
}
