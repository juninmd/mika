//! `mika:plugin-test` for the two tabs of this plugin. Integrações asks each connection that is on
//! who it is; Agentes de código starts the default agent, the same probe as its own "Testar".
//! Webhooks are only counted: testing one delivers a message to somebody else's server, and each has
//! its own button for that.

use std::path::Path;
use std::time::Duration;

use serde_json::{json, Value};

use super::acp::probe::probe_denied;
use super::acp::process::{start_limit, validate_cwd_path};
use super::acp::{resolve_selection_inner, CallSelection, ContextSelection};
use super::settings::{self, ApiSettings, BridgeSettings, Settings};
use super::{discord, telegram};
use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::switched_off;

const AGENT_START: Duration = Duration::from_secs(60);
const API_TIMEOUT: Duration = Duration::from_secs(5);

pub async fn run(store: &ConfigStore, data_dir: &Path, tab_id: Option<&str>) -> Value {
    let settings = settings::load(data_dir, store);
    if let Some(message) = nothing_set_up(&settings, tab_id) {
        return switched_off(message);
    }
    let result = if tab_id == Some("acp") { test_agent(store, &settings, data_dir).await } else { test_connections(store, &settings).await };
    json!({ "ok": result.is_ok(), "message": result.unwrap_or_else(|error| error) })
}

fn nothing_set_up(settings: &Settings, tab_id: Option<&str>) -> Option<&'static str> {
    if tab_id == Some("acp") {
        return settings.acp_agents.is_empty().then_some("Nenhum agente de código configurado. Adicione um nesta aba.");
    }
    let any = settings.api.enabled || settings.telegram.enabled || settings.discord.enabled || !settings.webhooks.is_empty();
    (!any).then_some("Nenhuma integração ligada. Ligue a API local, um webhook, o Telegram ou o Discord nesta aba.")
}

async fn test_agent(store: &ConfigStore, settings: &Settings, data_dir: &Path) -> Result<String, String> {
    let cwd = validate_cwd_path(data_dir)?;
    let chosen = resolve_selection_inner(settings, Some(&cwd), &CallSelection::default(), &ContextSelection::default())?;
    // The agent process talks to its own cloud, and `npx` ones download on first start.
    if crate::modules::privacy::is_offline_mode_enabled(store) {
        return Err(format!("{}: não iniciado, o modo offline (privacy.offlineMode) está ligado.", chosen.agent.name));
    }
    let limit = start_limit(&chosen.agent, chosen.timeout.min(AGENT_START));
    let probe = probe_denied(&chosen.agent, chosen.preset.as_ref(), &cwd, chosen.model.as_deref(), chosen.mode.as_deref(), limit).await;
    let name = &chosen.agent.name;
    if probe["ok"] == json!(true) {
        Ok(format!("{name} iniciou e abriu uma sessão."))
    } else {
        Err(format!("{name}: {}", probe["error"].as_str().unwrap_or("não iniciou")))
    }
}

async fn test_connections(store: &ConfigStore, settings: &Settings) -> Result<String, String> {
    let mut results = Vec::new();
    if settings.api.enabled {
        results.push(test_api(&settings.api).await);
    }
    if settings.telegram.enabled {
        results.push(match bridge_token("Telegram", &settings.telegram) {
            Ok(token) => telegram::identify(store, token).await,
            Err(error) => Err(error),
        });
    }
    if settings.discord.enabled {
        results.push(match bridge_token("Discord", &settings.discord) {
            Ok(token) => discord::identify(store, token).await,
            Err(error) => Err(error),
        });
    }
    if !settings.webhooks.is_empty() {
        results.push(Ok(format!("{} webhook(s) salvo(s): teste cada um no próprio cartão.", settings.webhooks.len())));
    }
    summarize(results)
}

fn bridge_token<'a>(name: &str, bridge: &'a BridgeSettings) -> Result<&'a str, String> {
    Some(bridge.token.as_str()).filter(|token| !token.is_empty()).ok_or_else(|| format!("{name} está ligado, mas sem token."))
}

/// One failure fails the button, and the ones that passed still show.
fn summarize(results: Vec<Result<String, String>>) -> Result<String, String> {
    let failed = results.iter().any(Result::is_err);
    let message = results.into_iter().map(|result| result.unwrap_or_else(|error| error)).collect::<Vec<_>>().join(" ");
    if failed { Err(message) } else { Ok(message) }
}

