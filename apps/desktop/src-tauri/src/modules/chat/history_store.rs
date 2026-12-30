//! `HistoryStore` — a sessão de chat "atual" do processo Rust: mensagens em memória e, desde esta
//! rodada, também em disco (`chat_db.rs`). Ver o cabeçalho de `history.rs` para o porquê de viver
//! separada da memória episódica.
//!
//! **Por que a persistência é OPCIONAL (`Inner::db: Option<ChatDb>`).** `ChatDb::open` precisa de
//! `AppHandle` para resolver `app_data_dir`, e este crate não habilita a feature `test-support` do
//! `tauri` — nenhum teste de unidade forja um `AppHandle` real (mesma nota em `send.rs`).
//! `HistoryStore::new()` continua puramente em memória (o que os testes de `history.rs` já usavam
//! antes desta rodada); `ensure_persistence(app)` liga o disco na primeira chamada real de
//! `mika:chat-*` (`mod.rs::invoke`). O núcleo testável — anexar um `ChatDb` já pronto e restaurar
//! dele — é `attach`, exposto a teste via `attach_for_test`.
//!
//! **Por que o `seq` vem do banco a cada `push`.** `chat_write` grava na MESMA sessão por outra
//! conexão; um contador em memória ficava velho e o próximo envio batia em `UNIQUE(session_id, seq)`.
//! `push`/`clear` seguem sob um só lock para a memória e o disco andarem juntos.
//!
//! **Por que `clear()` propaga erro em vez de engolir.** Um "não consegui apagar isso do banco"
//! silencioso deixa a mensagem NA BASE enquanto a UI já mostra a conversa vazia — a classe de
//! defeito que este repo já documentou como "resposta que significa não fiz". O `?` sobe o erro
//! até o IPC; o renderer vê a falha em vez de um sucesso fabricado.

use std::collections::HashSet;
use std::sync::{Mutex, MutexGuard};

use rig_core::completion::Message as RigMessage;
use tauri::AppHandle;

use super::chat_db::{ChatDb, ChatSession};
use super::history::ChatMessage;
use super::tool_recall::{Entry, ToolRecall};

struct Inner {
    messages: Vec<ChatMessage>,
    db: Option<ChatDb>,
    session_id: Option<String>,
    // 04-memory.md §"Curto prazo", MUST: resumo rolante do excedente acima de `historyLimit`,
    // gerado por LLM e guardado — nunca recalculado a cada turno. `summarized_through` é o índice
    // (0-based, exclusivo) das mensagens CONVERSACIONAIS (user/assistant, as mesmas que
    // `to_turn_history` entrega ao modelo) já cobertas pelo resumo atual — nunca de `messages` cru,
    // onde `system` (turno que falhou) deslocaria o recorte.
    rolling_summary: Option<String>,
    summarized_through: usize,
    // Ids das mensagens ditas no modo passageiro: vivem só na memória. O resumo rolante VAI para o
    // disco, então nunca as lê, e o índice gravado as desconta (o banco não tem essas linhas).
    ephemeral: HashSet<String>,
    // Geração da conversa: sobe a cada `clear`. O resumo é calculado em segundo plano; quem o pediu
    // devolve a geração que viu e uma escrita de geração velha é descartada (descrevia mensagens
    // que o usuário já apagou).
    epoch: u64,
    /// Só na memória: ver `tool_recall.rs`.
    tool_recall: ToolRecall,
}

/// A sessão implícita — em memória sempre, em disco desde que `ensure_persistence`/`attach` rode
/// ao menos uma vez. Ver o cabeçalho do arquivo.
pub struct HistoryStore {
    inner: Mutex<Inner>,
}

