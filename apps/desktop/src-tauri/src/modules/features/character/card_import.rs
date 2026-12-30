//! "Importar card" da tela Personagem: lê um card de personagem (PNG com o chunk `chara`/`ccv3`,
//! `.charx` ou `.json` puro, spec V1/V2/V3) e devolve só uma PRÉVIA. Nada é gravado aqui: o renderer
//! mostra a prévia e grava os campos de `character.*` e as fichas depois do aceite do usuário.
//!
//! O arquivo vem do diálogo nativo aberto AQUI, nunca de um caminho enviado pelo renderer. O card é
//! entrada não confiável: teto de tamanho do arquivo, teto por campo e controles removidos. O que o teto
//! corta volta em `cut`, para a prévia dizer.

use std::io::Read;

use base64::Engine as _;
use serde_json::{json, Value};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use super::card_book;
use super::card_macros::{user_name, Names};

const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_FIELD_CHARS: usize = 4000;
const MAX_NAME_CHARS: usize = 80;
const MAX_GREETINGS: usize = 20;
const PNG_SIGNATURE: [u8; 8] = *b"\x89PNG\r\n\x1a\n";
const ZIP_SIGNATURE: [u8; 4] = *b"PK\x03\x04";
/// The card inside a `.charx`, next to images and sounds the app does not use.
const CHARX_CARD: &str = "card.json";

/// Abre o diálogo e devolve a prévia. `null` quando o usuário cancela.
pub fn pick(app: &AppHandle) -> Result<Value, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Card de personagem", &["png", "json", "charx"])
        .blocking_pick_file();
    let Some(picked) = picked else { return Ok(Value::Null) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let size = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > MAX_FILE_BYTES {
        return Err("card grande demais (máximo 32 MB)".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    let user = crate::state::config_store(app).ok().and_then(|config| user_name(&config));
    parse_card(&bytes, user)
}

/// Núcleo testável: bytes do arquivo → prévia, já com os nomes no lugar de `{{char}}` e `{{user}}`.
pub(crate) fn parse_card(bytes: &[u8], user: Option<String>) -> Result<Value, String> {
    let raw = if bytes.starts_with(&PNG_SIGNATURE) {
        png_card_json(bytes)?
    } else if bytes.starts_with(&ZIP_SIGNATURE) {
        charx_card_json(bytes)?
    } else {
        bytes.to_vec()
    };
    let raw = raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&raw);
    let doc: Value = serde_json::from_slice(raw).map_err(|_| "o arquivo não é um card de personagem válido")?;
    // V2/V3 guardam os campos em `data`; V1 os guarda na raiz.
    let data = doc.get("data").filter(|d| d.is_object()).unwrap_or(&doc);
    let name = clean(field(data, "name"), MAX_NAME_CHARS);
    if name.is_empty() {
        return Err("o card não tem nome".into());
    }
    Ok(preview(data, name, user))
}

fn preview(data: &Value, name: String, user: Option<String>) -> Value {
    // V3: the name the texts use, when the card is titled something longer.
    let nickname = clean(field(data, "nickname"), MAX_NAME_CHARS);
    let spoken_name = if nickname.is_empty() { name } else { nickname };
    let names = Names::of_card(&spoken_name, user.clone());
    let mut reader = Reader { data, names: &names, cut: Vec::new() };
    let persona = ["description", "personality", "scenario"].map(|key| reader.text(key));
    let greetings = reader.greetings();
    let examples = reader.text("mes_example").replace("<START>", "").replace("<start>", "");
    let (system_prompt, final_reminder, creator_notes) = (reader.text("system_prompt"), reader.text("post_history_instructions"), reader.text("creator_notes"));
    let mut cut = reader.cut;
    let book = card_book::read(data, &names);
    if book.cut {
        cut.push("character_book");
    }
    let mut card = json!({
        "name": spoken_name,
        "persona": persona.into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join("\n\n"),
        "greetings": greetings,
        "examples": examples.trim(),
        "systemPrompt": system_prompt,
        "finalReminder": final_reminder,
        "creatorNotes": creator_notes,
        "tags": tags(data),
        "notes": book.notes,
        "skippedNotes": book.skipped,
        "cut": cut,
        "needsUserName": false,
    });
    card["needsUserName"] = json!(user.is_none() && card.to_string().contains("{{user}}"));
    card
}

struct Reader<'a> {
    data: &'a Value,
    names: &'a Names,
    /// Fields that went over the limit.
    cut: Vec<&'static str>,
}

impl Reader<'_> {
    fn text(&mut self, key: &'static str) -> String {
        self.keep(key, field(self.data, key))
    }

    fn keep(&mut self, key: &'static str, raw: &str) -> String {
        let filled = self.names.fill(raw);
        if clean(&filled, usize::MAX).chars().count() > MAX_FIELD_CHARS && !self.cut.contains(&key) {
            self.cut.push(key);
        }
        clean(&filled, MAX_FIELD_CHARS)
    }

    /// The first line of the card, then the alternatives; the user picks one on the preview.
    fn greetings(&mut self) -> Vec<String> {
        let mut all = vec![self.text("first_mes")];
        for other in self.data["alternate_greetings"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            all.push(self.keep("alternate_greetings", other));
        }
        let mut kept: Vec<String> = Vec::new();
        for greeting in all {
            if !greeting.is_empty() && !kept.contains(&greeting) {
                kept.push(greeting);
            }
        }
        kept.truncate(MAX_GREETINGS);
        kept
    }
}

fn field<'a>(data: &'a Value, key: &str) -> &'a str {
    data.get(key).and_then(Value::as_str).unwrap_or("")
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

fn charx_card_json(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).map_err(|_| "o arquivo .charx está corrompido")?;
    let card = archive.by_name(CHARX_CARD).map_err(|_| "o .charx não tem dados de card de personagem")?;
    let mut json = Vec::new();
    // A small zip can hold a huge file: the limit is on what comes out.
    card.take(MAX_FILE_BYTES + 1).read_to_end(&mut json).map_err(|_| "o arquivo .charx está corrompido")?;
    if json.len() as u64 > MAX_FILE_BYTES {
        return Err("card grande demais (máximo 32 MB)".into());
    }
    Ok(json)
}

#[cfg(test)]
#[path = "card_import_tests.rs"]
mod tests;
