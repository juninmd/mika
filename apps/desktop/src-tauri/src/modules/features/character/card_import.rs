//! "Importar card" da tela Personagem: lê um card de personagem (PNG com o chunk `chara`/`ccv3`
//! ou `.json` puro, spec V1/V2/V3) e devolve só uma PRÉVIA. Nada é gravado aqui: o renderer mostra
//! a prévia e grava os campos de `character.*` depois do aceite do usuário.
//!
//! O arquivo vem do diálogo nativo aberto AQUI, nunca de um caminho enviado pelo renderer. O card é
//! entrada não confiável: teto de tamanho do arquivo, teto por campo e controles removidos.

use base64::Engine as _;
use serde_json::{json, Value};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_FIELD_CHARS: usize = 4000;
const MAX_NAME_CHARS: usize = 80;
const PNG_SIGNATURE: [u8; 8] = *b"\x89PNG\r\n\x1a\n";

/// Abre o diálogo e devolve a prévia. `null` quando o usuário cancela.
pub fn pick(app: &AppHandle) -> Result<Value, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Card de personagem", &["png", "json"])
        .blocking_pick_file();
    let Some(picked) = picked else { return Ok(Value::Null) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let size = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > MAX_FILE_BYTES {
        return Err("card grande demais (máximo 8 MB)".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    parse_card(&bytes)
}

/// Núcleo testável: bytes do arquivo → prévia `{ name, persona, greeting, examples, tags }`.
pub(crate) fn parse_card(bytes: &[u8]) -> Result<Value, String> {
    let raw = if bytes.starts_with(&PNG_SIGNATURE) { png_card_json(bytes)? } else { bytes.to_vec() };
    let doc: Value = serde_json::from_slice(&raw).map_err(|_| "o arquivo não é um card de personagem válido")?;
    // V2/V3 guardam os campos em `data`; V1 os guarda na raiz.
    let data = doc.get("data").filter(|d| d.is_object()).unwrap_or(&doc);
    let name = clean(field(data, "name"), MAX_NAME_CHARS);
    if name.is_empty() {
        return Err("o card não tem nome".into());
    }
    let persona = join_lines(&[field(data, "description"), field(data, "personality"), field(data, "scenario")]);
    Ok(json!({
        "name": name,
        "persona": persona,
        "greeting": clean(field(data, "first_mes"), MAX_FIELD_CHARS),
        "examples": clean(field(data, "mes_example"), MAX_FIELD_CHARS),
        "systemPrompt": clean(field(data, "system_prompt"), MAX_FIELD_CHARS),
        "tags": tags(data),
    }))
}

fn field<'a>(data: &'a Value, key: &str) -> &'a str {
    data.get(key).and_then(Value::as_str).unwrap_or("")
}

fn join_lines(parts: &[&str]) -> String {
    let joined = parts.iter().map(|p| clean(p, MAX_FIELD_CHARS)).filter(|p| !p.is_empty()).collect::<Vec<_>>().join("\n\n");
    joined.chars().take(MAX_FIELD_CHARS).collect()
}

/// Remove controles (menos quebra de linha) e corta no teto; o texto segue como texto, nunca HTML.
fn clean(text: &str, max: usize) -> String {
    let kept: String = text.chars().filter(|c| *c == '\n' || !c.is_control()).collect();
    kept.trim().chars().take(max).collect()
}

fn tags(data: &Value) -> Vec<String> {
    let list = data.get("tags").and_then(Value::as_array).cloned().unwrap_or_default();
    list.iter().filter_map(Value::as_str).map(|t| clean(t, 32)).filter(|t| !t.is_empty()).take(12).collect()
}