impl HistoryStore {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner { messages: Vec::new(), db: None, session_id: None, rolling_summary: None, summarized_through: 0, ephemeral: HashSet::new(), epoch: 0, tool_recall: ToolRecall::default() }),
        }
    }

    fn lock(&self) -> Result<MutexGuard<'_, Inner>, String> {
        self.inner.lock().map_err(|_| "histórico de chat envenenado".to_string())
    }

    /// Abre (ou reabre, sem custo depois da primeira vez) `chat.db` e restaura a sessão "atual"
    /// para a memória — a correção da regressão registrada no cabeçalho de
    /// `scripts/checks/sidecar-attrition.mts`. Chamado ANTES do gate de superfície em
    /// `mod.rs::invoke`, de propósito: abrir o arquivo não vaza dado nenhum, e assim nenhum handler
    /// individual (`history::handle_chat_history`/`handle_chat_clear`) precisa de `AppHandle` para
    /// continuar testável sem ele.
    pub fn ensure_persistence(&self, app: &AppHandle) -> Result<(), String> {
        {
            let inner = self.lock()?;
            if inner.db.is_some() {
                return Ok(());
            }
        }
        let path = super::chat_db::db_path(app)?;
        let db = ChatDb::open(&path)?;
        // `privacy.conversationRetention` poda o disco ANTES de restaurar — ver `retention.rs`. Falha
        // na poda (banco ocupado por `chat_write`) é logada e tentada de novo no próximo boot: derrubar
        // o `attach` aqui deixaria a sessão inteira sem restaurar nem gravar.
        match crate::state::config_store(app).and_then(|store| super::retention::apply(&store, &db, now_ms())) {
            Ok(0) => {}
            Ok(pruned) => log::info!("chat: {pruned} mensagem(ns) além de privacy.conversationRetention apagada(s)"),
            Err(error) => log::warn!("chat: poda de privacy.conversationRetention falhou ({error})"),
        }
        self.attach(db)
    }

    fn attach(&self, db: ChatDb) -> Result<(), String> {
        // Abertura e restauração acontecem FORA do lock (são I/O de disco); o único dado que uma
        // corrida decide é "qual `ChatDb` fica anexado", resolvido abaixo sob lock.
        let session_id = db.current_session_id()?;
        let (messages, _) = db.restore(&session_id)?;
        let rolling = db.rolling_summary(&session_id)?;

        let mut inner = self.lock()?;
        if inner.db.is_some() {
            // Outra chamada venceu a corrida de `ensure_persistence` primeiro. Mesma sessão
            // (`current_session_id` é idempotente entre conexões), então descartar esta segunda
            // abertura não perde nada — só um pouco de I/O redundante no boot.
            return Ok(());
        }
        inner.messages = messages;
        inner.session_id = Some(session_id);
        if let Some((summary, summarized_through)) = rolling {
            inner.rolling_summary = Some(super::rolling_summary::clean_summary(&summary));
            inner.summarized_through = summarized_through;
        }
        inner.db = Some(db);
        Ok(())
    }

    /// Núcleo de `ensure_persistence` sem precisar de `AppHandle` — o que os testes usam.
    #[cfg(test)]
    pub(crate) fn attach_for_test(&self, db: ChatDb) -> Result<(), String> {
        self.attach(db)
    }

    pub fn push(&self, message: ChatMessage) -> Result<(), String> {
        let mut inner = self.lock()?;
        push_locked(&mut inner, message, crate::modules::privacy::passenger::passenger_mode())
    }

    /// Uma mensagem dita no modo passageiro, sem o interruptor de processo que um teste não pode ligar.
    #[cfg(test)]
    fn push_as_passenger(&self, message: ChatMessage) {
        push_locked(&mut self.lock().unwrap(), message, true).unwrap();
    }

    /// Geração atual: o chamador a captura ANTES do turno e a devolve a [`Self::push_turn_if_epoch`].
    pub fn epoch(&self) -> Result<u64, String> {
        Ok(self.lock()?.epoch)
    }

    /// Grava o par de um turno só se a conversa não foi limpa desde `epoch` — checado sob o mesmo
    /// lock da escrita, para um `clear` não cair entre a checagem e o `push`. Turno que terminou
    /// depois de "limpar histórico" é descartado (`Ok(false)`): ressuscitaria a conversa apagada.
    pub fn push_turn_if_epoch(&self, epoch: u64, messages: Vec<ChatMessage>) -> Result<bool, String> {
        let mut inner = self.lock()?;
        if inner.epoch != epoch {
            return Ok(false);
        }
        let passenger = crate::modules::privacy::passenger::passenger_mode();
        for message in messages {
            push_locked(&mut inner, message, passenger)?;
        }
        Ok(true)
    }

    /// What the tools of one answered turn returned; same rule of `epoch` as [`Self::push_turn_if_epoch`].
    pub(super) fn remember_tools(&self, epoch: u64, results: Vec<Entry>) -> Result<(), String> {
        let mut inner = self.lock()?;
        if inner.epoch == epoch {
            // Same rule of `thoughts`: nothing new is kept while recording is off, and the old ones age.
            let kept = if crate::modules::memory::recording_allowed_cached() { results } else { Vec::new() };
            inner.tool_recall.push(kept);
        }
        Ok(())
    }

    /// The results of the last replies, for the prompt of the next one.
    pub fn tool_recall(&self) -> Result<Option<String>, String> {
        Ok(self.lock()?.tool_recall.text())
    }

    /// Espelha na memória uma mensagem que OUTRO escritor (`chat::append_message`, conexão própria:
    /// fala proativa, turnos do debate) já gravou no disco da sessão atual.
    ///
    /// Só entra com o disco anexado e a mesma sessão: sem disco a restauração futura lerá o arquivo
    /// inteiro (espelhar duplicaria a linha), e outra sessão não é esta conversa. Lock envenenado
    /// não derruba quem já gravou: a linha está no disco e volta no próximo boot.
    pub(crate) fn mirror_external(&self, session_id: &str, message: ChatMessage) {
        let Ok(mut inner) = self.lock() else { return };
        if inner.db.is_some() && inner.session_id.as_deref() == Some(session_id) {
            inner.messages.push(message);
        }
    }

    pub fn all(&self) -> Result<Vec<ChatMessage>, String> {
        Ok(self.lock()?.messages.clone())
    }

    pub fn clear(&self) -> Result<(), String> {
        let mut inner = self.lock()?;
        if inner.db.is_some() {
            let session_id = inner.session_id.clone().unwrap_or_default();
            // Propaga o erro do disco — ver o porquê no cabeçalho do arquivo. Apaga também o resumo.
            inner.db.as_ref().expect("checado acima").clear_session(&session_id)?;
        }
        inner.messages.clear();
        inner.ephemeral.clear();
        inner.rolling_summary = None;
        inner.summarized_through = 0;
        inner.epoch += 1;
        inner.tool_recall.clear();
        Ok(())
    }

    /// Corta a conversa atual a partir de `message_id` (inclusive): some a mensagem escolhida e
    /// tudo depois dela, em memória e no disco. O resumo rolante e o tool recall saem junto — os
    /// dois descrevem o trecho apagado e não podem voltar ao prompt do próximo turno. `epoch` sobe
    /// para descartar turno/resumo em voo. Outra conversa nunca é tocada.
    pub fn truncate_from(&self, message_id: &str) -> Result<usize, String> {
        let mut inner = self.lock()?;
        let Some(index) = inner.messages.iter().position(|message| message.id == message_id) else {
            return Err(format!("mensagem '{message_id}' não encontrada no histórico"));
        };
        if let Some(db) = inner.db.as_ref() {
            let session_id = inner.session_id.clone().unwrap_or_default();
            // Mensagem do modo passageiro não existe no disco: o corte no banco começa na primeira
            // persistida a partir dela (se houver); sem nenhuma, só o resumo sai.
            let target = inner.messages[index..].iter().find(|message| !inner.ephemeral.contains(&message.id)).map(|message| message.id.clone());
            match target {
                Some(target_id) => db.truncate_from_message(&session_id, &target_id)?,
                None => db.truncate_from(&session_id, i64::MAX)?,
            };
        }
        let removed = inner.messages.len() - index;
        inner.messages.truncate(index);
        inner.ephemeral.clear();
        inner.rolling_summary = None;
        inner.summarized_through = 0;
        inner.epoch += 1;
        inner.tool_recall.clear();
        Ok(removed)
    }

    /// Bounded cross-session read for Ctrl+K Recall — see `chat_search.rs`.
    pub fn search_messages(
        &self,
        session_limit: usize,
        message_limit: usize,
        max_chars: usize,
    ) -> Result<Vec<super::chat_search::SearchMessage>, String> {
        let inner = self.lock()?;
        let db = inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?;
        super::chat_search::search_messages(db, session_limit, message_limit, max_chars)
    }

    /// Abre a lista persistida de conversas (garantindo a linha da sessão atual).
    pub fn sessions(&self) -> Result<Vec<ChatSession>, String> {
        let inner = self.lock()?;
        inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?.list_sessions()
    }

    pub fn current_session_id(&self) -> Result<String, String> {
        let inner = self.lock()?;
        if let Some(id) = inner.session_id.clone() {
            return Ok(id);
        }
        inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?.current_session_id()
    }

    /// Cria uma conversa vazia, torna-a atual e troca o estado em memória sob o mesmo lock — o
    /// `epoch` sobe, então um turno/resumo em voo da conversa anterior é descartado.
    pub fn create_session(&self, title: &str) -> Result<ChatSession, String> {
        let mut inner = self.lock()?;
        let session = inner
            .db
            .as_ref()
            .ok_or_else(|| "histórico de chat sem banco anexado".to_string())?
            .create_session(title)?;
        reload_locked(&mut inner, &session.id)?;
        Ok(session)
    }

    pub fn switch_session(&self, id: &str) -> Result<ChatSession, String> {
        let mut inner = self.lock()?;
        let session = {
            let db = inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?;
            let session = db.session(id)?.ok_or_else(|| format!("conversa '{id}' não encontrada"))?;
            if inner.session_id.as_deref() != Some(id) {
                db.set_current_session_id(id)?;
            }
            session
        };
        if inner.session_id.as_deref() != Some(id) {
            reload_locked(&mut inner, id)?;
        }
        Ok(session)
    }

    pub fn rename_session(&self, id: &str, title: &str) -> Result<ChatSession, String> {
        let inner = self.lock()?;
        inner
            .db
            .as_ref()
            .ok_or_else(|| "histórico de chat sem banco anexado".to_string())?
            .rename_session(id, title)
    }

    /// Apaga a conversa (mensagens, resumo e título). Recusa a última: nunca deixa o app sem
    /// conversa atual. Se era a atual, carrega a mais recente restante na memória.
    pub fn delete_session(&self, id: &str) -> Result<(), String> {
        let mut inner = self.lock()?;
        let fallback = {
            let db = inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?;
            let sessions = db.list_sessions()?;
            if sessions.len() <= 1 {
                return Err("não é possível apagar a última conversa".to_string());
            }
            if !sessions.iter().any(|session| session.id == id) {
                return Err(format!("conversa '{id}' não encontrada"));
            }
            let current = inner.session_id.clone().unwrap_or_default();
            if current != id {
                db.remove_session(id)?;
                None
            } else {
                let next = sessions.iter().find(|session| session.id != id).map(|session| session.id.clone());
                if let Some(next_id) = next.as_deref() {
                    db.set_current_session_id(next_id)?;
                }
                db.remove_session(id)?;
                next
            }
        };
        if let Some(next_id) = fallback {
            reload_locked(&mut inner, &next_id)?;
        }
        Ok(())
    }

    /// "Apagar tudo": a sessão corrente (como [`Self::clear`]) E as demais sessões gravadas em
    /// `chat.db`. `clear()` apaga só a corrente — para o "apagar meus dados" isso deixava no disco o
    /// texto das conversas das outras sessões (quem migrou da versão TS tem várias).
    pub fn clear_all(&self) -> Result<(), String> {
        self.clear()?;
        let inner = self.lock()?;
        if let Some(db) = inner.db.as_ref() {
            db.clear_all()?;
        }
        Ok(())
    }

    /// Turnos ANTERIORES no formato que `turn::run_turn_ollama` espera. Só `user`/`assistant` (ver
    /// `ChatMessage::to_rig`); `tool` não tem representação própria porque resultado de tool só
    /// existe DENTRO do turno em curso.
    ///
    /// `limit` = `llm.historyLimit` (04-memory.md §"Curto prazo", MUST: "a janela recente entra
    /// crua no prompt, limitada por `historyLimit`") — cabe ao chamador (`send.rs`, dono do
    /// `ConfigStore` no ponto de chamada) resolver o valor configurado; aqui só corta os MAIS
    /// RECENTES `limit` turnos, nunca os mais antigos por engano (`saturating_sub` para não estourar
    /// quando `limit` excede o total). O resumo rolante do excedente (a outra MUST daquela seção)
    /// continua sem produtor em Rust — cortar sem resumir ainda perde o começo da conversa em
    /// silêncio; ver o cabeçalho de `mod.rs`.
    pub fn to_turn_history(&self, limit: usize) -> Result<Vec<RigMessage>, String> {
        let inner = self.lock()?;
        let all: Vec<RigMessage> = inner.messages.iter().filter_map(ChatMessage::to_rig).collect();
        let skip = all.len().saturating_sub(limit);
        let mut history: Vec<RigMessage> = Vec::new();
        // O resumo rolante entra ANTES da janela recente crua, como mensagem `system` — contexto
        // de memória, não algo que o usuário ou a assistente disseram de fato.
        if let Some(summary) = inner.rolling_summary.as_deref().filter(|s| !s.is_empty()) {
            history.push(RigMessage::system(format!("Automatic summary of the conversation before this window:\n{summary}")));
        }
        history.extend(all.into_iter().skip(skip));
        Ok(history)
    }

    /// Quantas das mensagens mais recentes (até `limit`) cabem em `max_tokens`, estimando 4
    /// caracteres por token. O que sobra fica para o resumo rolante, como o corte por `limit`.
    /// Sempre deixa a última mensagem: um texto enorme ainda precisa da resposta anterior a ele.
    pub fn budgeted_limit(&self, limit: usize, max_tokens: usize) -> Result<usize, String> {
        let inner = self.lock()?;
        let sizes: Vec<usize> = inner.messages.iter().filter(|m| m.to_rig().is_some()).map(|m| estimate_tokens(&m.content)).collect();
        Ok(fit_to_budget(&sizes, limit, max_tokens))
    }

    /// Quanto do histórico ainda não entrou no resumo rolante, no formato que
    /// `rolling_summary::summarize_overflow_with_llm` precisa — `None` quando não há excedente novo
    /// (nada além de `historyLimit` desde o último resumo). `limit` é o MESMO `historyLimit`
    /// resolvido pelo chamador (`send.rs`), para o "excedente" ser exatamente o que
    /// `to_turn_history` já corta fora da janela recente crua — por isso os índices contam só as
    /// mensagens user/assistant, o mesmo vetor filtrado de `to_turn_history`. O terceiro valor é a
    /// geração a devolver em [`Self::set_rolling_summary`].
    ///
    /// Mensagem do modo passageiro sai do lote; um lote só delas é dado por visto sem passar pelo LLM.
    pub fn overflow_for_summary(&self, limit: usize) -> Result<Option<(usize, Vec<ChatMessage>, u64)>, String> {
        let mut inner = self.lock()?;
        let conversation: Vec<&ChatMessage> = inner.messages.iter().filter(|m| m.to_rig().is_some()).collect();
        let overflow_end = conversation.len().saturating_sub(limit);
        if overflow_end <= inner.summarized_through {
            return Ok(None);
        }
        // Um lote por vez, das mais antigas: o prompt só carrega `MAX_MESSAGES`, e o que ele cortasse
        // seria dado por resumido (o índice avança até o fim) sem nunca ter entrado em resumo algum.
        let overflow_end = overflow_end.min(inner.summarized_through + super::rolling_summary::MAX_MESSAGES);
        let batch = &conversation[inner.summarized_through..overflow_end];
        let slice: Vec<ChatMessage> = batch.iter().filter(|m| !inner.ephemeral.contains(&m.id)).map(|m| (*m).clone()).collect();
        if slice.is_empty() {
            inner.summarized_through = overflow_end;
            return Ok(None);
        }
        Ok(Some((overflow_end, slice, inner.epoch)))
    }

    pub fn rolling_summary(&self) -> Result<Option<String>, String> {
        Ok(self.lock()?.rolling_summary.clone())
    }

    /// Substitui o resumo rolante — persiste no disco quando há `ChatDb` anexado (mesma regra de
    /// `push`/`clear`: sem sessão persistida, só o estado em memória do processo muda). `epoch` é a
    /// geração que [`Self::overflow_for_summary`] devolveu: se a conversa foi limpa desde então a
    /// escrita é obsoleta e é descartada (`Ok(false)`).
    pub fn set_rolling_summary(&self, summary: &str, summarized_through: usize, epoch: u64) -> Result<bool, String> {
        let mut inner = self.lock()?;
        if inner.epoch != epoch {
            return Ok(false);
        }
        if let (Some(db), Some(session_id)) = (&inner.db, &inner.session_id) {
            db.set_rolling_summary(session_id, summary, persisted_index(&inner, summarized_through), now_ms())?;
        }
        inner.rolling_summary = Some(summary.to_string());
        inner.summarized_through = summarized_through;
        Ok(true)
    }

    /// Avança o marcador sem trocar o resumo: o LLM devolveu vazio para este lote, então o resumo
    /// anterior (se houver) continua valendo e o lote não volta ao modelo a cada turno.
    pub fn advance_summarized_through(&self, summarized_through: usize, epoch: u64) -> Result<bool, String> {
        let mut inner = self.lock()?;
        if inner.epoch != epoch {
            return Ok(false);
        }
        if let (Some(db), Some(session_id)) = (&inner.db, &inner.session_id) {
            let summary = inner.rolling_summary.clone().unwrap_or_default();
            db.set_rolling_summary(session_id, &summary, persisted_index(&inner, summarized_through), now_ms())?;
        }
        inner.summarized_through = summarized_through;
        Ok(true)
    }
}

