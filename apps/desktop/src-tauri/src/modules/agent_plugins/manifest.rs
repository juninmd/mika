//! `plugin.json` do padrão aberto Agent Plugins (https://agent-plugins.org), versões 1.0.0 e 1.1.0.
//!
//! O schema é fechado, mas com UMA folga da spec: campo desconhecido no topo é avisado e ignorado; qualquer
//! outra violação recusa o plugin inteiro. Quem escolhe as regras é o `$schema` declarado, nunca a rede.

use serde::Serialize;
use serde_json::{Map, Value};

pub const MANIFEST_FILE: &str = "plugin.json";
const SCHEMA_BASE: &str = "https://agent-plugins.org/schemas";
const MAX_NAME_CHARS: usize = 64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpecVersion {
    V1_0,
    V1_1,
}

impl SpecVersion {
    pub fn label(self) -> &'static str {
        match self {
            Self::V1_0 => "1.0.0",
            Self::V1_1 => "1.1.0",
        }
    }

    /// Identificador canônico de `plugin`, `mcp` ou `hooks` nesta versão.
    pub fn schema(self, file: &str) -> String {
        format!("{SCHEMA_BASE}/{}/{file}.schema.json", self.label())
    }

    fn declared(value: Option<&Value>) -> Result<Self, String> {
        let declared = value.and_then(Value::as_str).ok_or("plugin.json sem $schema: não dá para saber a versão do Agent Plugins")?;
        [Self::V1_1, Self::V1_0]
            .into_iter()
            .find(|version| version.schema("plugin") == declared)
            .ok_or_else(|| format!("versão do Agent Plugins não suportada: {declared} (a Mika aceita 1.0.0 e 1.1.0)"))
    }
}

/// Algo que a Mika ignorou no pacote, com o motivo, para a tela explicar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Issue {
    /// `plugin`, `skill`, `mcp`, `hook`.
    pub component: &'static str,
    pub item: Option<String>,
    pub message: String,
}

impl Issue {
    pub fn new(component: &'static str, item: impl Into<Option<String>>, message: impl Into<String>) -> Self {
        Self { component, item: item.into(), message: message.into() }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    #[serde(skip)]
    pub spec: SpecVersion,
    pub name: String,
    pub display_name: Option<String>,
    pub version: Option<String>,
    pub description: Option<String>,
    pub author: Option<String>,
    pub homepage: Option<String>,
    pub repository: Option<String>,
    pub license: Option<String>,
    pub privacy_policy_url: Option<String>,
    pub terms_of_service_url: Option<String>,
}

impl Manifest {
    pub fn title(&self) -> &str {
        self.display_name.as_deref().filter(|name| !name.trim().is_empty()).unwrap_or(&self.name)
    }
}

/// §5.5: também é o que impede o nome de virar caminho (sem separador, sem `..`).
pub fn is_valid_name(name: &str) -> bool {
    let edge = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    (1..=MAX_NAME_CHARS).contains(&name.len())
        && name.chars().all(|c| edge(c) || c == '-' || c == '.')
        && name.starts_with(edge)
        && name.ends_with(edge)
        && !name.contains("--")
        && !name.contains("..")
}

const FIELDS_1_0: &[&str] = &["$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions"];
const FIELDS_1_1: &[&str] = &["displayName", "privacyPolicyUrl", "termsOfServiceUrl"];

fn text(top: &Map<String, Value>, key: &str) -> Result<Option<String>, String> {
    match top.get(key) {
        None => Ok(None),
        Some(Value::String(value)) => Ok(Some(value.clone())),
        Some(_) => Err(format!("plugin.json: {key} tem de ser texto")),
    }
}

fn author(top: &Map<String, Value>) -> Result<Option<String>, String> {
    let Some(value) = top.get("author") else { return Ok(None) };
    let fields = value.as_object().ok_or("plugin.json: author tem de ser objeto")?;
    if let Some((key, _)) = fields.iter().find(|(key, value)| !matches!(key.as_str(), "name" | "email" | "url") || !value.is_string()) {
        return Err(format!("plugin.json: author.{key} não é aceito"));
    }
    Ok(fields.get("name").and_then(Value::as_str).map(str::to_string))
}

fn check_keywords(top: &Map<String, Value>) -> Result<(), String> {
    match top.get("keywords") {
        None => Ok(()),
        Some(Value::Array(items)) if items.iter().all(Value::is_string) => Ok(()),
        Some(_) => Err("plugin.json: keywords tem de ser lista de textos".into()),
    }
}

/// `extensions` = namespace → objeto. Compartilhado com `mcp.json` e `hooks.json`.
pub fn check_extensions(value: Option<&Value>) -> Result<(), String> {
    match value {
        None => Ok(()),
        Some(Value::Object(map)) if map.values().all(Value::is_object) => Ok(()),
        Some(_) => Err("extensions tem de ser um objeto de objetos".into()),
    }
}

/// O teto de JSON do pacote (plugin/mcp/hooks) já foi aplicado por quem leu o arquivo.
pub fn parse(bytes: &[u8]) -> Result<(Manifest, Vec<Issue>), String> {
    let document: Value = serde_json::from_slice(bytes).map_err(|e| format!("plugin.json não é JSON válido: {e}"))?;
    let top = document.as_object().ok_or("plugin.json tem de ser um objeto")?;
    let spec = SpecVersion::declared(top.get("$schema"))?;
    let known = |key: &str| FIELDS_1_0.contains(&key) || (spec == SpecVersion::V1_1 && FIELDS_1_1.contains(&key));
    let mut issues: Vec<Issue> = top
        .keys()
        .filter(|key| !known(key))
        .map(|key| Issue::new("plugin", key.clone(), format!("campo desconhecido na versão {}, ignorado", spec.label())))
        .collect();

    let name = text(top, "name")?.filter(|name| is_valid_name(name)).ok_or("plugin.json: name ausente ou inválido (a-z, 0-9, '-' e '.', até 64)")?;
    check_keywords(top)?;
    if let Err(error) = check_extensions(top.get("extensions")) {
        // A 1.0.0 manda ignorar um `extensions` malformado; a 1.1.0 passou a recusar o plugin.
        if spec == SpecVersion::V1_1 {
            return Err(format!("plugin.json: {error}"));
        }
        if !top.get("extensions").is_some_and(Value::is_object) {
            issues.push(Issue::new("plugin", "extensions".to_string(), error));
        }
    }
    let only_1_1 = |key: &str| if spec == SpecVersion::V1_1 { text(top, key) } else { Ok(None) };
    let manifest = Manifest {
        spec,
        name,
        display_name: only_1_1("displayName")?,
        version: text(top, "version")?,
        description: text(top, "description")?,
        author: author(top)?,
        homepage: text(top, "homepage")?,
        repository: text(top, "repository")?,
        license: text(top, "license")?,
        privacy_policy_url: only_1_1("privacyPolicyUrl")?,
        terms_of_service_url: only_1_1("termsOfServiceUrl")?,
    };
    Ok((manifest, issues))
}

#[cfg(test)]
#[path = "manifest_tests.rs"]
mod tests;
