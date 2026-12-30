//! Persistência SQLite do histórico de chat — porte de `messages-table.ts`
//! (`apps/desktop/src/main/services/chat/messages-table.ts`), schema campo a campo.
//!
//! **`rusqlite`, não `libsql`** (`docs/tauri-rust-migration.md` §1, decisão aberta): conferido que
//! `messages-table.ts` só usa DDL/DML padrão (`CREATE TABLE`, `CREATE UNIQUE INDEX`,
//! `ALTER TABLE ADD COLUMN`, `SELECT MAX`, `INSERT ... ON CONFLICT DO UPDATE`, `DELETE`) — nenhuma
//! função só-libSQL, mesma verificação que `modules/memory.rs` já documentou para `memory.db`. O
//! arquivo que `bootstrapChat` abre hoje (`db.getDatabase('chat.db', 'plugins/mika.chat')`) é
//! SQLite puro em modo `file:` do libSQL — byte compatível com `rusqlite`. `libsql` (crate Rust)
//! segue em pré-lançamento (`0.10.0-pre.4`); sem motivo para arriscar essa API instável aqui.
//!
//! **Mesmo arquivo, não um novo.** `db_path` reproduz `<app_data_dir>/plugins/mika.chat/chat.db` —
//! o caminho exato que `bootstrapChat` já abre. `CREATE ... IF NOT EXISTS`/`ADD COLUMN` idempotente
//! (mesmo truque de `addColumnIfMissing`) preservam as linhas que o usuário já tem. Os 3 canais
//! `mika:chat-*` que tocam histórico já são todos resolvidos aqui, nunca mais no sidecar
//! (`bridge.rs`) — não há dois processos Rust/Node escrevendo a MESMA sessão ao mesmo tempo.
//!
//! **Sessão "atual":** ver `session_adoption.rs` — resolvida uma vez, gravada em `chat_current_session` (tabela própria, nunca escrita pelo TypeScript).
//!
//! **Banco corrompido falha alto:** `open` propaga o erro do SQLite (ex.: "file is not a
//! database") em vez de devolver um `ChatDb` que mais tarde parece "conversa vazia" — histórico
//! vazio é indistinguível de conversa nova, e é exatamente essa confusão que não se pode introduzir.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use tauri::AppHandle;

use super::history::{AttachmentPreview, ChatMessage};
use super::session_adoption;
use crate::modules::sqlite_migrate::migrate;

pub const DEFAULT_SESSION_TITLE: &str = "Conversa principal";
pub const NEW_SESSION_TITLE: &str = "Nova conversa";
pub const MAX_SESSION_TITLE_CHARS: usize = 80;

const CREATE_MESSAGES: &str = "
    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        tool_call_id TEXT,
        tool_name TEXT,
        tokens INTEGER,
        created_at INTEGER NOT NULL,
        source TEXT
    )
";

const CREATE_MESSAGES_INDEX: &str = "CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_seq ON messages(session_id, seq)";

const CREATE_CURRENT_SESSION: &str = "
    CREATE TABLE IF NOT EXISTS chat_current_session (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        session_id TEXT NOT NULL
    )
";

// 04-memory.md §"Curto prazo", MUST: "o resumo rolante é gerado por LLM e guardado, não
// recalculado a cada turno" — uma linha por sessão, `summarized_through` marca até qual índice
// (0-based, exclusivo) da janela completa de mensagens o resumo já cobre, para
// `HistoryStore::overflow_for_summary` só mandar ao LLM o que ainda não foi resumido.
const CREATE_ROLLING_SUMMARY: &str = "
    CREATE TABLE IF NOT EXISTS chat_rolling_summary (
        session_id TEXT PRIMARY KEY,
        summary TEXT NOT NULL,
        summarized_through INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    )
";

// `ALTER TABLE ... ADD COLUMN` não tem `IF NOT EXISTS` no SQLite: `migrate` tolera "duplicate column"
// nesse statement (banco legado `user_version = 0` que já tem `source`). Parte da migração 1.
const ADD_SOURCE_COLUMN: &str = "ALTER TABLE messages ADD COLUMN source TEXT";

// Migração 4: miniaturas das imagens anexadas à mensagem do usuário (JSON `[{mimeType, preview}]`);
// NULL nas linhas antigas e nas que não têm imagem. Apagar as linhas leva as miniaturas junto.
const ADD_ATTACHMENT_PREVIEWS_COLUMN: &str = "ALTER TABLE messages ADD COLUMN attachment_previews TEXT";

// Migração 3: conversas nomeadas. A sessão "atual" já existente entra como "Conversa principal"
// (o mesmo título que `ensure_session_row` usa para um banco novo).
const CREATE_SESSIONS: &str = "
    CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    )
";

const SEED_CURRENT_SESSION: &str = "
    INSERT OR IGNORE INTO chat_sessions (id, title, created_at, updated_at)
    SELECT session_id, 'Conversa principal',
        CAST(strftime('%s', 'now') AS INTEGER) * 1000,
        CAST(strftime('%s', 'now') AS INTEGER) * 1000
    FROM chat_current_session WHERE id = 1
";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChatSession {
    pub id: String,
    pub title: String,
    pub message_count: usize,
    pub updated_at: u64,
}

impl ChatSession {
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.id,
            "title": self.title,
            "messageCount": self.message_count,
            "updatedAt": self.updated_at,
        })
    }
}

/// Título de conversa: aparado, 1..=80 caracteres. Recusa vazio, só espaços e excesso.
pub fn validate_session_title(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("o título da conversa não pode ficar vazio".to_string());
    }
    if trimmed.chars().count() > MAX_SESSION_TITLE_CHARS {
        return Err(format!("o título da conversa passa de {MAX_SESSION_TITLE_CHARS} caracteres"));
    }
    Ok(trimmed.to_string())
}