/// O índice de `summarized_through` contado só no que está no disco: depois de reiniciar, as mensagens
/// do modo passageiro não existem mais e o índice cheio pularia mensagens que nenhum resumo leu.
fn persisted_index(inner: &Inner, summarized_through: usize) -> usize {
    let seen = inner.messages.iter().filter(|m| m.to_rig().is_some()).take(summarized_through);
    seen.filter(|m| !inner.ephemeral.contains(&m.id)).count()
}

/// Substitui o estado em memória pela conversa `session_id` lida do banco anexado. Sobe o `epoch`
/// para descartar resumo/turno em voo da conversa anterior e limpa o que só vive em RAM.
fn reload_locked(inner: &mut Inner, session_id: &str) -> Result<(), String> {
    let db = inner.db.as_ref().ok_or_else(|| "histórico de chat sem banco anexado".to_string())?;
    let (messages, _) = db.restore(session_id)?;
    let rolling = db.rolling_summary(session_id)?;
    inner.messages = messages;
    inner.session_id = Some(session_id.to_string());
    inner.rolling_summary = rolling.as_ref().map(|(summary, _)| super::rolling_summary::clean_summary(summary));
    inner.summarized_through = rolling.map(|(_, through)| through).unwrap_or(0);
    inner.ephemeral.clear();
    inner.epoch += 1;
    inner.tool_recall.clear();
    Ok(())
}

