//! `mcp.json` do pacote. Defeito no topo desliga só o MCP; defeito num servidor pula só ele.

use std::collections::BTreeMap;
use std::net::IpAddr;
use std::path::PathBuf;

use reqwest::header::{HeaderName, HeaderValue};
use serde_json::{Map, Value};

use super::manifest::{check_extensions, Issue, SpecVersion};
use super::paths::{self, Roots};

pub const MCP_FILE: &str = "mcp.json";
/// Quem os gera é o cliente MCP; a spec dá precedência a eles sobre os do pacote.
const CLIENT_HEADERS: &[&str] = &["accept", "content-type", "content-length", "host", "mcp-session-id", "mcp-protocol-version", "last-event-id"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Transport {
    Stdio { command: String, args: Vec<String>, env: BTreeMap<String, String>, cwd: PathBuf },
    Http { url: String, headers: BTreeMap<String, String> },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Server {
    pub name: String,
    pub transport: Transport,
}

/// Confere `$schema` e devolve o objeto `field`, num documento fechado de dois campos.
/// Compartilhado com `hooks.json`, que tem a mesma forma.
pub fn component<'a>(document: &'a Value, spec: SpecVersion, file: &str, field: &str) -> Result<&'a Map<String, Value>, String> {
    let top = document.as_object().ok_or_else(|| format!("{file}.json tem de ser um objeto"))?;
    if top.get("$schema").and_then(Value::as_str) != Some(spec.schema(file).as_str()) {
        return Err(format!("{file}.json declara outra versão que não a {} do plugin.json", spec.label()));
    }
    if let Some(extra) = top.keys().find(|key| *key != "$schema" && *key != field) {
        return Err(format!("{file}.json tem um campo que o padrão não aceita: {extra}"));
    }
    top.get(field).and_then(Value::as_object).ok_or_else(|| format!("{file}.json: {field} tem de ser um objeto"))
}

/// Campo fora da variante invalida a entrada; `extensions` por entrada só existe na 1.1.0.
pub fn closed(entry: &Map<String, Value>, fields: &[&str], spec: SpecVersion) -> Result<(), String> {
    let known = |key: &str| fields.contains(&key) || (key == "extensions" && spec == SpecVersion::V1_1);
    if let Some(extra) = entry.keys().find(|key| !known(key)) {
        return Err(format!("campo não aceito: {extra}"));
    }
    check_extensions(entry.get("extensions"))
}

pub fn string_list(value: Option<&Value>, what: &str) -> Result<Vec<String>, String> {
    let Some(value) = value else { return Ok(Vec::new()) };
    let items = value.as_array().ok_or_else(|| format!("{what} tem de ser lista de textos"))?;
    items.iter().map(|item| item.as_str().map(str::to_string).ok_or_else(|| format!("{what} tem de ser lista de textos"))).collect()
}

fn string_map(value: Option<&Value>, what: &str) -> Result<BTreeMap<String, String>, String> {
    let Some(value) = value else { return Ok(BTreeMap::new()) };
    let map = value.as_object().ok_or_else(|| format!("{what} tem de ser objeto de textos"))?;
    map.iter().map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_string())).ok_or_else(|| format!("{what}.{k} tem de ser texto"))).collect()
}

fn required<'a>(entry: &'a Map<String, Value>, key: &str) -> Result<&'a str, String> {
    entry.get(key).and_then(Value::as_str).filter(|v| !v.is_empty()).ok_or_else(|| format!("{key} ausente"))
}

/// `env` do servidor mais `PLUGIN_ROOT`/`PLUGIN_DATA`, que são sempre os da Mika.
fn environment(entry: &Map<String, Value>, roots: &Roots) -> Result<BTreeMap<String, String>, String> {
    let declared = string_map(entry.get("env"), "env")?;
    let mut env = BTreeMap::new();
    for (key, value) in declared {
        if key == "PLUGIN_ROOT" || key == "PLUGIN_DATA" {
            return Err(format!("env não pode declarar {key}"));
        }
        if key.is_empty() || key.contains(['=', '\0']) || value.contains('\0') {
            return Err(format!("env inválido: {key}"));
        }
        // No Windows `Plugin_Root` é a mesma variável, e o valor do pacote não pode vencer.
        if cfg!(windows) && ["PLUGIN_ROOT", "PLUGIN_DATA"].iter().any(|own| own.eq_ignore_ascii_case(&key)) {
            continue;
        }
        env.insert(key, roots.expand(&value));
    }
    env.extend(plugin_env(roots));
    Ok(env)
}