// Migração 2: `summarized_through` passou a contar só mensagens user/assistant (as que
// `to_turn_history` entrega ao modelo). O valor gravado antes contava as mensagens CRUAS, `system`
// (turno que falhou) incluído — lido como está, o recorte deslocava e o resumo cobria a mensagem
// errada. Converte uma única vez: conversacionais entre as primeiras `summarized_through` cruas.
const MIGRATE_SUMMARIZED_THROUGH_TO_CONVERSATIONAL: &str = "
    UPDATE chat_rolling_summary SET summarized_through = (
        SELECT COUNT(*) FROM messages m
        WHERE m.session_id = chat_rolling_summary.session_id
          AND m.role IN ('user', 'assistant')
          AND (SELECT COUNT(*) FROM messages p WHERE p.session_id = m.session_id AND p.seq < m.seq) < chat_rolling_summary.summarized_through
    )
";

pub struct ChatDb {
    conn: Mutex<Connection>,
}

impl ChatDb {
    /// Abre (ou cria) `chat.db` em `path`, garante o diretório pai e o schema — idempotente e
    /// reversível, igual a `modules::memory::MemoryStore::open`.
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("não criou {}: {e}", parent.display()))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("não abriu {}: {e}", path.display()))?;
        Self::from_connection(conn)
    }

    /// Banco efêmero em memória — só para teste (ver `HistoryStore::attach_for_test`).
    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory().map_err(|e| format!("não abriu :memory:: {e}"))?;
        Self::from_connection(conn)
    }

    fn from_connection(conn: Connection) -> Result<Self, String> {
        apply_pragmas(&conn)?;
        let migration_1 = [CREATE_MESSAGES, CREATE_MESSAGES_INDEX, ADD_SOURCE_COLUMN, CREATE_CURRENT_SESSION, CREATE_ROLLING_SUMMARY].join(";\n");
        let migration_3 = [CREATE_SESSIONS, SEED_CURRENT_SESSION].join(";\n");
        migrate(
            &conn,
            &[&migration_1, MIGRATE_SUMMARIZED_THROUGH_TO_CONVERSATIONAL, &migration_3, ADD_ATTACHMENT_PREVIEWS_COLUMN],
        )
        .map_err(|e| format!("chat.db: {e}"))?;
        Ok(Self { conn: Mutex::new(conn) })
    }

    /// `pub(super)`: `chat_recap.rs` reusa esta conexão — ver o cabeçalho de lá.
    pub(super) fn lock(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.conn.lock().map_err(|_| "banco de chat envenenado".to_string())
    }

    /// A sessão "atual" — resolvida e gravada uma única vez (ver `session_adoption.rs`); toda
    /// chamada seguinte só lê `chat_current_session`.
    pub fn current_session_id(&self) -> Result<String, String> {
        let conn = self.lock()?;
        let id = if let Some(id) = read_current_session_id(&conn)? {
            id
        } else {
            let adopted = session_adoption::most_recent_ts_session(&conn)?.unwrap_or_else(session_adoption::new_session_id);
            // `OR IGNORE` + releitura: se duas aberturas concorrentes do MESMO arquivo caírem aqui ao
            // mesmo tempo (ver `HistoryStore::ensure_persistence`), só a primeira grava — a segunda lê
            // de volta o valor que venceu, nunca duas sessões "atuais" divergentes.
            conn.execute("INSERT OR IGNORE INTO chat_current_session (id, session_id) VALUES (1, ?1)", params![adopted])
                .map_err(|e| format!("current_session_id: {e}"))?;
            read_current_session_id(&conn)?.ok_or_else(|| "current_session_id: não gravou".to_string())?
        };
        ensure_session_row(&conn, &id, now_ms())?;
        Ok(id)
    }

    /// Conversas salvas, da mais recente para a mais antiga. Garante a linha da sessão atual mesmo
    /// em banco recém-migrado, para a UI nunca ver uma lista vazia com uma conversa aberta.
    pub fn list_sessions(&self) -> Result<Vec<ChatSession>, String> {
        let current = self.current_session_id()?;
        let conn = self.lock()?;
        ensure_session_row(&conn, &current, now_ms())?;
        let mut stmt = conn
            .prepare(
                "SELECT s.id, s.title, s.updated_at, \
                    (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id AND m.role IN ('user', 'assistant', 'system')) \
                 FROM chat_sessions s ORDER BY s.updated_at DESC, s.created_at DESC, s.id ASC",
            )
            .map_err(|e| format!("list_sessions: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ChatSession {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    updated_at: row.get::<_, i64>(2)? as u64,
                    message_count: row.get::<_, i64>(3)? as usize,
                })
            })
            .map_err(|e| format!("list_sessions: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("list_sessions: {e}"))
    }

    pub fn session(&self, id: &str) -> Result<Option<ChatSession>, String> {
        let conn = self.lock()?;
        read_session(&conn, id)
    }

    /// Cria uma conversa vazia e a coloca como atual.
    pub fn create_session(&self, title: &str) -> Result<ChatSession, String> {
        let title = validate_session_title(title)?;
        let id = session_adoption::new_session_id();
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| format!("create_session: {e}"))?;
        let latest: Option<i64> = tx
            .query_row("SELECT MAX(updated_at) FROM chat_sessions", [], |row| row.get(0))
            .map_err(|e| format!("create_session: {e}"))?;
        let now = now_ms().max(latest.map(|value| value as u64 + 1).unwrap_or(0));
        tx.execute(
            "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, title, now as i64, now as i64],
        )
        .map_err(|e| format!("create_session: {e}"))?;
        tx.execute(
            "INSERT INTO chat_current_session (id, session_id) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET session_id = excluded.session_id",
            params![id],
        )
        .map_err(|e| format!("create_session: {e}"))?;
        tx.commit().map_err(|e| format!("create_session: {e}"))?;
        Ok(ChatSession { id, title, message_count: 0, updated_at: now })
    }

    pub fn rename_session(&self, id: &str, title: &str) -> Result<ChatSession, String> {
        let title = validate_session_title(title)?;
        let now = now_ms();
        let conn = self.lock()?;
        let changed = conn
            .execute(
                "UPDATE chat_sessions SET title = ?2, updated_at = MAX(?3, updated_at + 1, COALESCE((SELECT MAX(updated_at) FROM chat_sessions), 0) + 1) WHERE id = ?1",
                params![id, title, now as i64],
            )
            .map_err(|e| format!("rename_session: {e}"))?;
        if changed == 0 {
            return Err(format!("conversa '{id}' não encontrada"));
        }
        read_session(&conn, id)?.ok_or_else(|| format!("conversa '{id}' não encontrada"))
    }

    /// Troca a sessão atual; erro se o id não existir (nunca deixa um ponteiro órfão).
    pub fn set_current_session_id(&self, id: &str) -> Result<(), String> {
        let conn = self.lock()?;
        if read_session_row(&conn, id)?.is_none() {
            return Err(format!("conversa '{id}' não encontrada"));
        }
        conn.execute(
            "INSERT INTO chat_current_session (id, session_id) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET session_id = excluded.session_id",
            params![id],
        )
        .map_err(|e| format!("set_current_session_id: {e}"))?;
        Ok(())
    }

    /// Remove a conversa, suas mensagens e seu resumo rolante na MESMA transação. O chamador
    /// (`HistoryStore::delete_session`) já garantiu que não é a última e escolheu a substituta.
    pub fn remove_session(&self, id: &str) -> Result<(), String> {
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| format!("remove_session: {e}"))?;
        tx.execute("DELETE FROM chat_rolling_summary WHERE session_id = ?1", params![id]).map_err(|e| format!("remove_session: {e}"))?;
        tx.execute("DELETE FROM messages WHERE session_id = ?1", params![id]).map_err(|e| format!("remove_session: {e}"))?;
        let removed = tx.execute("DELETE FROM chat_sessions WHERE id = ?1", params![id]).map_err(|e| format!("remove_session: {e}"))?;
        if removed == 0 {
            return Err(format!("conversa '{id}' não encontrada"));
        }
        tx.commit().map_err(|e| format!("remove_session: {e}"))
    }

    /// Mensagens na ordem de `seq`, e o próximo `seq` livre — porte de `nextSeqFor` (`MAX(seq)+1`,
    /// ou `0` para sessão vazia).
    pub fn restore(&self, session_id: &str) -> Result<(Vec<ChatMessage>, i64), String> {
        let conn = self.lock()?;
        let mut stmt = conn
            .prepare("SELECT id, role, content, created_at, attachment_previews FROM messages WHERE session_id = ?1 ORDER BY seq ASC")
            .map_err(|e| format!("restore: {e}"))?;
        let rows = stmt
            .query_map(params![session_id], |row| {
                Ok(ChatMessage {
                    id: row.get(0)?,
                    role: row.get(1)?,
                    content: row.get(2)?,
                    timestamp_ms: row.get::<_, i64>(3)? as u64,
                    attachment_previews: decode_previews(row.get(4)?),
                })
            })
            .map_err(|e| format!("restore: {e}"))?;
        let messages = rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("restore: {e}"))?;

        let next_seq = conn
            .query_row("SELECT MAX(seq) FROM messages WHERE session_id = ?1", params![session_id], |row| {
                row.get::<_, Option<i64>>(0)
            })
            .map_err(|e| format!("restore: {e}"))?
            .map(|max| max + 1)
            .unwrap_or(0);

        Ok((messages, next_seq))
    }

    /// Grava uma mensagem em `seq`. `HistoryStore` mantém `seq` sob o MESMO lock do array em
    /// memória — duas chamadas concorrentes nunca disputam `seq` (teste em `history_store.rs`).
    ///
    /// **Id duplicado é ERRO, nunca sobrescrita.** O contrato anterior (`ON CONFLICT(id) DO UPDATE
    /// SET content = excluded.content`) trocava o texto de uma linha já gravada pelo texto novo e
    /// ainda devolvia `Ok` — quando dois turnos recebiam o mesmo id (o relógio só fornecia o
    /// milissegundo, ver `send.rs::message_id`), uma mensagem era destruída em silêncio, em qualquer
    /// sessão. Aqui a linha existente fica intacta e a perda é reportada a quem chamou.
    ///
    /// `ON CONFLICT(id)` só cobre a colisão de PRIMARY KEY: a de `UNIQUE(session_id, seq)` continua
    /// subindo como erro do SQLite, que é o sinal que `chat_write::is_seq_conflict` usa para retentar.
    pub fn append(&self, session_id: &str, seq: i64, message: &ChatMessage) -> Result<(), String> {
        let previews = if message.attachment_previews.is_empty() {
            None
        } else {
            Some(serde_json::to_string(&message.attachment_previews).map_err(|e| format!("append: prévias: {e}"))?)
        };
        let conn = self.lock()?;
        let inserted = conn
            .execute(
                "INSERT INTO messages (id, session_id, seq, role, content, created_at, attachment_previews) \
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
                 ON CONFLICT(id) DO NOTHING",
                params![
                    message.id,
                    session_id,
                    seq,
                    message.role,
                    message.content,
                    message.timestamp_ms as i64,
                    previews
                ],
            )
            .map_err(|e| format!("append: {e}"))?;
        if inserted == 0 {
            return Err(format!("append: id de mensagem duplicado: {}", message.id));
        }
        conn.execute(
            "UPDATE chat_sessions SET updated_at = MAX(?2, updated_at + 1, COALESCE((SELECT MAX(updated_at) FROM chat_sessions), 0) + 1) WHERE id = ?1",
            params![session_id, now_ms() as i64],
        )
        .map_err(|e| format!("append: {e}"))?;
        Ok(())
    }

    /// Porte de `clearMessageRows(db, sessionId)`, mais o resumo rolante da sessão — o resumo
    /// descreve exatamente as mensagens apagadas, então sai na MESMA transação (nunca um sem o
    /// outro). Devolve quantas mensagens saíram (ver `history_store.rs`).
    pub fn clear_session(&self, session_id: &str) -> Result<usize, String> {
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| format!("clear_session: {e}"))?;
        tx.execute("DELETE FROM chat_rolling_summary WHERE session_id = ?1", params![session_id]).map_err(|e| format!("clear_session: {e}"))?;
        let removed = tx.execute("DELETE FROM messages WHERE session_id = ?1", params![session_id]).map_err(|e| format!("clear_session: {e}"))?;
        tx.commit().map_err(|e| format!("clear_session: {e}"))?;
        Ok(removed)
    }

    /// Apaga da sessão a mensagem em `seq` e tudo depois dela, junto do resumo rolante que
    /// descrevia esse trecho, na MESMA transação — nunca um sem o outro. Outras sessões ficam
    /// intactas. Devolve quantas linhas saíram.
    pub fn truncate_from(&self, session_id: &str, seq: i64) -> Result<usize, String> {
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| format!("truncate_from: {e}"))?;
        let removed = truncate_tx(&tx, session_id, seq)?;
        tx.commit().map_err(|e| format!("truncate_from: {e}"))?;
        Ok(removed)
    }

    /// Acha o `seq` da mensagem pelo id DENTRO da sessão e trunca a partir dela na mesma transação:
    /// outra conexão não consegue inserir entre a busca e o delete e ver a linha nova sumir.
    pub fn truncate_from_message(&self, session_id: &str, message_id: &str) -> Result<usize, String> {
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|e| format!("truncate_from: {e}"))?;
        let seq: Option<i64> = tx
            .query_row(
                "SELECT seq FROM messages WHERE session_id = ?1 AND id = ?2",
                params![session_id, message_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("truncate_from: {e}"))?;
        let Some(seq) = seq else {
            return Err(format!("truncate_from: mensagem '{message_id}' não encontrada na conversa"));
        };
        let removed = truncate_tx(&tx, session_id, seq)?;
        tx.commit().map_err(|e| format!("truncate_from: {e}"))?;
        Ok(removed)
    }

    /// "Apagar tudo": todas as sessões, não só a corrente. Quem migrou da versão TS tem várias
    /// sessões em `chat.db`, e apagar só a corrente deixava as outras (com o texto das conversas)
    /// no disco enquanto a tool respondia sucesso. A sessão corrente continua existindo, vazia.
    pub fn clear_all(&self) -> Result<usize, String> {
        let current = self.current_session_id()?;
        let mut conn = self.lock()?;
        let now = now_ms() as i64;
        let tx = conn.transaction().map_err(|e| format!("clear_all: {e}"))?;
        tx.execute("DELETE FROM chat_rolling_summary", []).map_err(|e| format!("clear_all: {e}"))?;
        let removed = tx.execute("DELETE FROM messages", []).map_err(|e| format!("clear_all: {e}"))?;
        tx.execute("DELETE FROM chat_sessions WHERE id <> ?1", params![current]).map_err(|e| format!("clear_all: {e}"))?;
        tx.execute(
            "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?3) \
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at",
            params![current, DEFAULT_SESSION_TITLE, now],
        )
        .map_err(|e| format!("clear_all: {e}"))?;
        tx.commit().map_err(|e| format!("clear_all: {e}"))?;
        Ok(removed)
    }

    /// Resumo rolante persistido + até onde ele cobre — `None` quando a sessão nunca transbordou o
    /// `historyLimit` (04-memory.md §"Curto prazo").
    pub fn rolling_summary(&self, session_id: &str) -> Result<Option<(String, usize)>, String> {
        let conn = self.lock()?;
        conn.query_row(
            "SELECT summary, summarized_through FROM chat_rolling_summary WHERE session_id = ?1",
            params![session_id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)? as usize)),
        )
        .optional()
        .map_err(|e| format!("rolling_summary: {e}"))
    }

    /// `INSERT ... ON CONFLICT DO UPDATE`: uma linha por sessão, sempre a versão mais recente.
    pub fn set_rolling_summary(&self, session_id: &str, summary: &str, summarized_through: usize, updated_at_ms: u64) -> Result<(), String> {
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO chat_rolling_summary (session_id, summary, summarized_through, updated_at) \
             VALUES (?1, ?2, ?3, ?4) \
             ON CONFLICT(session_id) DO UPDATE SET summary = excluded.summary, summarized_through = excluded.summarized_through, updated_at = excluded.updated_at",
            params![session_id, summary, summarized_through as i64, updated_at_ms as i64],
        )
        .map_err(|e| format!("set_rolling_summary: {e}"))?;
        Ok(())
    }
}