/// Grava uma mensagem no disco (se houver sessão anexada) e na memória, sob o lock já tomado.
fn push_locked(inner: &mut Inner, message: ChatMessage, passenger: bool) -> Result<(), String> {
    // Modo passageiro: a conversa segue na memória (contexto desta sessão), nunca no disco.
    if passenger {
        inner.ephemeral.insert(message.id.clone());
    } else if inner.db.is_some() {
        let session_id = inner.session_id.clone().unwrap_or_default();
        super::chat_write::append_with_retry(inner.db.as_ref().expect("checado acima"), &session_id, &message)?;
    }
    inner.messages.push(message);
    Ok(())
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Estimativa grosseira de tokens: ~4 caracteres por token, arredondado para cima. Serve para
/// orçar o histórico; o provedor conta de verdade e devolve em `usage`.
pub(crate) fn estimate_tokens(text: &str) -> usize {
    text.chars().count().div_ceil(4)
}

/// Das mais novas para as mais velhas, quantas cabem em `max_tokens` (no máximo `limit`, no
/// mínimo 1 quando há mensagem).
pub(crate) fn fit_to_budget(sizes: &[usize], limit: usize, max_tokens: usize) -> usize {
    let mut used = 0usize;
    let mut kept = 0usize;
    for size in sizes.iter().rev().take(limit) {
        if kept > 0 && used + size > max_tokens {
            break;
        }
        used += size;
        kept += 1;
    }
    kept
}

impl Default for HistoryStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::Arc;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static COUNTER: AtomicU32 = AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-chat-history-test-{}-{unique}", std::process::id()));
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
        ChatMessage { id: format!("{role}-{content}"), role: role.to_string(), content: content.to_string(), timestamp_ms: 1, attachment_previews: Vec::new() }
    }

    /// A geração atual — o que um chamador que não passou por `overflow_for_summary` devolveria.
    fn epoch(store: &HistoryStore) -> u64 {
        store.inner.lock().unwrap().epoch
    }

    // -- comportamento em memória (sem attach), inalterado desde antes desta rodada -----------------

    /// `chat_write` (colaboração, turnos proativos) grava na MESMA sessão por outra conexão; o
    /// `next_seq` em memória daqui ficava velho e o próximo envio do chat batia em
    #[test]
    fn clear_all_also_erases_the_other_sessions_on_disk() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        store.push(message("user", "da sessão atual")).unwrap();
        ChatDb::open(&path).unwrap().append("sessao-antiga", 0, &message("user", "de uma sessão antiga")).unwrap();

        store.clear_all().unwrap();

        let reopened = ChatDb::open(&path).unwrap();
        assert!(reopened.restore("sessao-antiga").unwrap().0.is_empty(), "a sessão antiga continuava no disco");
        assert!(store.all().unwrap().is_empty());
    }

    /// `UNIQUE(session_id, seq)` — o usuário via erro ao mandar a segunda mensagem.
    #[test]
    fn push_survives_another_writer_taking_the_next_seq() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        store.push(message("user", "primeira")).unwrap();

        let other = ChatDb::open(&path).unwrap();
        let session_id = other.current_session_id().unwrap();
        super::super::chat_write::append_message(&other, &session_id, "assistant", "de outro escritor").unwrap();

        store.push(message("user", "segunda")).expect("segundo envio não pode colidir no seq");
        assert_eq!(other.restore(&session_id).unwrap().0.len(), 3);
    }

    /// `chat::append_message` (fala proativa, turnos do debate) grava por uma conexão própria e só no
    /// disco: a memória do processo nunca via a linha — `mika:chat-history` não a devolvia e o modelo
    /// não a tinha no contexto do turno seguinte até o app reiniciar (e aí `summarized_through`, que
    /// indexa a memória, passava a apontar para mensagens deslocadas).
    #[test]
    fn a_message_written_by_another_connection_is_mirrored_into_the_live_history() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        store.push(message("user", "oi")).unwrap();

        let other = ChatDb::open(&path).unwrap();
        let session_id = other.current_session_id().unwrap();
        let written = super::super::chat_write::append_message(&other, &session_id, "assistant", "fala proativa").unwrap();
        store.mirror_external(&session_id, written);

        let contents: Vec<String> = store.all().unwrap().into_iter().map(|m| m.content).collect();
        assert_eq!(contents, ["oi", "fala proativa"]);
        assert_eq!(store.to_turn_history(usize::MAX).unwrap().len(), 2);

        // Outra sessão não é a "atual" deste store: não entra na conversa.
        store.mirror_external("outra-sessao", message("assistant", "de outra sessão"));
        assert_eq!(store.all().unwrap().len(), 2);
    }

    /// Sem disco anexado a memória é a única cópia e a restauração futura lerá o arquivo inteiro:
    /// espelhar aqui duplicaria a linha no próximo boot.
    #[test]
    fn mirroring_without_an_attached_db_is_a_no_op() {
        let store = HistoryStore::new();
        store.mirror_external("qualquer", message("assistant", "x"));
        assert!(store.all().unwrap().is_empty());
    }

    /// Mais de `MAX_MESSAGES` de excedente (resumo desligado por um tempo, provedor fora, `historyLimit`
    /// reduzido) era entregue inteiro e o prompt cortava as MAIS ANTIGAS — mas `summarized_through`
    /// avançava até o fim, então essas nunca mais entravam em resumo nenhum.
    #[test]
    fn overflow_for_summary_never_hands_over_more_than_one_prompt_can_carry() {
        let max = super::super::rolling_summary::MAX_MESSAGES;
        let store = HistoryStore::new();
        for i in 0..(max * 3) {
            store.push(message("user", &format!("msg{i}"))).unwrap();
        }
        let (through, slice, epoch) = store.overflow_for_summary(10).unwrap().expect("deveria ter excedente");
        assert_eq!((through, slice.len()), (max, max));
        assert_eq!(slice[0].content, "msg0", "começa pelas mais antigas ainda sem resumo");

        assert!(store.set_rolling_summary("lote 1", through, epoch).unwrap());
        let (through2, slice2, _) = store.overflow_for_summary(10).unwrap().expect("o resto continua pendente");
        assert_eq!(slice2[0].content, format!("msg{max}"));
        assert_eq!(through2, max * 2);
    }

    /// Resumo vazio do LLM é uma resposta, não uma falha: se o marcador não andar, o mesmo lote de
    /// até `MAX_MESSAGES` volta ao modelo a cada turno, sem teto. O resumo anterior fica intacto.
    #[test]
    fn an_empty_summary_advances_the_marker_so_the_same_batch_is_not_resent() {
        let store = HistoryStore::new();
        store.push(message("user", "msg0")).unwrap();
        store.push(message("assistant", "msg1")).unwrap();
        store.push(message("user", "msg2")).unwrap();
        store.set_rolling_summary("Resumo anterior.", 0, epoch(&store)).unwrap();
        let (through, _, epoch) = store.overflow_for_summary(1).unwrap().expect("deveria ter excedente");

        assert!(store.advance_summarized_through(through, epoch).unwrap());

        assert!(store.overflow_for_summary(1).unwrap().is_none(), "o lote vazio não pode voltar ao LLM");
        assert_eq!(store.rolling_summary().unwrap().as_deref(), Some("Resumo anterior."));
    }

    #[test]
    fn an_empty_summary_with_no_previous_summary_adds_no_summary_message() {
        let store = HistoryStore::new();
        store.push(message("user", "msg0")).unwrap();
        store.push(message("user", "msg1")).unwrap();
        let (through, _, epoch) = store.overflow_for_summary(1).unwrap().expect("deveria ter excedente");

        store.advance_summarized_through(through, epoch).unwrap();

        let history = store.to_turn_history(usize::MAX).unwrap();
        assert_eq!(history.len(), 2, "sem resumo, nenhuma mensagem system vazia entra no prompt");
    }

    #[test]
    fn starts_empty() {
        let store = HistoryStore::new();
        assert!(store.all().unwrap().is_empty());
    }

    #[test]
    fn push_then_all_returns_in_order() {
        let store = HistoryStore::new();
        store.push(message("user", "oi")).unwrap();
        store.push(message("assistant", "tudo bem?")).unwrap();
        let all = store.all().unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].content, "oi");
        assert_eq!(all[1].content, "tudo bem?");
    }

    #[test]
    fn clear_empties_the_store_without_a_db_attached() {
        let store = HistoryStore::new();
        store.push(message("user", "oi")).unwrap();
        store.clear().unwrap();
        assert!(store.all().unwrap().is_empty());
    }

    #[test]
    fn the_budget_keeps_the_newest_messages_that_fit_and_never_less_than_one() {
        assert_eq!(fit_to_budget(&[100, 100, 100, 100], 20, 250), 2, "two newest fit, the third would pass 250");
        assert_eq!(fit_to_budget(&[100, 100, 100], 2, 10_000), 2, "historyLimit still caps the window");
        assert_eq!(fit_to_budget(&[5, 9_000], 20, 100), 1, "a huge last message still goes alone");
        assert_eq!(fit_to_budget(&[], 20, 100), 0);
    }

    #[test]
    fn budgeted_limit_ignores_failed_turns_like_the_turn_history_does() {
        let store = HistoryStore::new();
        store.push(message("user", &"a".repeat(400))).unwrap();
        store.push(message("system", &"erro ".repeat(10_000))).unwrap();
        store.push(message("assistant", &"b".repeat(400))).unwrap();
        assert_eq!(store.budgeted_limit(20, 250).unwrap(), 2);
        assert_eq!(store.budgeted_limit(20, 150).unwrap(), 1);
        assert_eq!(estimate_tokens("abcde"), 2);
    }

    #[test]
    fn to_turn_history_keeps_only_user_and_assistant_in_order() {
        let store = HistoryStore::new();
        store.push(message("user", "primeira pergunta")).unwrap();
        store.push(message("assistant", "primeira resposta")).unwrap();
        store.push(message("system", "erro de um turno anterior")).unwrap();
        store.push(message("user", "segunda pergunta")).unwrap();

        let history = store.to_turn_history(usize::MAX).unwrap();
        assert_eq!(history.len(), 3);
        assert_eq!(history[0], RigMessage::user("primeira pergunta"));
        assert_eq!(history[1], RigMessage::assistant("primeira resposta"));
        assert_eq!(history[2], RigMessage::user("segunda pergunta"));
    }

    /// = 04-memory.md §"Curto prazo", MUST: "a janela recente entra crua no prompt, limitada por
    /// `historyLimit`" — sem este teto a janela crescia sem parar (ver o cabeçalho de
    /// `to_turn_history`). O corte tem de manter os MAIS RECENTES, nunca os mais antigos.
    #[test]
    fn to_turn_history_keeps_only_the_most_recent_turns_within_the_limit() {
        let store = HistoryStore::new();
        store.push(message("user", "pergunta antiga")).unwrap();
        store.push(message("assistant", "resposta antiga")).unwrap();
        store.push(message("user", "pergunta recente")).unwrap();
        store.push(message("assistant", "resposta recente")).unwrap();

        let history = store.to_turn_history(2).unwrap();
        assert_eq!(history, vec![RigMessage::user("pergunta recente"), RigMessage::assistant("resposta recente")]);
    }

    /// `limit` maior que o total nunca deve panicar (`saturating_sub`) nem truncar o que existe.
    #[test]
    fn to_turn_history_limit_above_the_total_returns_everything() {
        let store = HistoryStore::new();
        store.push(message("user", "única pergunta")).unwrap();

        let history = store.to_turn_history(20).unwrap();
        assert_eq!(history.len(), 1);
    }

    // -- persistência (attach direto num ChatDb, sem AppHandle) -------------------------------------

    #[test]
    fn push_after_attach_writes_through_and_restart_preserves_it() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");

        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            store.push(message("user", "sobrevive ao restart")).unwrap();
        }
        // "Restart": um `HistoryStore` NOVO, reaberto sobre o MESMO arquivo.
        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            let all = store.all().unwrap();
            assert_eq!(all.len(), 1);
            assert_eq!(all[0].content, "sobrevive ao restart");
        }
    }

    #[test]
    fn clear_deletes_from_disk_and_restart_confirms_it_stays_gone() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");

        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            store.push(message("user", "apagar")).unwrap();
            store.clear().unwrap();
        }
        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            assert!(store.all().unwrap().is_empty());
        }
    }

    // -- resumo rolante (04-memory.md §"Curto prazo") ------------------------------------------------

    /// MUST: "acima do limite, o excedente é resumido, não truncado" — `to_turn_history` continua
    /// cortando a janela recente crua, mas o resumo entra ANTES dela, não é descartado.
    #[test]
    fn to_turn_history_prepends_the_rolling_summary_when_present() {
        let store = HistoryStore::new();
        store.push(message("user", "pergunta antiga")).unwrap();
        store.push(message("assistant", "resposta antiga")).unwrap();
        store.set_rolling_summary("Falaram sobre RPGs.", 2, epoch(&store)).unwrap();

        let history = store.to_turn_history(usize::MAX).unwrap();
        assert_eq!(history.len(), 3);
        match &history[0] {
            RigMessage::System { content } => assert!(content.contains("Falaram sobre RPGs."), "{content}"),
            other => panic!("esperava mensagem system com o resumo, veio {other:?}"),
        }
    }

    #[test]
    fn to_turn_history_has_no_summary_message_without_one_set() {
        let store = HistoryStore::new();
        store.push(message("user", "oi")).unwrap();
        assert_eq!(store.to_turn_history(usize::MAX).unwrap().len(), 1);
    }

    /// MUST: "o resumo rolante é gerado por LLM e guardado, não recalculado a cada turno" —
    /// `overflow_for_summary` só aponta trabalho novo quando o excedente cresceu além do que já foi
    /// resumido.
    #[test]
    fn overflow_for_summary_is_none_within_the_limit() {
        let store = HistoryStore::new();
        store.push(message("user", "só uma")).unwrap();
        assert!(store.overflow_for_summary(5).unwrap().is_none());
    }

    #[test]
    fn overflow_for_summary_returns_only_the_slice_not_yet_summarized() {
        let store = HistoryStore::new();
        for i in 0..6 {
            store.push(message("user", &format!("msg{i}"))).unwrap();
        }
        // limit = 2: as 4 mais antigas transbordam.
        let (through, slice, epoch) = store.overflow_for_summary(2).unwrap().expect("deveria ter excedente");
        assert_eq!(through, 4);
        assert_eq!(slice.len(), 4);

        assert!(store.set_rolling_summary("resumo das 4 primeiras", through, epoch).unwrap());
        // Sem mensagem nova, nada além do já resumido transbordou.
        assert!(store.overflow_for_summary(2).unwrap().is_none());

        store.push(message("user", "msg6")).unwrap();
        store.push(message("user", "msg7")).unwrap();
        let (through2, slice2, _) = store.overflow_for_summary(2).unwrap().expect("nova mensagem deveria transbordar");
        assert_eq!(through2, 6);
        assert_eq!(slice2.len(), 2);
    }

    #[test]
    fn rolling_summary_survives_restart_when_persisted() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            store.push(message("user", "a")).unwrap();
            store.set_rolling_summary("resumo persistido", 1, epoch(&store)).unwrap();
        }
        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            assert_eq!(store.rolling_summary().unwrap().as_deref(), Some("resumo persistido"));
        }
    }

    /// Print do usuário 2026-12-16: um resumo salvo com `<|THINKING|>` vazado aparecia no painel
    /// e voltava ao prompt; restaurar do disco já devolve o resumo limpo.
    #[test]
    fn a_persisted_summary_with_a_leaked_emotion_tag_is_restored_clean() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let db = ChatDb::open(&path).unwrap();
        let session_id = db.current_session_id().unwrap();
        db.set_rolling_summary(&session_id, "<|THINKING|> O usuário pediu uma piada.", 0, 1).unwrap();

        let store = HistoryStore::new();
        store.attach_for_test(db).unwrap();
        assert_eq!(store.rolling_summary().unwrap().as_deref(), Some("O usuário pediu uma piada."));
    }

    /// Limpar a conversa tem de limpar o resumo dela: o resumo descreve mensagens que o usuário
    /// mandou apagar e voltava ao prompt (também depois de reiniciar) como contexto "fantasma".
    #[test]
    fn clear_drops_the_rolling_summary_from_memory_and_from_disk() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        {
            let store = HistoryStore::new();
            store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
            store.push(message("user", "segredo")).unwrap();
            store.set_rolling_summary("resumo do segredo", 1, epoch(&store)).unwrap();

            store.clear().unwrap();

            assert_eq!(store.rolling_summary().unwrap(), None);
            assert!(store.to_turn_history(usize::MAX).unwrap().is_empty(), "o resumo não pode voltar ao prompt");
        }
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        assert_eq!(store.rolling_summary().unwrap(), None, "o resumo não pode sobreviver ao restart");
    }

    /// Corrida real: o resumo é gerado em segundo plano (`send.rs`) e o `clear` pode acontecer
    /// enquanto o LLM trabalha — a escrita que chega depois descreve uma conversa que não existe mais.
    #[test]
    fn a_summary_computed_before_a_clear_is_discarded_when_it_lands_after() {
        let store = HistoryStore::new();
        for i in 0..6 {
            store.push(message("user", &format!("msg{i}"))).unwrap();
        }
        let (through, _, epoch) = store.overflow_for_summary(2).unwrap().expect("deveria ter excedente");

        store.clear().unwrap();
        let stored = store.set_rolling_summary("resumo obsoleto", through, epoch).unwrap();

        assert!(!stored, "a escrita obsoleta tem de ser reportada como descartada");
        assert_eq!(store.rolling_summary().unwrap(), None);
    }

    /// `system` (turno que falhou) não entra no prompt nem no resumo: os índices de
    /// `overflow_for_summary`/`summarized_through` têm de contar só user/assistant, como
    /// `to_turn_history` — contar a lista crua deslocava o recorte e resumia a mensagem errada.
    /// O resumo rolante é gravado em `chat.db`: resumir o que foi dito no modo passageiro levava para o
    /// disco justamente a conversa que ele promete não guardar, inclusive depois de desligado.
    #[test]
    fn what_was_said_in_passenger_mode_never_reaches_the_summary_on_disk() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        store.push(message("user", "antes")).unwrap();
        store.push_as_passenger(message("user", "segredo"));
        store.push(message("user", "depois")).unwrap();
        store.push(message("user", "agora")).unwrap();

        let (through, batch, epoch) = store.overflow_for_summary(1).unwrap().unwrap();
        assert_eq!(batch.iter().map(|m| m.content.as_str()).collect::<Vec<_>>(), vec!["antes", "depois"]);
        store.set_rolling_summary("resumo", through, epoch).unwrap();

        let db = ChatDb::open(&path).unwrap();
        let session = db.current_session_id().unwrap();
        assert_eq!(db.rolling_summary(&session).unwrap(), Some(("resumo".to_string(), 2)), "o índice salvo conta só o que está no disco");
    }

    #[test]
    fn a_batch_said_only_in_passenger_mode_is_skipped_without_asking_the_model() {
        let store = HistoryStore::new();
        store.push_as_passenger(message("user", "segredo 1"));
        store.push_as_passenger(message("user", "segredo 2"));
        store.push(message("user", "agora")).unwrap();
        assert!(store.overflow_for_summary(1).unwrap().is_none());
        assert!(store.overflow_for_summary(0).unwrap().is_some_and(|(_, batch, _)| batch.len() == 1));
    }

    #[test]
    fn overflow_for_summary_indexes_only_user_and_assistant_messages() {
        let store = HistoryStore::new();
        store.push(message("user", "a")).unwrap();
        store.push(message("system", "erro")).unwrap();
        store.push(message("assistant", "b")).unwrap();
        store.push(message("system", "erro")).unwrap();
        store.push(message("user", "c")).unwrap();
        store.push(message("assistant", "d")).unwrap();

        let (through, slice, epoch) = store.overflow_for_summary(2).unwrap().expect("a e b transbordam");
        assert_eq!(through, 2);
        assert_eq!(slice.iter().map(|m| m.content.as_str()).collect::<Vec<_>>(), vec!["a", "b"]);

        store.set_rolling_summary("resumo de a e b", through, epoch).unwrap();
        assert!(store.overflow_for_summary(2).unwrap().is_none(), "nada novo além do já resumido");
    }

    /// Corrida real: um turno em voo (LLM ainda respondendo) e o usuário aperta "limpar histórico".
    /// O par user+resposta chega DEPOIS do clear; sem checar a geração ele voltava para a memória e
    /// para `chat.db`, ressuscitando a conversa apagada.
    #[test]
    fn a_turn_finished_after_a_clear_is_not_persisted() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let turn_epoch = store.epoch().unwrap();

        store.clear().unwrap();
        let persisted = store
            .push_turn_if_epoch(turn_epoch, vec![message("user", "pergunta antiga"), message("assistant", "resposta antiga")])
            .unwrap();

        assert!(!persisted, "o turno começou antes do clear: tem de ser descartado");
        assert!(store.all().unwrap().is_empty(), "a memória ressuscitou a conversa apagada");
        let reopened = ChatDb::open(&path).unwrap();
        let session_id = reopened.current_session_id().unwrap();
        assert!(reopened.restore(&session_id).unwrap().0.is_empty(), "chat.db ressuscitou a conversa apagada");
    }

    /// O caminho normal: sem clear no meio do turno, o par é gravado inteiro e na ordem.
    #[test]
    fn a_turn_without_a_clear_is_persisted_as_a_pair() {
        let store = HistoryStore::new();
        let turn_epoch = store.epoch().unwrap();

        let persisted = store
            .push_turn_if_epoch(turn_epoch, vec![message("user", "oi"), message("assistant", "olá")])
            .unwrap();

        assert!(persisted);
        assert_eq!(store.all().unwrap().iter().map(|m| m.content.as_str()).collect::<Vec<_>>(), vec!["oi", "olá"]);
    }

    // -- editar/reenviar do histórico ------------------------------------------------------------

    #[test]
    fn truncate_from_drops_the_chosen_message_and_everything_after_it_in_memory() {
        let store = HistoryStore::new();
        for (role, content) in [("user", "um"), ("assistant", "dois"), ("user", "três"), ("assistant", "quatro")] {
            store.push(message(role, content)).unwrap();
        }
        let epoch_before = epoch(&store);

        let removed = store.truncate_from("user-três").unwrap();

        assert_eq!(removed, 2);
        let left: Vec<String> = store.all().unwrap().into_iter().map(|m| m.content).collect();
        assert_eq!(left, vec!["um", "dois"]);
        assert!(epoch(&store) > epoch_before, "turno em voo tem de ser descartado");
        assert!(store.truncate_from("nao-existe").is_err());
    }

    /// Multi-sessão: cortar a conversa atual persiste no disco, apaga o resumo dela e não toca na outra.
    #[test]
    fn truncate_from_persists_and_clears_the_summary_without_touching_other_sessions() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first_id = store.current_session_id().unwrap();
        store.push(message("user", "pergunta antiga")).unwrap();
        store.push(message("assistant", "resposta antiga")).unwrap();
        store.push(message("user", "pergunta recente")).unwrap();
        store.push(message("assistant", "resposta recente")).unwrap();
        store.set_rolling_summary("resumo antigo", 2, epoch(&store)).unwrap();

        let other = store.create_session("Outra").unwrap();
        store.push(message("user", "assunto da outra")).unwrap();
        let other_epoch = epoch(&store);
        store.remember_tools(other_epoch, vec![Entry::for_test("search_wiki")]).unwrap();

        store.switch_session(&first_id).unwrap();
        store.remember_tools(epoch(&store), vec![Entry::for_test("search_wiki")]).unwrap();
        assert!(store.tool_recall().unwrap().is_some());
        let removed = store.truncate_from("user-pergunta recente").unwrap();

        assert_eq!(removed, 2);
        assert_eq!(store.rolling_summary().unwrap(), None, "o resumo antigo não pode voltar ao prompt");
        assert_eq!(store.tool_recall().unwrap(), None, "tool recall do turno apagado some junto");
        let contents: Vec<String> = store.all().unwrap().into_iter().map(|m| m.content).collect();
        assert_eq!(contents, vec!["pergunta antiga", "resposta antiga"]);

        let reopened = ChatDb::open(&path).unwrap();
        let (first_rows, _) = reopened.restore(&first_id).unwrap();
        assert_eq!(first_rows.len(), 2, "o corte tem de persistir no disco");
        assert_eq!(reopened.rolling_summary(&first_id).unwrap(), None);
        let (other_rows, _) = reopened.restore(&other.id).unwrap();
        assert_eq!(other_rows.len(), 1, "a outra conversa não pode ser tocada");
        assert_eq!(other_rows[0].content, "assunto da outra");
    }

    #[test]
    fn concurrent_pushes_never_collide_on_seq() {
        let store = Arc::new(HistoryStore::new());
        store.attach_for_test(ChatDb::open_in_memory().unwrap()).unwrap();

        let handles: Vec<_> = (0..8)
            .map(|i| {
                let store = Arc::clone(&store);
                std::thread::spawn(move || store.push(message("user", &format!("msg-{i}"))).unwrap())
            })
            .collect();
        // Se dois `push` tivessem calculado o mesmo `seq`, o índice único de `chat_db.rs` teria
        // rejeitado a segunda escrita e o `.unwrap()` dentro da thread teria entrado em pânico —
        // `join()` propaga esse pânico para este teste.
        for handle in handles {
            handle.join().unwrap();
        }

        assert_eq!(store.all().unwrap().len(), 8);
    }

    // -- conversas nomeadas -----------------------------------------------------------------------

    #[test]
    fn creating_a_session_isolates_messages_and_switching_back_restores_them() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first = store.current_session_id().unwrap();
        store.push(message("user", "assunto de Elden Ring")).unwrap();

        let created = store.create_session("Guia de código").unwrap();
        assert_eq!(store.current_session_id().unwrap(), created.id);
        assert!(
            store.all().unwrap().is_empty(),
            "a conversa nova não pode herdar mensagens da anterior"
        );
        store.push(message("user", "erro no Rust")).unwrap();

        let switched = store.switch_session(&first).unwrap();
        assert_eq!(switched.id, first);
        assert_eq!(store.all().unwrap().len(), 1);
        assert_eq!(store.all().unwrap()[0].content, "assunto de Elden Ring");

        store.switch_session(&created.id).unwrap();
        assert_eq!(store.all().unwrap()[0].content, "erro no Rust");
    }

    #[test]
    fn switching_sessions_reloads_each_rolling_summary_and_bumps_the_epoch() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first = store.current_session_id().unwrap();
        store.push(message("user", "a")).unwrap();
        store.set_rolling_summary("resumo da principal", 1, epoch(&store)).unwrap();

        let second = store.create_session("Outra").unwrap();
        assert_eq!(store.rolling_summary().unwrap(), None);
        store.push(message("user", "b")).unwrap();
        let second_epoch = epoch(&store);
        store.remember_tools(second_epoch, vec![Entry::for_test("search_wiki")]).unwrap();
        store.set_rolling_summary("resumo da outra", 1, second_epoch).unwrap();

        let before_switch = epoch(&store);
        store.switch_session(&first).unwrap();
        assert!(epoch(&store) > before_switch, "trocar de conversa descarta turnos/resumos em voo");
        assert_eq!(store.rolling_summary().unwrap().as_deref(), Some("resumo da principal"));
        assert_eq!(store.tool_recall().unwrap(), None, "resultados de ferramenta são por conversa");

        store.switch_session(&second.id).unwrap();
        assert_eq!(store.rolling_summary().unwrap().as_deref(), Some("resumo da outra"));
    }

    #[test]
    fn a_turn_started_before_switching_sessions_is_discarded() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first = store.current_session_id().unwrap();
        let turn_epoch = store.epoch().unwrap();
        let second = store.create_session("Outra").unwrap();

        let persisted = store
            .push_turn_if_epoch(turn_epoch, vec![message("user", "pergunta da principal"), message("assistant", "resposta")])
            .unwrap();

        assert!(!persisted);
        assert!(store.all().unwrap().is_empty(), "a resposta da conversa antiga não entra na nova");
        let other = ChatDb::open(&path).unwrap();
        assert!(other.restore(&first).unwrap().0.is_empty());
        assert!(other.restore(&second.id).unwrap().0.is_empty());
    }

    #[test]
    fn renaming_and_deleting_sessions_keeps_persistent_state_consistent() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first = store.current_session_id().unwrap();
        store.push(message("user", "principal")).unwrap();
        let second = store.create_session("Nova conversa").unwrap();
        store.push(message("user", "guia")).unwrap();

        let renamed = store.rename_session(&second.id, "Guia Elden Ring").unwrap();
        assert_eq!(renamed.title, "Guia Elden Ring");
        assert_eq!(store.sessions().unwrap().len(), 2);

        // Apagar a conversa atual carrega a outra na memória e no banco.
        store.delete_session(&second.id).unwrap();
        assert_eq!(store.current_session_id().unwrap(), first);
        assert_eq!(store.all().unwrap()[0].content, "principal");
        assert_eq!(store.sessions().unwrap().len(), 1);

        // A última conversa nunca é apagada.
        assert!(store.delete_session(&first).is_err());
        assert_eq!(store.current_session_id().unwrap(), first);

        // "Restart": a lista persistida sobrevive e a apagada continua apagada.
        let reopened = HistoryStore::new();
        reopened.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let sessions = reopened.sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].id, first);
        assert!(reopened.all().unwrap().iter().any(|m| m.content == "principal"));
    }

    #[test]
    fn deleting_a_non_current_session_does_not_change_the_open_conversation() {
        let dir = TempDir::new();
        let path = dir.0.join("chat.db");
        let store = HistoryStore::new();
        store.attach_for_test(ChatDb::open(&path).unwrap()).unwrap();
        let first = store.current_session_id().unwrap();
        let second = store.create_session("Outra").unwrap();
        let third = store.create_session("Terceira").unwrap();
        let current_epoch = epoch(&store);

        store.delete_session(&first).unwrap();
        assert_eq!(store.current_session_id().unwrap(), third.id);
        assert_eq!(epoch(&store), current_epoch);
        assert_eq!(store.sessions().unwrap().len(), 2);
        assert!(store.sessions().unwrap().iter().all(|s| s.id != first));
        assert!(store.sessions().unwrap().iter().any(|s| s.id == second.id));
    }
}
