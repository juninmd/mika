//! Grava o debate na sessão "atual" de `chat.db`, por `modules::chat::append_message` (o chokepoint
//! de escrita, por trás do limite de `modules::chat`). O tópico entra como `user`; cada fala entra
//! uma vez, como `assistant`, com o mesmo `[agente]: fala` que apareceu na tela.
//!
//! **Falha em gravar NÃO derruba o debate.** Ao contrário de `daily_recap` (que precisa do
//! histórico como INSUMO do recap — sem ele, não há o que resumir), aqui a gravação é um efeito
//! colateral do turno que o LLM já gerou. Um erro de disco vira `log::warn!` (nunca o texto do
//! turno — ver a disciplina de log no cabeçalho de `collaboration_session.rs`) e o debate segue.

use std::path::PathBuf;

/// `chat_db_path: None` (boot não resolveu `chat.db`) é o mesmo caso já nomeado em `content.rs` —
/// aqui só o turno não é persistido, o debate continua rodando e aparecendo no chat via
/// `assistant_message::publish_debate_turn`.
pub(super) fn persist_debate_line(chat_db_path: &Option<PathBuf>, role: &str, content: &str) {
    let Some(path) = chat_db_path else {
        log::warn!("collaboration: chat.db não resolvido no boot — turno não persistido no histórico");
        return;
    };
    if let Err(error) = crate::modules::chat::append_message(path, role, content) {
        log::warn!("collaboration: falha ao gravar turno ({role}) no histórico: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static COUNTER: AtomicU32 = AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-collab-history-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn without_a_resolved_chat_db_path_it_warns_and_does_not_panic() {
        persist_debate_line(&None, "assistant", "[Mika]: fala de abertura");
    }

    /// Lido de volta pelo MESMO chokepoint que `content::daily_recap` usa para montar o recap.
    #[test]
    fn a_line_is_read_back_with_its_role_and_speaker() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");

        persist_debate_line(&Some(path.clone()), "user", "topico do debate");
        persist_debate_line(&Some(path.clone()), "assistant", "[Mika]: fala de abertura");

        let history = crate::modules::chat::recent_messages(&path, 50).unwrap();
        let saved: Vec<(&str, &str)> = history.iter().map(|m| (m.role.as_str(), m.content.as_str())).collect();
        assert_eq!(saved, [("user", "topico do debate"), ("assistant", "[Mika]: fala de abertura")]);
    }

    #[test]
    fn a_failed_role_write_is_logged_but_does_not_panic_the_caller() {
        // Path que existe como DIRETÓRIO, não arquivo: `ChatDb::open` falha ao abrir a conexão —
        // prova que um erro de disco vira log, não pânico, sem inventar um segundo modo de falha.
        let dir = TempDir::new();
        persist_debate_line(&Some(dir.0.clone()), "assistant", "fala");
    }
}