fn truncate_tx(tx: &rusqlite::Transaction<'_>, session_id: &str, seq: i64) -> Result<usize, String> {
    tx.execute("DELETE FROM chat_rolling_summary WHERE session_id = ?1", params![session_id])
        .map_err(|e| format!("truncate_from: {e}"))?;
    tx.execute("DELETE FROM messages WHERE session_id = ?1 AND seq >= ?2", params![session_id, seq])
        .map_err(|e| format!("truncate_from: {e}"))
}

fn decode_previews(raw: Option<String>) -> Vec<AttachmentPreview> {
    let Some(raw) = raw.filter(|value| !value.trim().is_empty()) else { return Vec::new() };
    match serde_json::from_str::<Vec<AttachmentPreview>>(&raw) {
        Ok(previews) => previews,
        Err(error) => {
            log::warn!("chat.db: attachment_previews inválido ignorado: {error}");
            Vec::new()
        }
    }
}

fn read_current_session_id(conn: &Connection) -> Result<Option<String>, String> {
    conn.query_row("SELECT session_id FROM chat_current_session WHERE id = 1", [], |row| row.get::<_, String>(0))
        .optional()
        .map_err(|e| format!("read_current_session_id: {e}"))
}

fn ensure_session_row(conn: &Connection, id: &str, now_ms: u64) -> Result<(), String> {
    conn.execute(
        "INSERT OR IGNORE INTO chat_sessions (id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
        params![id, DEFAULT_SESSION_TITLE, now_ms as i64],
    )
    .map_err(|e| format!("ensure_session_row: {e}"))?;
    Ok(())
}

