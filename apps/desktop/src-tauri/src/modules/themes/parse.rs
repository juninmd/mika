//! Leitura e validação de um arquivo de tema. O id é o nome do arquivo: só `a-z`, `0-9` e `-`,
//! para nunca colidir com um tema embutido (o renderer o prefixa com `user:`).

use std::path::Path;

use serde::Serialize;
use serde_json::{Map, Value};

/// As cores que todo tema precisa, nos nomes de `ThemePalette` do renderer.
pub const COLOR_KEYS: [&str; 12] =
    ["background", "surface", "raise", "sunken", "border", "borderStrong", "text", "textMuted", "textSubtle", "accent", "accentText", "onAccent"];

const MAX_FILE_BYTES: u64 = 16 * 1024;
const MAX_NAME_CHARS: usize = 40;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserTheme {
    pub id: String,
    pub name: String,
    pub scheme: String,
    pub colors: Map<String, Value>,
    /// Por que o arquivo não vira tema. Com erro, `colors` vem vazio.
    pub error: Option<String>,
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn is_hex_color(value: &str) -> bool {
    let hex = value.strip_prefix('#').unwrap_or("");
    matches!(hex.len(), 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit())
}

fn invalid(id: &str, error: String) -> UserTheme {
    UserTheme { id: id.to_string(), name: id.to_string(), scheme: "dark".into(), colors: Map::new(), error: Some(error) }
}

/// Valida o JSON já lido. Separado de [`read`] para os testes não tocarem disco.
pub fn from_json(id: &str, raw: &str) -> UserTheme {
    if !valid_id(id) {
        return invalid(id, "file name must use only a-z, 0-9 and -".into());
    }
    let value: Value = match serde_json::from_str(raw) {
        Ok(value) => value,
        Err(error) => return invalid(id, format!("invalid JSON: {error}")),
    };
    let name = value["name"].as_str().map(str::trim).filter(|n| !n.is_empty()).unwrap_or(id);
    let scheme = match value["appearance"].as_str() {
        Some(s @ ("dark" | "light")) => s,
        _ => return invalid(id, "\"appearance\" must be \"dark\" or \"light\"".into()),
    };
    let mut colors = Map::new();
    for key in COLOR_KEYS {
        match value["colors"][key].as_str() {
            Some(color) if is_hex_color(color) => {
                colors.insert(key.to_string(), Value::from(color.to_ascii_lowercase()));
            }
            Some(_) => return invalid(id, format!("color \"{key}\" must be #rrggbb or #rrggbbaa")),
            None => return invalid(id, format!("missing color \"{key}\"")),
        }
    }
    UserTheme { id: id.to_string(), name: name.chars().take(MAX_NAME_CHARS).collect(), scheme: scheme.into(), colors, error: None }
}

pub fn read(id: &str, path: &Path) -> UserTheme {
    match std::fs::metadata(path) {
        Ok(meta) if meta.len() > MAX_FILE_BYTES => return invalid(id, "file is larger than 16 KB".into()),
        Err(error) => return invalid(id, error.to_string()),
        Ok(_) => {}
    }
    match std::fs::read_to_string(path) {
        Ok(raw) => from_json(id, &raw),
        Err(error) => invalid(id, error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn palette(skip: Option<&str>) -> String {
        let colors: Vec<String> = COLOR_KEYS.iter().filter(|k| Some(**k) != skip).map(|k| format!("\"{k}\": \"#1A2B3C\"")).collect();
        format!("{{\"name\": \"Omarchy\", \"appearance\": \"dark\", \"colors\": {{{}}}}}", colors.join(","))
    }

    #[test]
    fn a_complete_palette_becomes_a_theme_with_lowercased_colors() {
        let theme = from_json("omarchy", &palette(None));
        assert_eq!(theme.error, None);
        assert_eq!((theme.name.as_str(), theme.scheme.as_str()), ("Omarchy", "dark"));
        assert_eq!(theme.colors.len(), 12);
        assert_eq!(theme.colors["accent"], "#1a2b3c");
    }

    /// Half a palette would paint unreadable screens: the file is listed with the reason instead.
    #[test]
    fn a_missing_or_malformed_color_rejects_the_whole_file() {
        assert!(from_json("t", &palette(Some("onAccent"))).error.unwrap().contains("onAccent"));
        let bad = palette(None).replacen("#1A2B3C", "red", 1);
        assert!(from_json("t", &bad).error.unwrap().contains("#rrggbb"));
        assert!(from_json("t", "{").error.unwrap().contains("JSON"));
        assert!(from_json("t", &palette(None).replace("dark", "dim")).error.is_some());
    }

    #[test]
    fn the_file_name_is_the_id_and_must_be_safe() {
        assert!(from_json("Meu Tema", &palette(None)).error.is_some());
        assert!(from_json("../x", &palette(None)).error.is_some());
        assert!(from_json("tokyo-night-2", &palette(None)).error.is_none());
    }
}
