use super::*;

fn installed(bins: &'static [&'static str]) -> Vec<Detected> {
    scan_with(&|bin| bins.contains(&bin).then(|| PathBuf::from(format!("/bin/{bin}"))))
}

fn agent(id: &str, command: &str, args: &[&str]) -> AcpAgent {
    AcpAgent { id: id.into(), name: id.into(), command: command.into(), args: args.iter().map(|a| a.to_string()).collect(), ..Default::default() }
}

fn command_line(agent: &AcpAgent) -> String {
    std::iter::once(agent.command.clone()).chain(agent.args.iter().cloned()).collect::<Vec<_>>().join(" ")
}

#[test]
fn installed_clis_are_configured_with_a_command_that_speaks_acp() {
    let mut settings = Settings::default();
    assert!(configure(&mut settings, &installed(&["claude", "npx", "gemini"])));
    let lines: Vec<String> = settings.acp_agents.iter().map(command_line).collect();
    assert_eq!(lines, ["npx -y @agentclientprotocol/claude-agent-acp@0.119.2", "gemini --acp"]);
    assert!(!configure(&mut settings, &installed(&["claude", "npx", "gemini"])), "segunda varredura não muda nada");
}

#[test]
fn an_installed_adapter_wins_over_npx_and_no_node_configures_nothing() {
    assert_eq!(installed(&["claude", "claude-agent-acp", "npx"])[0].command, "claude-agent-acp");
    let without_node = installed(&["claude"]);
    assert_eq!(without_node[0].via, Via::MissingNode);
    assert!(!configure(&mut Settings::default(), &without_node));
}

/// Regressão: `claude --acp` cai com "initialize falhou: o agente encerrou a conexão".
#[test]
fn a_claude_command_without_the_adapter_is_repaired_keeping_the_user_parameters() {
    let mut broken = agent("claude", "claude", &["--acp"]);
    broken.default_model = Some("opus".into());
    broken.timeout_seconds = Some(600);
    broken.env.insert("ANTHROPIC_API_KEY".into(), "sk".into());
    let mut settings = Settings { acp_agents: vec![broken.clone()], ..Default::default() };
    assert!(configure(&mut settings, &installed(&["claude", "npx"])));
    let repaired = settings.acp_agents[0].clone();
    assert_eq!(command_line(&repaired), "npx -y @agentclientprotocol/claude-agent-acp@0.119.2");
    assert_eq!(AcpAgent { command: broken.command.clone(), args: broken.args.clone(), ..repaired }, broken);
}

/// Regressão: `opencode --acp` falha no OpenCode v2 (`Unrecognized flag: --acp`), que só aceita o
/// subcomando `opencode acp`. Perfis salvos antes da troca precisam ser reparados sem perder ajustes.
#[test]
fn an_opencode_command_with_the_legacy_flag_is_repaired_keeping_the_user_parameters() {
    let mut broken = agent("opencode", "opencode", &["--acp"]);
    broken.default_model = Some("anthropic/claude-sonnet-4".into());
    broken.timeout_seconds = Some(300);
    let mut settings = Settings { acp_agents: vec![broken.clone()], ..Default::default() };
    assert!(configure(&mut settings, &installed(&["opencode"])));
    let repaired = settings.acp_agents[0].clone();
    assert_eq!(command_line(&repaired), "opencode acp");
    assert_eq!(AcpAgent { args: broken.args.clone(), ..repaired }, broken);
}

#[test]
fn antigravity_and_grok_build_are_detected_with_their_acp_commands() {
    let mut settings = Settings::default();
    assert!(configure(&mut settings, &installed(&["agy", "grok"])));
    let lines: Vec<String> = settings.acp_agents.iter().map(command_line).collect();
    assert_eq!(lines, ["agy acp", "grok agent stdio"]);
    assert_eq!(settings.acp_agents[1].env_allowlist.as_deref(), Some(["GROK_HOME".to_string()].as_slice()));
    // Also repair a legacy single-flag grok entry without losing user defaults.
    let mut legacy = agent("grok", "grok", &["--acp"]);
    legacy.timeout_seconds = Some(420);
    let mut legacy_settings = Settings { acp_agents: vec![legacy.clone()], ..Default::default() };
    assert!(configure(&mut legacy_settings, &installed(&["grok"])));
    assert_eq!(command_line(&legacy_settings.acp_agents[0]), "grok agent stdio");
    assert_eq!(legacy_settings.acp_agents[0].timeout_seconds, Some(420));
}

#[test]
fn a_customized_command_is_never_touched_nor_duplicated() {
    let custom = vec![
        agent("meu-claude", "npx", &["-y", "@agentclientprotocol/claude-agent-acp@0.100.0"]),
        agent("g", "/opt/gemini", &["--acp", "--sandbox"]),
    ];
    let mut settings = Settings { acp_agents: custom.clone(), ..Default::default() };
    let mut detected = installed(&["claude", "npx", "gemini"]);
    assert!(!configure(&mut settings, &detected));
    assert_eq!(settings.acp_agents, custom);
    link(&settings, &mut detected);
    assert_eq!(detected[0].agent_id.as_deref(), Some("meu-claude"));
}

#[test]
fn a_removed_agent_stays_removed_until_the_user_adds_it_back() {
    let detected = installed(&["gemini"]);
    let mut settings = Settings::default();
    configure(&mut settings, &detected);
    let previous = std::mem::take(&mut settings.acp_agents);
    remember_removed(&mut settings, &previous);
    assert!(!configure(&mut settings, &detected));
    settings.acp_agents = previous;
    remember_removed(&mut settings, &[]);
    assert!(settings.acp_ignored.is_empty());
}

#[test]
fn turning_detection_off_leaves_the_list_alone() {
    let mut settings = Settings { acp_auto_detect_off: true, ..Default::default() };
    assert!(!configure(&mut settings, &installed(&["gemini"])));
}