fn read_session_row(conn: &Connection, id: &str) -> Result<Option<(String, String, u64)>, String> {
    conn.query_row("SELECT id, title, updated_at FROM chat_sessions WHERE id = ?1", params![id], |row| {
        Ok((row.get(0)?, row.get(1)?, row.get::<_, i64>(2)? as u64))
    })
    .optional()
    .map_err(|e| format!("read_session_row: {e}"))
}

fn read_session(conn: &Connection, id: &str) -> Result<Option<ChatSession>, String> {
    let Some((id, title, updated_at)) = read_session_row(conn, id)? else {
        return Ok(None);
    };
    let message_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM messages WHERE session_id = ?1 AND role IN ('user', 'assistant', 'system')",
            params![id],
            |row| row.get(0),
        )
        .map_err(|e| format!("read_session: {e}"))?;
    Ok(Some(ChatSession { id, title, message_count: message_count as usize, updated_at }))
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// WAL + `synchronous=NORMAL` + `busy_timeout` + `foreign_keys=ON` — os mesmos pragmas que
/// `modules::memory::MemoryStore` já usa para o outro banco rusqlite desta árvore, e que
/// `packages/sdk/src/services/database.ts::applyPragmas` aplica do lado TypeScript.
fn apply_pragmas(conn: &Connection) -> Result<(), String> {
    conn.pragma_update(None, "journal_mode", "WAL").map_err(|e| format!("pragma journal_mode: {e}"))?;
    conn.pragma_update(None, "synchronous", "NORMAL").map_err(|e| format!("pragma synchronous: {e}"))?;
    conn.busy_timeout(std::time::Duration::from_millis(5000)).map_err(|e| format!("busy_timeout: {e}"))?;
    conn.pragma_update(None, "foreign_keys", "ON").map_err(|e| format!("pragma foreign_keys: {e}"))?;
    Ok(())
}

