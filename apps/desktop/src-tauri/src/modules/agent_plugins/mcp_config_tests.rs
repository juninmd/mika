use serde_json::json;

use super::super::test_support::{schema, Temp};
use super::*;

fn load(temp: &Temp, spec: SpecVersion, servers: Value) -> (Vec<Server>, Vec<Issue>) {
    let roots = Roots::prepare(&temp.plugin(), &temp.data()).unwrap();
    parse(&json!({ "$schema": schema(spec.label(), "mcp"), "mcpServers": servers }), spec, &roots).unwrap()
}

#[test]
fn a_stdio_server_gets_absolute_paths_and_the_plugin_variables() {
    let temp = Temp::new();
    temp.hook("srv", "");
    let (servers, issues) = load(&temp, SpecVersion::V1_1, json!({ "db": {
        "type": "stdio", "command": "./hooks/srv", "args": ["--dir", "${PLUGIN_DATA}/db"], "env": { "CONF": "${PLUGIN_ROOT}/c.json" }
    }}));
    assert!(issues.is_empty(), "{issues:?}");
    let roots = Roots::prepare(&temp.plugin(), &temp.data()).unwrap();
    let Transport::Stdio { command, args, env, cwd } = &servers[0].transport else { panic!("stdio") };
    assert!(PathBuf::from(command).is_absolute());
    assert_eq!(args[1], roots.expand("${PLUGIN_DATA}/db"));
    assert_eq!(env["CONF"], roots.expand("${PLUGIN_ROOT}/c.json"));
    assert_eq!((env["PLUGIN_ROOT"].as_str(), env["PLUGIN_DATA"].as_str()), (roots.root.to_str().unwrap(), roots.data.to_str().unwrap()));
    assert_eq!(cwd, &roots.root, "sem cwd, a pasta do processo é a raiz do pacote");
}

/// Um servidor ruim não leva os bons junto, e a tela recebe o motivo de cada um.
#[test]
fn each_bad_server_is_skipped_alone() {
    let temp = Temp::new();
    let (servers, issues) = load(&temp, SpecVersion::V1_1, json!({
        "ok": { "type": "stdio", "command": "node" },
        "reserved": { "type": "stdio", "command": "node", "env": { "PLUGIN_ROOT": "/x" } },
        "shell-string": { "type": "stdio", "command": "node server.js" },
        "mixed": { "type": "stdio", "command": "node", "url": "https://x.dev" },
        "no-type": { "command": "node" },
        "legacy": { "type": "sse", "url": "https://x.dev/sse" },
        "args": { "type": "stdio", "command": "node", "args": [1] },
        "not-object": 3,
    }));
    assert_eq!(servers.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["ok"]);
    assert_eq!(issues.len(), 7);
    assert!(issues.iter().any(|i| i.item.as_deref() == Some("legacy") && i.message.contains("sse")));
}

#[test]
fn remote_urls_are_https_unless_they_stay_on_this_machine() {
    for ok in ["https://x.dev/mcp", "http://localhost:3000/mcp", "http://127.0.0.2/mcp", "http://[::1]:8080/mcp"] {
        assert!(endpoint(ok).is_ok(), "{ok}");
    }
    for bad in ["http://x.dev/mcp", "http://localhost.evil.dev", "https://u:p@x.dev", "https://x.dev/#a", "ftp://x.dev", "/mcp", ""] {
        assert!(endpoint(bad).is_err(), "{bad}");
    }
}

#[test]
fn headers_repeated_by_case_are_refused_and_protocol_ones_stay_with_the_client() {
    let entry = |value: Value| json!({ "headers": value }).as_object().unwrap().clone();
    assert!(headers(&entry(json!({ "X-A": "1", "x-a": "2" }))).is_err());
    assert!(headers(&entry(json!({ "X-A": "1\r\nEvil: 1" }))).is_err());
    let kept = headers(&entry(json!({ "X-Tenant": "t", "Mcp-Session-Id": "forged" }))).unwrap();
    assert_eq!(kept.into_keys().collect::<Vec<_>>(), ["X-Tenant"]);
}

#[test]
fn per_server_extensions_exist_only_in_1_1() {
    let temp = Temp::new();
    let server = json!({ "a": { "type": "stdio", "command": "node", "extensions": { "com.x": {} } } });
    assert_eq!(load(&temp, SpecVersion::V1_1, server.clone()).0.len(), 1);
    assert_eq!(load(&temp, SpecVersion::V1_0, server).0.len(), 0);
}

#[test]
fn a_version_other_than_the_manifests_disables_the_component() {
    let document = json!({ "$schema": schema("1.0.0", "mcp"), "mcpServers": {} });
    assert!(component(&document, SpecVersion::V1_1, "mcp", "mcpServers").is_err());
    assert!(component(&document, SpecVersion::V1_0, "mcp", "mcpServers").is_ok());
    let extra = json!({ "$schema": schema("1.1.0", "mcp"), "mcpServers": {}, "servers": {} });
    assert!(component(&extra, SpecVersion::V1_1, "mcp", "mcpServers").is_err());
}