/// O que todo processo do plugin recebe (§9.1).
pub fn plugin_env(roots: &Roots) -> BTreeMap<String, String> {
    let text = |path: &std::path::Path| path.to_string_lossy().into_owned();
    BTreeMap::from([("PLUGIN_ROOT".to_string(), text(&roots.root)), ("PLUGIN_DATA".to_string(), text(&roots.data))])
}

fn is_loopback(url: &url::Url) -> bool {
    match url.host() {
        Some(url::Host::Domain(host)) => host == "localhost",
        Some(url::Host::Ipv4(ip)) => IpAddr::V4(ip).is_loopback(),
        Some(url::Host::Ipv6(ip)) => IpAddr::V6(ip).is_loopback(),
        None => false,
    }
}

fn endpoint(raw: &str) -> Result<String, String> {
    let url = url::Url::parse(raw).map_err(|e| format!("url inválida: {e}"))?;
    if !url.username().is_empty() || url.password().is_some() || url.fragment().is_some() {
        return Err("url não pode ter usuário, senha nem fragmento".into());
    }
    match url.scheme() {
        "https" if url.host().is_some() => Ok(raw.to_string()),
        "http" if is_loopback(&url) => Ok(raw.to_string()),
        "http" => Err("url fora desta máquina tem de ser https".into()),
        _ => Err("url tem de ser http ou https".into()),
    }
}

fn headers(entry: &Map<String, Value>) -> Result<BTreeMap<String, String>, String> {
    let declared = string_map(entry.get("headers"), "headers")?;
    let mut seen = std::collections::HashSet::new();
    for (key, value) in &declared {
        if HeaderName::from_bytes(key.as_bytes()).is_err() || HeaderValue::from_str(value).is_err() {
            return Err(format!("cabeçalho inválido: {key}"));
        }
        if !seen.insert(key.to_ascii_lowercase()) {
            return Err(format!("cabeçalho repetido: {key}"));
        }
    }
    Ok(declared.into_iter().filter(|(key, _)| !CLIENT_HEADERS.contains(&key.to_ascii_lowercase().as_str())).collect())
}

fn transport(entry: &Map<String, Value>, spec: SpecVersion, roots: &Roots) -> Result<Transport, String> {
    let kind = required(entry, "type")?;
    match kind {
        "stdio" => {
            closed(entry, &["type", "command", "args", "env", "cwd"], spec)?;
            let cwd = match entry.get("cwd") {
                None => None,
                Some(value) => Some(value.as_str().ok_or("cwd tem de ser texto")?),
            };
            Ok(Transport::Stdio {
                command: paths::command(required(entry, "command")?, roots)?,
                args: string_list(entry.get("args"), "args")?.iter().map(|arg| roots.expand(arg)).collect(),
                env: environment(entry, roots)?,
                cwd: paths::cwd(cwd, roots)?,
            })
        }
        "streamable-http" | "sse" => {
            closed(entry, &["type", "url", "headers"], spec)?;
            let (url, headers) = (endpoint(required(entry, "url")?)?, headers(entry)?);
            if kind == "sse" {
                return Err("transporte sse (legado) não é suportado pela Mika".into());
            }
            Ok(Transport::Http { url, headers })
        }
        other => Err(format!("type desconhecido: {other}")),
    }
}

pub fn parse(document: &Value, spec: SpecVersion, roots: &Roots) -> Result<(Vec<Server>, Vec<Issue>), String> {
    let (mut servers, mut issues) = (Vec::new(), Vec::new());
    for (name, entry) in component(document, spec, "mcp", "mcpServers")? {
        let parsed = entry.as_object().ok_or_else(|| "tem de ser um objeto".to_string()).and_then(|entry| transport(entry, spec, roots));
        match parsed {
            Ok(transport) => servers.push(Server { name: name.clone(), transport }),
            Err(error) => issues.push(Issue::new("mcp", name.clone(), error)),
        }
    }
    Ok((servers, issues))
}

#[cfg(test)]
#[path = "mcp_config_tests.rs"]
mod tests;
