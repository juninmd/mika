use super::*;

struct DataDir(PathBuf);

impl DataDir {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("mika-mcp-workspace-{}", uuid::Uuid::new_v4())))
    }
}

impl Drop for DataDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn settled(args: &[&str], data: &DataDir, edit: impl FnOnce(&mut ServerSpec)) -> ServerSpec {
    let mut spec = ServerSpec { command: "npx".into(), args: args.iter().map(|arg| arg.to_string()).collect(), ..Default::default() };
    edit(&mut spec);
    settle(&mut spec, &data.0);
    spec
}

/// The logout bug: with no folder of its own the server ran wherever Mika had been started from.
#[test]
fn a_server_runs_from_a_folder_that_does_not_depend_on_how_mika_was_started() {
    let data = DataDir::new();
    let folder = settled(&["any-server"], &data, |_| {}).cwd.expect("a fixed folder");
    assert!(Path::new(&folder).starts_with(&data.0) && Path::new(&folder).is_dir(), "{folder}");
    assert_eq!(settled(&["any-server"], &data, |_| {}).cwd, Some(folder));
}

#[test]
fn the_folder_the_user_chose_wins_and_a_remote_server_gets_none() {
    let data = DataDir::new();
    assert_eq!(settled(&["any-server"], &data, |spec| spec.cwd = Some("/chosen".into())).cwd.as_deref(), Some("/chosen"));
    assert_eq!(settled(&[], &data, |spec| spec.url = Some("https://example.com/mcp".into())).cwd, None);
}

#[test]
fn the_browser_mika_opens_brings_back_the_last_session() {
    let data = DataDir::new();
    let spec = settled(&["-y", "@playwright/mcp@latest"], &data, |_| {});
    let config = fs::read_to_string(&spec.env["PLAYWRIGHT_MCP_CONFIG"]).unwrap();
    let config: serde_json::Value = serde_json::from_str(&config).unwrap();
    assert_eq!(config["browser"]["launchOptions"]["args"], json!(["--restore-last-session"]));
    assert!(Path::new(config["browser"]["initPage"][0].as_str().unwrap()).is_file());
}

/// NEGATIVE: our script closes tabs. It must never reach a browser the user pointed the server at.
#[test]
fn a_browser_the_user_configured_is_left_alone() {
    let data = DataDir::new();
    for args in [
        &["@playwright/mcp@latest", "--extension"][..],
        &["@playwright/mcp", "--cdp-endpoint=http://localhost:9222"],
        &["@playwright/mcp-other"],
        &["any-server"],
    ] {
        assert!(settled(args, &data, |_| {}).env.is_empty(), "{args:?}");
    }
    let own = settled(&["@playwright/mcp"], &data, |spec| drop(spec.env.insert("PLAYWRIGHT_MCP_EXTENSION".into(), "1".into())));
    assert!(!own.env.contains_key("PLAYWRIGHT_MCP_CONFIG"));
}