/// Percorre os chunks do PNG e decodifica o `tEXt` `ccv3` (preferido) ou `chara`.
fn png_card_json(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let (mut v2, mut v3) = (None, None);
    let mut at = PNG_SIGNATURE.len();
    while at + 12 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]) as usize;
        let kind = &bytes[at + 4..at + 8];
        let end = at.checked_add(8 + len).filter(|e| e + 4 <= bytes.len()).ok_or("PNG truncado")?;
        if kind == b"tEXt" {
            let body = &bytes[at + 8..end];
            let split = body.iter().position(|b| *b == 0).unwrap_or(body.len());
            match &body[..split] {
                b"ccv3" => v3 = Some(&body[(split + 1).min(body.len())..]),
                b"chara" => v2 = Some(&body[(split + 1).min(body.len())..]),
                _ => {}
            }
        }
        if kind == b"IEND" {
            break;
        }
        at = end + 4;
    }
    let encoded = v3.or(v2).ok_or("o PNG não tem dados de card de personagem")?;
    base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "dados do card corrompidos".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_with(keyword: &[u8], payload: &[u8]) -> Vec<u8> {
        let mut out = PNG_SIGNATURE.to_vec();
        let mut body = keyword.to_vec();
        body.push(0);
        body.extend_from_slice(payload);
        out.extend_from_slice(&(body.len() as u32).to_be_bytes());
        out.extend_from_slice(b"tEXt");
        out.extend_from_slice(&body);
        out.extend_from_slice(&[0, 0, 0, 0]);
        out.extend_from_slice(&[0, 0, 0, 0]);
        out.extend_from_slice(b"IEND");
        out.extend_from_slice(&[0, 0, 0, 0]);
        out
    }

    fn encode(json: &str) -> Vec<u8> {
        base64::engine::general_purpose::STANDARD.encode(json).into_bytes()
    }

    #[test]
    fn v2_png_card_maps_persona_and_first_message() {
        let card = r#"{"spec":"chara_card_v2","data":{"name":"Capitã Exemplo","description":"Direta.","personality":"Brincalhona.","first_mes":"Pronta?","tags":["jogos"]}}"#;
        let got = parse_card(&png_with(b"chara", &encode(card))).unwrap();
        assert_eq!(got["name"], "Capitã Exemplo");
        assert_eq!(got["persona"], "Direta.\n\nBrincalhona.");
        assert_eq!(got["greeting"], "Pronta?");
        assert_eq!(got["tags"][0], "jogos");
    }

    #[test]
    fn v3_chunk_wins_over_v2_when_both_exist() {
        let mut png = png_with(b"chara", &encode(r#"{"data":{"name":"Antigo"}}"#));
        let v3 = png_with(b"ccv3", &encode(r#"{"data":{"name":"Novo"}}"#));
        png.truncate(png.len() - 12);
        png.extend_from_slice(&v3[PNG_SIGNATURE.len()..]);
        assert_eq!(parse_card(&png).unwrap()["name"], "Novo");
    }

    #[test]
    fn v1_json_reads_fields_from_the_root() {
        let got = parse_card(br#"{"name":"Ana","description":"Calma."}"#).unwrap();
        assert_eq!(got["name"], "Ana");
        assert_eq!(got["persona"], "Calma.");
    }

    #[test]
    fn card_without_name_is_rejected() {
        assert!(parse_card(br#"{"data":{"description":"x"}}"#).is_err());
    }

    #[test]
    fn png_without_card_chunk_is_rejected() {
        assert!(parse_card(&png_with(b"Software", b"gimp")).unwrap_err().contains("não tem dados"));
    }

    #[test]
    fn truncated_png_does_not_panic() {
        let mut png = png_with(b"chara", &encode(r#"{"name":"A"}"#));
        png.truncate(png.len() - 20);
        assert!(parse_card(&png).is_err());
    }

    #[test]
    fn fields_are_capped_and_stripped_of_controls() {
        let long = "a".repeat(MAX_FIELD_CHARS * 2);
        let card = format!(r#"{{"name":"Ana\u0007","description":"{long}"}}"#);
        let got = parse_card(card.as_bytes()).unwrap();
        assert_eq!(got["name"], "Ana");
        assert_eq!(got["persona"].as_str().unwrap().chars().count(), MAX_FIELD_CHARS);
    }
}
