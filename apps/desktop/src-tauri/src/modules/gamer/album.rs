//! Álbum de momentos compartilhados (roadmap #10): eventos de sessão que o USUÁRIO escolheu guardar
//! viram cartões locais, com uma legenda (escrita por ele ou pedida à Mika). Diferente do resumo de
//! sessão: é uma coleção que ele monta, edita e exporta.
//!
//! Mesma conexão de [`SessionDb`]; a tabela entra pela migração v2 de `session_db.rs`.

use std::collections::HashMap;

use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use uuid::Uuid;

use super::game_moment_commentary::CommentGenerator;
use super::iso_time::{format_iso8601, now_ms};
use super::session_db::SessionDb;
use super::session_types::GameEvent;
use crate::config::store::ConfigStore;
use crate::modules::chat::load_prompt_no_handle;

pub(super) const CREATE_ALBUM: &str = "
    CREATE TABLE IF NOT EXISTS album_moments (
        id TEXT PRIMARY KEY,
        game_name TEXT NOT NULL,
        kind TEXT NOT NULL,
        description TEXT NOT NULL,
        happened_at TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
    )
";

/// Legenda é um cartão, não um texto longo.
pub const MAX_CAPTION_CHARS: usize = 280;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AlbumMoment {
    pub id: String,
    pub game_name: String,
    pub kind: String,
    pub description: String,
    pub happened_at: String,
    pub caption: String,
    pub created_at: String,
}

const COLUMNS: &str = "id, game_name, kind, description, happened_at, caption, created_at";

fn row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AlbumMoment> {
    Ok(AlbumMoment {
        id: row.get(0)?,
        game_name: row.get(1)?,
        kind: row.get(2)?,
        description: row.get(3)?,
        happened_at: row.get(4)?,
        caption: row.get(5)?,
        created_at: row.get(6)?,
    })
}

/// Guarda o evento. O mesmo evento guardado duas vezes devolve o cartão que já existe.
pub fn add(db: &SessionDb, game_name: &str, event: &GameEvent) -> Result<AlbumMoment, String> {
    let conn = db.lock()?;
    let existing = conn
        .query_row(
            &format!("SELECT {COLUMNS} FROM album_moments WHERE game_name = ?1 AND happened_at = ?2 AND description = ?3"),
            params![game_name, event.timestamp, event.description],
            row,
        )
        .optional()
        .map_err(|e| format!("álbum: {e}"))?;
    if let Some(moment) = existing {
        return Ok(moment);
    }
    let moment = AlbumMoment {
        id: Uuid::new_v4().to_string(),
        game_name: game_name.to_string(),
        kind: event.kind.clone(),
        description: event.description.clone(),
        happened_at: event.timestamp.clone(),
        caption: String::new(),
        created_at: format_iso8601(now_ms()),
    };
    conn.execute(
        &format!("INSERT INTO album_moments ({COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"),
        params![moment.id, moment.game_name, moment.kind, moment.description, moment.happened_at, moment.caption, moment.created_at],
    )
    .map_err(|e| format!("álbum: {e}"))?;
    Ok(moment)
}

/// O momento mais recente primeiro (pela hora em que aconteceu, não pela hora em que foi guardado).
pub fn list(db: &SessionDb) -> Result<Vec<AlbumMoment>, String> {
    let conn = db.lock()?;
    let mut stmt = conn
        .prepare(&format!("SELECT {COLUMNS} FROM album_moments ORDER BY happened_at DESC, rowid DESC"))
        .map_err(|e| format!("álbum: {e}"))?;
    let rows = stmt.query_map([], row).map_err(|e| format!("álbum: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("álbum: {e}"))
}

pub fn get(db: &SessionDb, id: &str) -> Result<Option<AlbumMoment>, String> {
    let conn = db.lock()?;
    conn.query_row(&format!("SELECT {COLUMNS} FROM album_moments WHERE id = ?1"), params![id], row)
        .optional()
        .map_err(|e| format!("álbum: {e}"))
}

/// Grava a legenda já aparada no teto do cartão. `Ok(false)` quando o cartão não existe mais.
pub fn set_caption(db: &SessionDb, id: &str, caption: &str) -> Result<bool, String> {
    let caption: String = caption.trim().chars().take(MAX_CAPTION_CHARS).collect();
    let conn = db.lock()?;
    let changed = conn
        .execute("UPDATE album_moments SET caption = ?1 WHERE id = ?2", params![caption, id])
        .map_err(|e| format!("álbum: {e}"))?;
    Ok(changed > 0)
}

pub fn remove(db: &SessionDb, id: &str) -> Result<bool, String> {
    let conn = db.lock()?;
    let changed = conn.execute("DELETE FROM album_moments WHERE id = ?1", params![id]).map_err(|e| format!("álbum: {e}"))?;
    Ok(changed > 0)
}

/// A legenda que a Mika escreve para o cartão. `Err` quando o modelo falha ou devolve vazio: nada é
/// inventado no lugar.
pub async fn narrate(store: &ConfigStore, generator: &dyn CommentGenerator, moment: &AlbumMoment) -> Result<String, String> {
    let vars: HashMap<String, String> = [
        ("game".to_string(), moment.game_name.clone()),
        ("type".to_string(), moment.kind.clone()),
        ("description".to_string(), moment.description.clone()),
        ("language".to_string(), crate::config::locale::app_language(store)),
    ]
    .into_iter()
    .collect();
    let prompt = load_prompt_no_handle("gamer-companion", "album-caption", &vars)?;
    let text = generator.generate(&prompt).await?;
    let caption = text.trim().trim_matches('"').trim();
    if caption.is_empty() {
        return Err("a Mika não escreveu nada".into());
    }
    Ok(caption.chars().take(MAX_CAPTION_CHARS).collect())
}

#[cfg(test)]
#[path = "album_tests.rs"]
mod tests;