/// `<app_data_dir>/plugins/mika.chat/chat.db` — o mesmo caminho que `bootstrapChat` abre hoje.
pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = crate::state::app_data_dir(app).map_err(|e| format!("não resolveu app_data_dir: {e}"))?;
    Ok(data_dir.join("plugins").join("mika.chat").join("chat.db"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static COUNTER: AtomicU32 = AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-chat-db-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn message(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            id: format!("{role}-{content}"),
            role: role.to_string(),
            content: content.to_string(),
            timestamp_ms: 1,
            attachment_previews: Vec::new(),
        }
    }

    fn attached(role: &str, content: &str, preview: &str) -> ChatMessage {
        let mut message = message(role, content);
        message.attachment_previews = vec![AttachmentPreview {
            mime_type: "image/png".to_string(),
            preview: preview.to_string(),
        }];
        message
    }

    #[test]
    fn current_session_id_is_stable_across_calls() {
        let db = ChatDb::open_in_memory().unwrap();
        let first = db.current_session_id().unwrap();
        let second = db.current_session_id().unwrap();
        assert_eq!(first, second);
    }

    #[test]
    fn current_session_id_adopts_the_most_recent_ts_session() {
        let db = ChatDb::open_in_memory().unwrap();
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("CREATE TABLE sessions (id TEXT PRIMARY KEY, data TEXT NOT NULL)", []).unwrap();
            conn.execute("INSERT INTO sessions (id, data) VALUES ('ts-session', '{\"updatedAt\": 999}')", []).unwrap();
        }
        assert_eq!(db.current_session_id().unwrap(), "ts-session");
    }

    #[test]
    fn append_then_restore_round_trips_in_seq_order() {
        let db = ChatDb::open_in_memory().unwrap();
        let session_id = db.current_session_id().unwrap();
        db.append(&session_id, 0, &message("user", "oi")).unwrap();
        db.append(&session_id, 1, &message("assistant", "oi, tudo bem?")).unwrap();

        let (messages, next_seq) = db.restore(&session_id).unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].content, "oi");
        assert_eq!(messages[1].content, "oi, tudo bem?");
        assert_eq!(next_seq, 2);
    }

    /// Um id repetido NUNCA pode reescrever a linha já gravada: o antigo
    /// `ON CONFLICT(id) DO UPDATE SET content = excluded.content` trocava o texto de uma mensagem de
    /// OUTRA sessão pelo texto da nova e ainda devolvia `Ok` — a mensagem original sumia em silêncio
    /// (ver `send.rs`, cujo id era só o milissegundo). O contrato agora é "duplicado é erro", e a
    /// linha existente fica intacta.
    #[test]
    fn appending_a_duplicate_id_never_overwrites_the_stored_row() {
        let db = ChatDb::open_in_memory().unwrap();
        let first = ChatMessage { id: "x".into(), role: "user".into(), content: "A".into(), timestamp_ms: 1, attachment_previews: Vec::new() };
        let second = ChatMessage { id: "x".into(), role: "user".into(), content: "B".into(), timestamp_ms: 2, attachment_previews: Vec::new() };

        db.append("s1", 0, &first).unwrap();
        let error = db.append("s2", 0, &second).expect_err("id duplicado tem de ser reportado, não engolido");

        assert!(error.contains("duplicado") && error.contains('x'), "{error}");
        assert_eq!(db.restore("s1").unwrap().0[0].content, "A", "a mensagem já gravada em s1 foi reescrita");
        assert!(db.restore("s2").unwrap().0.is_empty(), "s2 não pode ganhar uma linha com o id de outra sessão");
    }

    #[test]
    fn restore_on_empty_session_starts_seq_at_zero() {
        let db = ChatDb::open_in_memory().unwrap();
        let (messages, next_seq) = db.restore("nunca-usada").unwrap();
        assert!(messages.is_empty());
        assert_eq!(next_seq, 0);
    }

    #[test]
    fn clear_all_removes_every_session_and_every_summary() {
        let db = ChatDb::open_in_memory().unwrap();
        db.append("a", 0, &message("user", "de a")).unwrap();
        db.append("b", 0, &message("user", "de b")).unwrap();
        db.set_rolling_summary("b", "resumo de b", 1, 0).unwrap();

        assert_eq!(db.clear_all().unwrap(), 2);
        assert!(db.restore("a").unwrap().0.is_empty());
        assert!(db.restore("b").unwrap().0.is_empty());
        assert_eq!(db.rolling_summary("b").unwrap(), None);
    }

    #[test]
    fn clear_session_removes_only_that_session() {
        let db = ChatDb::open_in_memory().unwrap();
        db.append("a", 0, &message("user", "de a")).unwrap();
        db.append("b", 0, &message("user", "de b")).unwrap();

        let removed = db.clear_session("a").unwrap();
        assert_eq!(removed, 1);
        assert!(db.restore("a").unwrap().0.is_empty());
        assert_eq!(db.restore("b").unwrap().0.len(), 1);
    }

    /// Truncar a partir de uma mensagem leva ela e tudo depois na MESMA sessão, e apaga o resumo
    /// rolante antigo (descrevia o trecho apagado) sem tocar em outras sessões.
    #[test]
    fn truncate_from_removes_the_tail_and_summary_of_only_that_session() {
        let db = ChatDb::open_in_memory().unwrap();
        for (seq, (role, content)) in [("user", "um"), ("assistant", "dois"), ("user", "três"), ("assistant", "quatro")].iter().enumerate() {
            db.append("s1", seq as i64, &message(role, content)).unwrap();
        }
        db.append("s2", 0, &message("user", "de outra conversa")).unwrap();
        db.set_rolling_summary("s1", "resumo antigo", 2, 1).unwrap();
        db.set_rolling_summary("s2", "resumo da outra", 1, 1).unwrap();

        let removed = db.truncate_from_message("s1", "user-três").unwrap();

        assert_eq!(removed, 2);
        let (left, _) = db.restore("s1").unwrap();
        assert_eq!(left.iter().map(|m| m.content.as_str()).collect::<Vec<_>>(), vec!["um", "dois"]);
        assert_eq!(db.rolling_summary("s1").unwrap(), None, "o resumo descrevia mensagens apagadas");
        assert_eq!(db.restore("s2").unwrap().0.len(), 1, "a outra conversa não pode ser tocada");
        assert_eq!(db.rolling_summary("s2").unwrap().as_ref().map(|(s, _)| s.as_str()), Some("resumo da outra"));
    }

    #[test]
    fn truncate_from_primitive_uses_seq_and_ignores_other_sessions() {
        let db = ChatDb::open_in_memory().unwrap();
        for seq in 0..3 {
            db.append("s1", seq, &message("user", &format!("m{seq}"))).unwrap();
        }
        db.append("s2", 2, &message("user", "de s2 no mesmo seq")).unwrap();

        assert_eq!(db.truncate_from("s1", 1).unwrap(), 2);
        assert_eq!(db.restore("s1").unwrap().0.len(), 1);
        assert_eq!(db.restore("s2").unwrap().0.len(), 1);

        let error = db.truncate_from_message("s1", "nao-existe").unwrap_err();
        assert!(error.contains("não encontrada"), "{error}");
    }

    #[test]
    fn reopening_the_same_file_preserves_messages_and_the_current_session() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let session_id;

        {
            let db = ChatDb::open(&path).unwrap();
            session_id = db.current_session_id().unwrap();
            db.append(&session_id, 0, &message("user", "sobrevive ao restart")).unwrap();
        }
        {
            let db = ChatDb::open(&path).unwrap();
            assert_eq!(db.current_session_id().unwrap(), session_id);
            let (messages, _) = db.restore(&session_id).unwrap();
            assert_eq!(messages.len(), 1);
            assert_eq!(messages[0].content, "sobrevive ao restart");
        }
    }

    /// Banco gravado ANTES do versionamento: `user_version = 0` e `messages` sem a coluna `source`.
    #[test]
    fn legacy_unversioned_file_migrates_without_losing_messages() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, seq INTEGER NOT NULL, role TEXT NOT NULL,
                    content TEXT NOT NULL, tool_call_id TEXT, tool_name TEXT, tokens INTEGER, created_at INTEGER NOT NULL);
                 INSERT INTO messages (id, session_id, seq, role, content, created_at) VALUES ('m1', 's1', 0, 'user', 'do passado', 1);",
            )
            .unwrap();
        }

        let db = ChatDb::open(&path).unwrap();
        let (messages, next_seq) = db.restore("s1").unwrap();
        assert_eq!((messages.len(), next_seq), (1, 1));
        assert_eq!(messages[0].content, "do passado");
        db.append("s1", 1, &message("assistant", "usa a coluna nova")).unwrap();
        let version: i64 = db.lock().unwrap().pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(version, 4, "migração 1 (schema) + 2 (contagem do resumo rolante) + 3 (conversas nomeadas) + 4 (prévias de anexos)");
    }

    #[test]
    fn opening_a_file_from_a_newer_schema_is_refused() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        Connection::open(&path).unwrap().pragma_update(None, "user_version", 99).unwrap();

        let err = ChatDb::open(&path).err().expect("deveria recusar");
        assert!(err.contains("chat.db") && err.contains("atualize"), "{err}");
    }

    #[test]
    fn opening_a_corrupted_file_fails_loud_instead_of_returning_empty() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        std::fs::write(&path, b"isto nao e um banco sqlite").unwrap();

        assert!(ChatDb::open(&path).is_err());
    }

    /// `summarized_through` gravado antes de a contagem passar a ser só user/assistant contava as
    /// mensagens CRUAS (inclusive `system`, o turno que falhou): lido como está, o recorte deslocava e
    /// resumia a mensagem errada. A migração v2 converte a linha existente uma única vez.
    #[test]
    fn a_legacy_raw_summarized_through_is_converted_to_a_conversational_count() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let conn = Connection::open(&path).unwrap();
            let migration_1 = [CREATE_MESSAGES, CREATE_MESSAGES_INDEX, ADD_SOURCE_COLUMN, CREATE_CURRENT_SESSION, CREATE_ROLLING_SUMMARY].join(";\n");
            migrate(&conn, &[&migration_1]).unwrap();
            for (seq, role) in ["user", "system", "assistant", "system", "user", "assistant"].iter().enumerate() {
                conn.execute(
                    "INSERT INTO messages (id, session_id, seq, role, content, created_at) VALUES (?1, 's1', ?2, ?3, 'x', 1)",
                    params![format!("m{seq}"), seq as i64, role],
                )
                .unwrap();
            }
            // as 4 primeiras mensagens cruas (user, system, assistant, system) = 2 conversacionais
            conn.execute("INSERT INTO chat_rolling_summary (session_id, summary, summarized_through, updated_at) VALUES ('s1', 'resumo', 4, 1)", []).unwrap();
        }

        let db = ChatDb::open(&path).unwrap();
        assert_eq!(db.rolling_summary("s1").unwrap(), Some(("resumo".to_string(), 2)));

        // reabrir não converte de novo (já é contagem conversacional)
        drop(db);
        let db = ChatDb::open(&path).unwrap();
        assert_eq!(db.rolling_summary("s1").unwrap(), Some(("resumo".to_string(), 2)));
    }

    #[test]
    fn fresh_database_registers_the_current_session_as_conversa_principal() {
        let db = ChatDb::open_in_memory().unwrap();
        let current = db.current_session_id().unwrap();
        let sessions = db.list_sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].id, current);
        assert_eq!(sessions[0].title, DEFAULT_SESSION_TITLE);
        assert_eq!(sessions[0].message_count, 0);
    }

    #[test]
    fn creating_a_session_makes_it_current_and_orders_the_list_by_activity() {
        let db = ChatDb::open_in_memory().unwrap();
        let first = db.current_session_id().unwrap();
        db.append(&first, 0, &message("user", "na principal")).unwrap();
        db.append(&first, 1, &message("assistant", "resposta")).unwrap();

        let created = db.create_session(NEW_SESSION_TITLE).unwrap();
        assert_eq!(db.current_session_id().unwrap(), created.id);
        assert_eq!(created.title, NEW_SESSION_TITLE);
        assert_eq!(created.message_count, 0);

        let sessions = db.list_sessions().unwrap();
        assert_eq!(sessions.len(), 2);
        assert_eq!(sessions[0].id, created.id, "a conversa recém-criada fica no topo");
        assert_eq!(sessions[1].id, first);
        assert_eq!(sessions[1].message_count, 2);

        // Atividade na primeira a traz de volta ao topo.
        db.append(&first, 2, &message("user", "mais uma")).unwrap();
        assert_eq!(db.list_sessions().unwrap()[0].id, first);
    }

    #[test]
    fn renaming_trims_and_rejects_empty_or_oversized_titles() {
        let db = ChatDb::open_in_memory().unwrap();
        let id = db.current_session_id().unwrap();
        let renamed = db.rename_session(&id, "  Guia Elden Ring  ").unwrap();
        assert_eq!(renamed.title, "Guia Elden Ring");
        assert_eq!(db.session(&id).unwrap().unwrap().title, "Guia Elden Ring");

        assert!(db.rename_session(&id, "   ").is_err());
        assert!(db.rename_session(&id, &"a".repeat(MAX_SESSION_TITLE_CHARS + 1)).is_err());
        assert_eq!(db.session(&id).unwrap().unwrap().title, "Guia Elden Ring");
        assert!(db.rename_session("nao-existe", "x").is_err());
    }

    #[test]
    fn switching_current_session_refuses_an_unknown_id_and_restores_the_previous_one() {
        let db = ChatDb::open_in_memory().unwrap();
        let first = db.current_session_id().unwrap();
        let second = db.create_session("Outra").unwrap();
        db.set_current_session_id(&first).unwrap();
        assert_eq!(db.current_session_id().unwrap(), first);
        assert!(db.set_current_session_id("nao-existe").is_err());
        assert_eq!(db.current_session_id().unwrap(), first);
        db.set_current_session_id(&second.id).unwrap();
        assert_eq!(db.current_session_id().unwrap(), second.id);
    }

    #[test]
    fn removing_a_session_deletes_its_messages_and_summary_only() {
        let db = ChatDb::open_in_memory().unwrap();
        let first = db.current_session_id().unwrap();
        db.append(&first, 0, &message("user", "da principal")).unwrap();
        let second = db.create_session("Guia").unwrap();
        db.append(&second.id, 0, &message("user", "da guia")).unwrap();
        db.set_rolling_summary(&second.id, "resumo da guia", 1, 1).unwrap();

        db.remove_session(&second.id).unwrap();

        assert!(db.session(&second.id).unwrap().is_none());
        assert!(db.restore(&second.id).unwrap().0.is_empty());
        assert_eq!(db.rolling_summary(&second.id).unwrap(), None);
        assert_eq!(db.restore(&first).unwrap().0.len(), 1);
        assert!(db.remove_session(&second.id).is_err());
    }

    #[test]
    fn attachment_previews_round_trip_through_disk_and_restart() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let preview = "data:image/jpeg;base64,UHJldmlldw==";
        let session_id;
        {
            let db = ChatDb::open(&path).unwrap();
            session_id = db.current_session_id().unwrap();
            db.append(&session_id, 0, &attached("user", "que cor?", preview)).unwrap();
            db.append(&session_id, 1, &message("assistant", "vermelho")).unwrap();
        }
        {
            let db = ChatDb::open(&path).unwrap();
            let (messages, next_seq) = db.restore(&session_id).unwrap();
            assert_eq!(next_seq, 2);
            assert_eq!(messages.len(), 2);
            assert_eq!(messages[0].attachment_previews.len(), 1);
            assert_eq!(messages[0].attachment_previews[0].preview, preview);
            assert_eq!(messages[0].attachment_previews[0].mime_type, "image/png");
            assert!(messages[1].attachment_previews.is_empty(), "a resposta dela não carrega a imagem do usuário");
        }
    }

    #[test]
    fn clearing_history_deletes_the_stored_attachment_previews_too() {
        let preview = "data:image/jpeg;base64,UHJldmlldw==";
        let db = ChatDb::open_in_memory().unwrap();
        db.append("s1", 0, &attached("user", "com imagem", preview)).unwrap();
        db.append("s2", 0, &attached("user", "de outra sessão", preview)).unwrap();

        db.clear_session("s1").unwrap();
        assert!(db.restore("s1").unwrap().0.is_empty());
        assert_eq!(db.restore("s2").unwrap().0[0].attachment_previews.len(), 1);

        db.clear_all().unwrap();
        assert!(db.restore("s2").unwrap().0.is_empty());
    }

    #[test]
    fn corrupt_stored_previews_degrade_to_an_empty_list_instead_of_breaking_history() {
        let db = ChatDb::open_in_memory().unwrap();
        let session_id = db.current_session_id().unwrap();
        db.append(&session_id, 0, &message("user", "oi")).unwrap();
        db.lock()
            .unwrap()
            .execute("UPDATE messages SET attachment_previews = 'not-json' WHERE session_id = ?1", params![session_id])
            .unwrap();
        let (messages, _) = db.restore(&session_id).unwrap();
        assert_eq!(messages.len(), 1);
        assert!(messages[0].attachment_previews.is_empty());
    }

    /// Banco legado v3 (sem `attachment_previews`): a migração 4 só adiciona a coluna e preserva tudo.
    #[test]
    fn v3_database_migrates_to_v4_without_losing_messages() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let conn = Connection::open(&path).unwrap();
            let migration_1 = [CREATE_MESSAGES, CREATE_MESSAGES_INDEX, ADD_SOURCE_COLUMN, CREATE_CURRENT_SESSION, CREATE_ROLLING_SUMMARY].join(";\n");
            let migration_3 = [CREATE_SESSIONS, SEED_CURRENT_SESSION].join(";\n");
            migrate(&conn, &[&migration_1, MIGRATE_SUMMARIZED_THROUGH_TO_CONVERSATIONAL, &migration_3]).unwrap();
            conn.execute("INSERT INTO chat_current_session (id, session_id) VALUES (1, 'antiga')", []).unwrap();
            conn.execute(
                "INSERT INTO chat_sessions (id, title, created_at, updated_at) VALUES ('antiga', 'Conversa principal', 1, 1)",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO messages (id, session_id, seq, role, content, created_at) VALUES ('m1', 'antiga', 0, 'user', 'sem prévia', 1)",
                [],
            )
            .unwrap();
        }

        let db = ChatDb::open(&path).unwrap();
        let (messages, _) = db.restore("antiga").unwrap();
        assert_eq!(messages.len(), 1);
        assert_eq!(messages[0].content, "sem prévia");
        assert!(messages[0].attachment_previews.is_empty());
        let version: i64 = db.lock().unwrap().pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(version, 4);
    }

    /// Banco legado v2 (sem `chat_sessions`): a sessão atual já gravada é adotada como
    /// "Conversa principal" na migração 3, sem perder mensagens.
    #[test]
    fn v2_database_seeds_the_existing_current_session_as_conversa_principal() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let conn = Connection::open(&path).unwrap();
            let migration_1 = [CREATE_MESSAGES, CREATE_MESSAGES_INDEX, ADD_SOURCE_COLUMN, CREATE_CURRENT_SESSION, CREATE_ROLLING_SUMMARY].join(";\n");
            migrate(&conn, &[&migration_1, MIGRATE_SUMMARIZED_THROUGH_TO_CONVERSATIONAL]).unwrap();
            conn.execute("INSERT INTO chat_current_session (id, session_id) VALUES (1, 'sessao-v2')", []).unwrap();
            conn.execute(
                "INSERT INTO messages (id, session_id, seq, role, content, created_at) VALUES ('m1', 'sessao-v2', 0, 'user', 'oi do v2', 1)",
                [],
            )
            .unwrap();
        }

        let db = ChatDb::open(&path).unwrap();
        let sessions = db.list_sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].id, "sessao-v2");
        assert_eq!(sessions[0].title, DEFAULT_SESSION_TITLE);
        assert_eq!(sessions[0].message_count, 1);
        assert_eq!(db.restore("sessao-v2").unwrap().0[0].content, "oi do v2");
    }
}
