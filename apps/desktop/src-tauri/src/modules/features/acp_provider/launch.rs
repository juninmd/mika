//! O que muda de um agente para outro ao servir de modelo. O protocolo é o mesmo para todos; o
//! OpenCode ainda aceita configuração por ambiente, que tira do caminho o papel de programador dele.

use serde_json::{json, Map, Value};

use super::tool_server::SERVER_NAME;
use crate::modules::integrations::acp::detect::catalog_id;
use crate::modules::integrations::acp::protocol::SessionCapabilities;
use crate::modules::integrations::settings::AcpAgent;

const OPENCODE_CONFIG: &str = "OPENCODE_CONFIG_CONTENT";
/// Teto de uma tool da Mika com aprovação no meio, com folga: abaixo disso o OpenCode desistiria antes dela.
const OPENCODE_TOOL_TIMEOUT_MS: u64 = 600_000;

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Sampling {
    pub temperature: Option<f64>,
    pub top_p: Option<f64>,
}

pub fn is_opencode(agent: &AcpAgent) -> bool {
    catalog_id(agent) == Some("opencode")
}

/// O agente como a Mika o sobe para conversar.
pub fn prepare(agent: &AcpAgent, sampling: Sampling) -> AcpAgent {
    if !is_opencode(agent) {
        return agent.clone();
    }
    let mut prepared = agent.clone();
    prepared.args.extend(["--print-logs", "--log-level", "ERROR"].map(str::to_string));
    prepared.env.insert(OPENCODE_CONFIG.into(), opencode_config(agent.env.get(OPENCODE_CONFIG), sampling).to_string());
    // Regras de projeto e do Claude Code são para quem programa; na conversa viram instrução alheia à Mika.
    for flag in ["OPENCODE_DISABLE_CLAUDE_CODE", "OPENCODE_DISABLE_PROJECT_CONFIG"] {
        prepared.env.insert(flag.into(), "1".into());
    }
    prepared
}

/// Por cima do que o usuário já tenha posto na mesma variável, para não apagar um provedor dele.
fn opencode_config(existing: Option<&String>, sampling: Sampling) -> Value {
    let mut config = existing.and_then(|text| serde_json::from_str::<Map<String, Value>>(text).ok()).unwrap_or_default();
    let mut persona = json!({
        "mode": "primary",
        "prompt": "Answer as the character described in the message. You are the voice of a companion app, not a coding agent.",
        "permission": { "*": "deny", format!("{SERVER_NAME}_*"): "allow" },
    });
    for (key, value) in [("temperature", sampling.temperature), ("top_p", sampling.top_p)] {
        if let Some(value) = value {
            persona[key] = json!(value);
        }
    }
    config.insert("default_agent".into(), json!(SERVER_NAME));
    config.insert("agent".into(), json!({ SERVER_NAME: persona, "title": { "disable": true } }));
    config.insert("share".into(), json!("disabled"));
    config.insert("autoupdate".into(), json!(false));
    config.insert("snapshot".into(), json!(false));
    config.insert("experimental".into(), json!({ "mcp_timeout": OPENCODE_TOOL_TIMEOUT_MS }));
    Value::Object(config)
}

pub struct ProviderError {
    pub session: String,
    pub message: String,
}

fn quoted(line: &str, key: &str) -> Option<String> {
    let rest = line.split_once(&format!("{key}=\""))?.1;
    let mut out = String::new();
    let mut chars = rest.chars();
    loop {
        match chars.next()? {
            '"' => return Some(out),
            '\\' => out.push(chars.next()?),
            c => out.push(c),
        }
    }
}

/// O OpenCode repete em silêncio um pedido recusado pelo provedor (cota, chave): pelo ACP só se vê
/// demora, e o motivo sai apenas no log de erro dele.
pub fn provider_error(line: &str) -> Option<ProviderError> {
    if !line.contains("message=\"stream error\"") {
        return None;
    }
    let session = line.split_once("session.id=")?.1.split_whitespace().next()?.to_string();
    Some(ProviderError { session, message: quoted(line, "error.error")? })
}

/// A opção de raciocínio mais curta que a sessão anuncia, para responder logo numa conversa falada.
pub fn lowest_effort(capabilities: &SessionCapabilities) -> Option<(String, Value)> {
    let option = capabilities.config_options.iter().find(|option| option.category.as_deref() == Some("thought_level"))?;
    let choice = ["none", "off", "minimal", "low"].iter().find_map(|level| option.options.iter().find(|choice| choice.value.as_str() == Some(level)))?;
    (choice.value != option.current_value).then(|| (option.id.clone(), choice.value.clone()))
}