/// Checks the body too: another program on the same port also answers HTTP.
async fn test_api(api: &ApiSettings) -> Result<String, String> {
    let down = || format!("A API local não respondeu na porta {}.", api.port);
    let client = crate::modules::privacy::fixed_endpoint_client();
    let response = client.get(format!("http://127.0.0.1:{}/v1/health", api.port)).timeout(API_TIMEOUT).send().await.map_err(|_| down())?;
    let health: Value = response.json().await.map_err(|_| down())?;
    if health["app"] == json!("mika") { Ok(format!("API local respondendo na porta {}.", api.port)) } else { Err(down()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture(std::path::PathBuf, ConfigStore);
    impl Fixture {
        fn new(settings: &Settings) -> Self {
            let dir = std::env::temp_dir().join(format!("mika-integrations-test-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&dir).unwrap();
            let store = ConfigStore::open(&dir.join("cfg"), crate::config::schemas::registry()).unwrap();
            settings::save(&dir, &store, settings).unwrap();
            Self(dir, store)
        }
        async fn run(&self, tab: &str) -> (bool, String) {
            let result = run(&self.1, &self.0, Some(tab)).await;
            (result["ok"].as_bool().unwrap(), result["message"].as_str().unwrap().to_string())
        }
    }
    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// The two tabs share one pluginId: each has to answer for its own feature.
    #[tokio::test]
    async fn each_tab_tests_its_own_feature() {
        let fixture = Fixture::new(&Settings::default());
        assert_eq!(run(&fixture.1, &fixture.0, Some("acp")).await["off"], json!(true));
        let (ok, connections) = fixture.run("integrations").await;
        assert!(!ok && connections.contains("Nenhuma integração ligada"), "{connections}");
        let (ok, agents) = fixture.run("acp").await;
        assert!(!ok && agents.contains("Nenhum agente de código"), "{agents}");
    }

    /// NEGATIVE, without external network: a dead port, a bridge with no token and offline mode are
    /// all named in one answer.
    #[tokio::test]
    async fn every_broken_connection_is_named() {
        let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let settings = Settings {
            api: ApiSettings { enabled: true, port, token: "tok".into() },
            telegram: BridgeSettings { enabled: true, ..Default::default() },
            discord: BridgeSettings { enabled: true, token: "bot".into(), ..Default::default() },
            ..Default::default()
        };
        let fixture = Fixture::new(&settings);
        fixture.1.set("privacy.offlineMode", json!(true)).unwrap();
        let (ok, message) = fixture.run("integrations").await;
        assert!(!ok);
        for expected in [format!("porta {port}"), "Telegram está ligado, mas sem token".into(), "privacy.offlineMode".into()] {
            assert!(message.contains(&expected), "faltou '{expected}': {message}");
        }
    }

    /// NEGATIVE: the agent would reach its cloud, so offline mode keeps it from being started at all.
    #[tokio::test]
    async fn offline_mode_does_not_start_the_agent() {
        let agent = settings::AcpAgent { id: "a".into(), name: "Agente".into(), command: "mika-no-such-agent".into(), ..Default::default() };
        let fixture = Fixture::new(&Settings { acp_agents: vec![agent], ..Default::default() });
        assert!(fixture.run("acp").await.1.contains("PATH"), "online, it does try to start");
        fixture.1.set("privacy.offlineMode", json!(true)).unwrap();
        let (ok, message) = fixture.run("acp").await;
        assert!(!ok && message.contains("não iniciado"), "{message}");
    }

    /// Another program holding the port also answers HTTP: only Mika's own health body passes.
    #[tokio::test]
    async fn the_api_passes_only_when_mika_answers() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        for (body, expected) in [(r#"{"app":"mika"}"#, true), (r#"{"app":"other"}"#, false)] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = listener.local_addr().unwrap().port();
            tokio::spawn(async move {
                let (mut socket, _) = listener.accept().await.unwrap();
                let _ = socket.read(&mut [0; 1024]).await;
                let _ = socket.write_all(format!("HTTP/1.1 200 OK\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len()).as_bytes()).await;
            });
            let result = test_api(&ApiSettings { enabled: true, port, token: "tok".into() }).await;
            assert_eq!(result.is_ok(), expected, "{result:?}");
        }
    }

    #[test]
    fn one_failure_fails_the_button_and_keeps_what_passed() {
        assert_eq!(summarize(vec![Ok("a.".into()), Err("b.".into())]), Err("a. b.".into()));
        assert_eq!(summarize(vec![Ok("a.".into())]), Ok("a.".into()));
    }
}
