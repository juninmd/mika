//! Cross-session chat recall read: bounded, owner-gated, read-only.
//!
//! Ctrl+K Recall used to search only the active conversation, so anything said in another named
//! conversation was invisible. This reads the most recent messages of the most recent sessions
//! straight from `chat.db` (`ChatDb::lock`, same connection pattern as `chat_recap.rs`), stamping
//! each row with its session id and title so the renderer can label and jump to the exact chat.
//!
//! Every dimension is bounded: at most `session_limit` sessions, `message_limit` messages per
//! session (newest ones, returned chronologically) and `max_chars` characters per message. A long
//! conversation can never turn the palette into an unbounded query.

use rusqlite::params;

use super::chat_db::ChatDb;
use super::history::ChatMessage;

pub const RECALL_ROLES: [&str; 4] = ["user", "assistant", "system", "user-unanswered"];

#[derive(Debug, Clone)]
pub struct SearchMessage {
    pub session_id: String,
    pub session_title: String,
    pub message: ChatMessage,
}

fn truncate_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    text.chars().take(max_chars).collect()
}

/// Messages of the most recent sessions (newest session first, messages chronological inside each
/// session), each stamped with its session id/title and truncated to `max_chars` characters.
pub fn search_messages(
    db: &ChatDb,
    session_limit: usize,
    message_limit: usize,
    max_chars: usize,
) -> Result<Vec<SearchMessage>, String> {
    let conn = db.lock()?;
    let mut session_stmt = conn
        .prepare(
            "SELECT id, title FROM chat_sessions ORDER BY updated_at DESC, created_at DESC, id ASC LIMIT ?1",
        )
        .map_err(|e| format!("search_messages: {e}"))?;
    let sessions = session_stmt
        .query_map(params![session_limit as i64], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| format!("search_messages: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("search_messages: {e}"))?;

    let mut out = Vec::new();
    for (session_id, session_title) in sessions {
        let mut stmt = conn
            .prepare(
                "SELECT id, role, content, created_at FROM messages \
                 WHERE session_id = ?1 AND role IN (?2, ?3, ?4, ?5) \
                 ORDER BY seq DESC, rowid DESC LIMIT ?6",
            )
            .map_err(|e| format!("search_messages: {e}"))?;
        let rows = stmt
            .query_map(
                params![
                    session_id,
                    RECALL_ROLES[0],
                    RECALL_ROLES[1],
                    RECALL_ROLES[2],
                    RECALL_ROLES[3],
                    message_limit as i64
                ],
                |row| {
                    Ok(ChatMessage {
                        id: row.get(0)?,
                        role: row.get(1)?,
                        content: row.get(2)?,
                        timestamp_ms: row.get::<_, i64>(3)? as u64,
                        attachment_previews: Vec::new(),
                    })
                },
            )
            .map_err(|e| format!("search_messages: {e}"))?;
        let mut batch = rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("search_messages: {e}"))?;
        batch.reverse();
        for mut message in batch {
            message.content = truncate_chars(&message.content, max_chars);
            out.push(SearchMessage { session_id: session_id.clone(), session_title: session_title.clone(), message });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            id: format!("{role}-{content}"),
            role: role.to_string(),
            content: content.to_string(),
            timestamp_ms: 1,
            attachment_previews: Vec::new(),
        }
    }

    #[test]
    fn returns_messages_from_every_recent_session_stamped_with_session_and_title() {
        let db = ChatDb::open_in_memory().unwrap();
        let main = db.current_session_id().unwrap();
        db.append(&main, 0, &message("user", "Conversa principal")).unwrap();
        let malenia = db.create_session("Malenia").unwrap();
        db.append(&malenia.id, 0, &message("user", "Malenia é a chefe mais difícil")).unwrap();
        db.append(&malenia.id, 1, &message("assistant", "Cuidado com a dança")).unwrap();

        let rows = search_messages(&db, 50, 200, 8000).unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].session_id, malenia.id);
        assert_eq!(rows[0].session_title, "Malenia");
        assert_eq!(rows[0].message.content, "Malenia é a chefe mais difícil");
        assert_eq!(rows[1].message.role, "assistant");
        assert_eq!(rows[2].session_title, "Conversa principal");
        assert_eq!(rows[2].message.content, "Conversa principal");
    }

    #[test]
    fn bounds_sessions_messages_and_truncates_by_characters() {
        let db = ChatDb::open_in_memory().unwrap();
        let main = db.current_session_id().unwrap();
        let long = "é".repeat(30);
        db.append(&main, 0, &message("user", &long)).unwrap();
        let newer = db.create_session("Nova").unwrap();
        for i in 0..5 {
            db.append(&newer.id, i, &message("user", &format!("msg-{i}"))).unwrap();
        }

        let one_session = search_messages(&db, 1, 3, 10).unwrap();
        assert_eq!(one_session.len(), 3);
        assert_eq!(
            one_session.iter().map(|row| row.message.content.as_str()).collect::<Vec<_>>(),
            vec!["msg-2", "msg-3", "msg-4"]
        );
        assert!(one_session.iter().all(|row| row.session_title == "Nova"));

        let truncated = search_messages(&db, 50, 200, 10).unwrap();
        let long_row = truncated.iter().find(|row| row.message.content.starts_with('é')).unwrap();
        assert_eq!(long_row.message.content.chars().count(), 10);
    }

    #[test]
    fn skips_tool_rows_and_starts_empty_when_the_database_is_empty() {
        let db = ChatDb::open_in_memory().unwrap();
        assert!(search_messages(&db, 50, 200, 8000).unwrap().is_empty());

        let session = db.current_session_id().unwrap();
        db.append(&session, 0, &message("tool", "{}")).unwrap();
        db.append(&session, 1, &message("user", "só a fala")).unwrap();
        let rows = search_messages(&db, 50, 200, 8000).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].message.content, "só a fala");
    }
}