/// O modo em que o agente pede licença, quando a sessão abre em outro. Há agente que começa num modo que
/// aprova sozinho as próprias ações, e aí a recusa de [`super::permissions`] nunca seria consultada.
pub fn asking_mode(capabilities: &SessionCapabilities) -> Option<String> {
    let listed = capabilities.modes.available_modes.iter().map(|mode| mode.id.as_str());
    let from_config = capabilities.config_option_for("mode").into_iter().flat_map(|option| &option.options).filter_map(|choice| choice.value.as_str());
    let offered: Vec<&str> = listed.chain(from_config).collect();
    let mode = ["default", "ask", "read-only"].into_iter().find(|mode| offered.contains(mode))?;
    (capabilities.current_mode().as_deref() != Some(mode)).then(|| mode.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::acp::protocol::parse_session_capabilities;

    fn opencode() -> AcpAgent {
        AcpAgent { id: "meu".into(), command: "opencode".into(), args: vec!["acp".into()], ..Default::default() }
    }

    fn config_of(agent: &AcpAgent) -> Value {
        serde_json::from_str(&agent.env[OPENCODE_CONFIG]).unwrap()
    }

    /// Sem isto o OpenCode leria arquivos e rodaria comandos no meio da conversa, fora da aprovação da Mika.
    #[test]
    fn opencode_only_gets_the_tools_mika_offers() {
        let config = config_of(&prepare(&opencode(), Sampling::default()));
        let permission = &config["agent"]["mika"]["permission"];
        assert_eq!((&permission["*"], &permission["mika_*"]), (&json!("deny"), &json!("allow")));
        assert_eq!(config["default_agent"], "mika");
        assert_eq!(config["share"], "disabled");
    }

    #[test]
    fn a_provider_the_user_declared_in_the_same_variable_survives() {
        let mut agent = opencode();
        agent.env.insert(OPENCODE_CONFIG.into(), json!({ "provider": { "casa": {} }, "share": "auto" }).to_string());
        let config = config_of(&prepare(&agent, Sampling { temperature: Some(0.4), top_p: None }));
        assert!(config["provider"]["casa"].is_object());
        assert_eq!(config["share"], "disabled");
        assert_eq!(config["agent"]["mika"]["temperature"], json!(0.4));
    }

    #[test]
    fn another_agent_starts_exactly_as_configured() {
        let agent = AcpAgent { id: "gemini".into(), command: "gemini".into(), args: vec!["--acp".into()], ..Default::default() };
        assert_eq!(prepare(&agent, Sampling { temperature: Some(1.0), top_p: None }), agent);
    }

    #[test]
    fn the_refusal_hidden_in_the_opencode_log_reaches_its_session() {
        let line = r#"timestamp=x level=ERROR run=1 message="stream error" providerID=p modelID=m session.id=ses_1 agent=mika error.error="AI_APICallError: \"quota\" over""#;
        let error = provider_error(line).unwrap();
        assert_eq!((error.session.as_str(), error.message.as_str()), ("ses_1", "AI_APICallError: \"quota\" over"));
        assert!(provider_error(r#"level=ERROR message="other" session.id=ses_1 error.error="x""#).is_none());
        assert!(provider_error(r#"message="stream error" session.id=ses_1 error.error="cut"#).is_none());
    }

    #[test]
    fn the_shortest_reasoning_is_chosen_only_from_what_the_session_offers() {
        let session = |current: &str, options: &[&str]| {
            parse_session_capabilities(&json!({ "configOptions": [{
                "id": "effort", "category": "thought_level", "currentValue": current,
                "options": options.iter().map(|value| json!({ "value": value })).collect::<Vec<_>>(),
            }] }))
        };
        assert_eq!(lowest_effort(&session("high", &["low", "minimal", "high"])), Some(("effort".into(), json!("minimal"))));
        assert_eq!(lowest_effort(&session("low", &["low", "high"])), None);
        assert_eq!(lowest_effort(&session("high", &["high", "max"])), None);
        assert_eq!(lowest_effort(&parse_session_capabilities(&json!({}))), None);
    }

    /// Qwen Code opens in `auto`, which approves its own actions without asking anyone.
    #[test]
    fn a_session_that_approves_itself_is_moved_to_the_mode_that_asks() {
        let session = |current: &str, modes: &[&str]| {
            let modes: Vec<Value> = modes.iter().map(|id| json!({ "id": id, "name": id })).collect();
            parse_session_capabilities(&json!({ "modes": { "currentModeId": current, "availableModes": modes } }))
        };
        assert_eq!(asking_mode(&session("auto", &["plan", "default", "auto", "yolo"])).as_deref(), Some("default"));
        assert_eq!(asking_mode(&session("auto", &["read-only", "auto", "full-access"])).as_deref(), Some("read-only"));
        assert_eq!(asking_mode(&session("default", &["default", "auto"])), None);
        assert_eq!(asking_mode(&session("mika", &["build", "plan", "mika"])), None);
        let by_option = json!({ "configOptions": [{ "id": "mode", "category": "mode", "currentValue": "auto", "options": [{ "value": "default" }, { "value": "auto" }] }] });
        assert_eq!(asking_mode(&parse_session_capabilities(&by_option)).as_deref(), Some("default"));
    }
}
