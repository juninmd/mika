//! O laço de debate de `collaboration` — porte de `CollaborationService`
//! (`apps/desktop/src/main/services/brain/services/collaboration.service.ts`).
//!
//! **Um slot só, processo inteiro** — mesmo desenho do TS (`this.activeSession: CollaborationSession
//! | null`, um campo só na instância singleton). Aqui é `SESSION: OnceLock<Mutex<Option<Session>>>`,
//! mesmo padrão de `chat::turns::registry()`. Uma sessão NOVA substitui a anterior sem cancelar seu
//! laço explicitamente — a antiga se desliga sozinha ao notar, no próximo checkpoint
//! (`is_current`), que seu `id` não é mais o da sessão ativa. É o mesmo comportamento do TS: `start`
//! só sobrescreve `this.activeSession`, nunca chama `stop` na sessão anterior.
//!
//! **Toda função de estado recebe `&Registry` explícito** (mesmo padrão de
//! `chat::turns::register_turn(&turns, ...)`), em vez de ler `registry()` (o `OnceLock` de
//! processo) por conta própria. `start`/`stop` — as únicas chamadas de produção — passam
//! `registry()`; os testes passam um `Registry` LOCAL. Sem isso, testar a guarda de sessão
//! (`is_current`/`clear_if_current`) exigiria tocar o `OnceLock` global, e ele é compartilhado com
//! `collaboration.rs` — dois arquivos de teste rodando em paralelo sobre o MESMO slot mutável e
//! exclusivo seria flake garantido, não só o risco de asserção negativa que `tools::registry()`/
//! `events::bus()` já aceitam (aqueles são registries ADITIVOS; este é um slot que se SOBRESCREVE).
//!
//! **`id: u64` crescente, não `randomUUID()`** — o TS usa UUID só como identidade opaca (nunca
//! compara valor, só igualdade); um contador atômico cumpre o mesmo contrato com menos código.
//!
//! **Por que cancelamento aqui é MAIS forte que o TS, não uma cópia.** `waitPacing`/`endPacing` no
//! TS só resolvem a promise entre turnos — uma chamada de `generateRaw` EM VOO não é abortada por
//! `stopCollaboration`. Aqui, `stop()` também chama `TurnAbortHandle::abort()`, que `run_turn`
//! já observa em `select!` (`turn.rs`, cabeçalho "Abort: por que corre em select!") — parar o
//! debate corta a chamada de rede em curso, não só a próxima. Motivo, não capricho: a mesma lacuna
//! já foi encontrada como bug real nesta migração ("abort tem que propagar", achado em revisão
//! anterior) — reproduzir o buraco do TS aqui seria copiar um defeito conhecido, não paridade.
//!
//! **O que aparece é o que fica gravado.** Cada fala gerada é publicada na hora
//! (`EventKey::AssistantMessage`, `super::assistant_message::publish_debate_turn`) e gravada no
//! `chat.db` com o MESMO texto `[agente]: fala` (`super::collaboration_history`), sempre como
//! `assistant`; só o tópico entra como `user`. O porte literal do TS gravava a fala anterior de novo
//! como se fosse do usuário (o histórico dizia que ele tinha dito metade do debate, e o próximo
//! turno de chat lia isso) e gerava uma última fala, no teto, que nunca chegava à tela.
//! `chat_db_path` chega já resolvido pelo chamador (mesmo desenho de `content.rs`); `None` só pula a
//! persistência (log, ver `collaboration_history.rs`), o resto segue igual.
//!
//! **Log: nomes de agente, tópico, contagem de turnos — nunca o texto gerado.** Mesma disciplina do
//! TS (`this.logger.info(\`Starting debate between ${a} and ${b} on topic: ${topic}\`)`,
//! `this.logger.debug(\`Turn: ${cur} -> ${other}\`)`): quem lê o log sabe QUE turnos aconteceram,
//! nunca O QUE foi dito. As duas gravações novas (EventBus, `chat.db`) seguem a mesma regra — só o
//! ERRO de gravação é logado (`collaboration_history.rs`), nunca o conteúdo.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::Duration;

use tokio::sync::Notify;

use crate::config::store::ConfigStore;
use crate::modules::brain::turn::{self, NullObserver, TurnAbortHandle, TurnAbortSignal};

use super::collaboration_history::persist_debate_line;
use super::prompts;

/// Falas do debate, abertura inclusive. Nenhuma fala é gerada além das que aparecem.
const MAX_DEBATE_TURNS: u32 = 8;
/// Mesmo intervalo de `waitPacing(3000)`.
const PACING_MS: u64 = 3000;

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

struct Session {
    id: u64,
    abort: TurnAbortHandle,
    stop_notify: Arc<Notify>,
}

type Registry = Mutex<Option<Session>>;
static SESSION: OnceLock<Registry> = OnceLock::new();

fn registry() -> &'static Registry {
    SESSION.get_or_init(|| Mutex::new(None))
}

fn lock(registry: &Registry) -> MutexGuard<'_, Option<Session>> {
    registry.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn is_current(registry: &Registry, id: u64) -> bool {
    lock(registry).as_ref().map(|session| session.id == id).unwrap_or(false)
}

/// Encerra a sessão SÓ se `id` ainda for a ativa — uma sessão superada que termina (cap de turnos
/// ou falha de geração) não pode apagar a sessão NOVA que já assumiu o slot.
fn clear_if_current(registry: &Registry, id: u64) {
    let mut guard = lock(registry);
    if guard.as_ref().map(|session| session.id) == Some(id) {
        *guard = None;
    }
}

/// Porte de `stopCollaboration`: aborta a geração em voo (ver o cabeçalho do arquivo), libera
/// qualquer `waitPacing` pendente e limpa o slot — sempre seguro chamar sem sessão ativa (mesmo
/// `if (this.activeSession)` do TS, aqui `Option::take`).
fn stop_on(registry: &Registry) {
    if let Some(session) = lock(registry).take() {
        session.abort.abort();
        session.stop_notify.notify_waiters();
        log::info!("collaboration: sessão de debate encerrada");
    }
}

pub(super) fn stop() {
    stop_on(registry());
}

/// Registra a sessão nova no slot — parte SÍNCRONA e pura de `start` (sem `tokio::spawn`, sem
/// `ConfigStore`: só quem chama a geração precisa dele), para poder ser testada sem rede. Devolve
/// o `id` atribuído.
fn begin(registry: &Registry) -> (u64, TurnAbortSignal, Arc<Notify>) {
    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let (abort_handle, abort_signal) = TurnAbortHandle::new();
    let stop_notify = Arc::new(Notify::new());
    *lock(registry) = Some(Session { id, abort: abort_handle, stop_notify: Arc::clone(&stop_notify) });
    (id, abort_signal, stop_notify)
}

/// Porte de `startDebate` + o `void this.nextTurn(...)` fire-and-forget do TS: registra a sessão
/// (síncrono, ver [`begin`]), devolve na hora — o chamador em `collaboration.rs` já monta a
/// mensagem de sucesso — e roda o laço em background via `tokio::spawn`, sobre o registry GLOBAL
/// (`registry()`, `'static`, exigido por `tokio::spawn`).
pub(super) fn start(store: Arc<ConfigStore>, chat_db_path: Option<PathBuf>, agent_a: String, agent_b: String, topic: String) {
    let (id, abort_signal, stop_notify) = begin(registry());

    log::info!("collaboration: iniciando debate entre {agent_a} e {agent_b} sobre: {topic}");
    tokio::spawn(run_debate(registry(), store, chat_db_path, id, agent_a, agent_b, topic, abort_signal, stop_notify));
}

/// Espera `ms`, mas acorda na hora se `stop()` notificar (equivalente ao `resolve()` de
/// `endPacing` no TS) — sem isso, um `stop` durante a pausa entre turnos ainda esperaria os 3s
/// inteiros antes do laço notar que a sessão morreu.
async fn wait_pacing(ms: u64, stop_notify: &Notify) {
    tokio::select! {
        _ = tokio::time::sleep(Duration::from_millis(ms)) => {}
        _ = stop_notify.notified() => {}
    }
}

/// Uma sessão viva: a guarda (`is_current`) e a pausa cancelável de que o laço depende.
struct LiveDebate<'a> {
    registry: &'a Registry,
    id: u64,
    stop_notify: &'a Notify,
    pacing_ms: u64,
}

/// Alterna as falas até o teto, um `stop`/sessão nova ou uma falha de geração. `say` recebe
/// (quem fala, fala); `generate` recebe (quem responde, a quem, a fala anterior).
async fn alternate<G, F>(debate: LiveDebate<'_>, agents: (&str, &str), opening: String, mut say: impl FnMut(&str, &str), mut generate: G)
where
    G: FnMut(String, String, String) -> F,
    F: std::future::Future<Output = Result<String, String>>,
{
    let (mut speaker, mut listener) = agents;
    let mut line = opening;
    for turns_taken in 1..=MAX_DEBATE_TURNS {
        if !is_current(debate.registry, debate.id) {
            return;
        }
        say(speaker, &line);
        if turns_taken == MAX_DEBATE_TURNS {
            break;
        }
        wait_pacing(debate.pacing_ms, debate.stop_notify).await;
        if !is_current(debate.registry, debate.id) {
            return;
        }
        log::debug!("collaboration: turno {speaker} -> {listener}");
        line = match generate(listener.to_string(), speaker.to_string(), line).await {
            Ok(text) => text,
            Err(error) => {
                log::warn!("collaboration: debate interrompido por falha na geração: {error}");
                break;
            }
        };
        std::mem::swap(&mut speaker, &mut listener);
    }
    clear_if_current(debate.registry, debate.id);
}

/// Abertura + [`alternate`]. `registry: &'static Registry` explícito (não `registry()` lido por
/// conta própria aqui dentro) — só `start` decide qual registry esta task usa, mesmo padrão de
/// dependência explícita do resto do arquivo.
#[allow(clippy::too_many_arguments)]
async fn run_debate(
    registry: &'static Registry,
    store: Arc<ConfigStore>,
    chat_db_path: Option<PathBuf>,
    id: u64,
    agent_a: String,
    agent_b: String,
    topic: String,
    signal: TurnAbortSignal,
    stop_notify: Arc<Notify>,
) {
    let opening_directive = prompts::render(prompts::COLLABORATION_OPENING, &[("agentA", &agent_a), ("agentB", &agent_b), ("topic", &topic)]);
    let opening = match turn::run_turn_llm_raw(&store, Some(&opening_directive), &topic, signal.clone(), &NullObserver).await {
        Ok(result) => result.text,
        Err(error) => {
            log::warn!("collaboration: debate nao comecou: {error}");
            clear_if_current(registry, id);
            return;
        }
    };
    if !is_current(registry, id) {
        return;
    }

    persist_debate_line(&chat_db_path, "user", &topic);
    let say = |speaker: &str, line: &str| {
        let shown = format!("[{speaker}]: {line}");
        super::assistant_message::publish_debate_turn(crate::events::bus(), &shown);
        persist_debate_line(&chat_db_path, "assistant", &shown);
    };
    let generate = |speaker: String, listener: String, last: String| {
        let directive = prompts::render(prompts::COLLABORATION_TURN, &[("speaker", &speaker), ("listener", &listener), ("topic", &topic)]);
        let (store, signal) = (&store, signal.clone());
        async move {
            let result = turn::run_turn_llm_raw(store, Some(&directive), &last, signal, &NullObserver).await;
            result.map(|turn| turn.text).map_err(|error| error.to_string())
        }
    };
    let debate = LiveDebate { registry, id, stop_notify: &stop_notify, pacing_ms: PACING_MS };
    alternate(debate, (&agent_a, &agent_b), opening, say, generate).await;
    log::info!("collaboration: debate encerrado, tópico: {topic}");
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Todo teste deste módulo usa um `Registry` LOCAL — nunca `registry()` (o `OnceLock` global,
    /// compartilhado com `collaboration.rs` e exclusivo por natureza: só uma sessão "atual" por
    /// vez). Ver o cabeçalho do arquivo para o motivo.
    fn local_registry() -> Registry {
        Mutex::new(None)
    }

    #[test]
    fn begin_makes_its_own_session_current_immediately() {
        let registry = local_registry();
        let (id, ..) = begin(&registry);
        assert!(is_current(&registry, id));
    }

    #[test]
    fn a_second_begin_supersedes_the_first_without_clearing_it_explicitly() {
        let registry = local_registry();
        let (first_id, ..) = begin(&registry);
        let (second_id, ..) = begin(&registry);

        assert_ne!(first_id, second_id);
        assert!(is_current(&registry, second_id));
        assert!(!is_current(&registry, first_id), "a sessão nova deveria suceder a antiga no MESMO slot");
    }

    #[test]
    fn clear_if_current_only_clears_the_matching_id() {
        let registry = local_registry();
        let (id, ..) = begin(&registry);

        clear_if_current(&registry, id + 1_000); // id que nunca existiu neste registry local
        assert!(is_current(&registry, id), "id diferente não deveria limpar a sessão atual");

        clear_if_current(&registry, id);
        assert!(!is_current(&registry, id), "id igual deveria limpar a sessão atual");
    }

    #[test]
    fn stop_on_clears_an_active_session_and_is_a_no_op_when_none_is_active() {
        let registry = local_registry();
        let (id, ..) = begin(&registry);

        stop_on(&registry);
        assert!(!is_current(&registry, id));
        // Chamar de novo sem sessão ativa não deveria panicar.
        stop_on(&registry);
    }

    fn live<'a>(registry: &'a Registry, id: u64, stop_notify: &'a Notify) -> LiveDebate<'a> {
        LiveDebate { registry, id, stop_notify, pacing_ms: 0 }
    }

    /// The TypeScript port generated a ninth line that was saved but never shown: the debate ended
    /// mid-argument and paid for a line nobody read.
    #[tokio::test]
    async fn every_generated_line_is_said_once_with_the_speakers_alternating() {
        let registry = local_registry();
        let (id, _signal, stop_notify) = begin(&registry);
        let (mut said, mut generated) = (Vec::new(), 1);
        let generate = |speaker: String, _listener: String, last: String| {
            generated += 1;
            std::future::ready(Ok(format!("{speaker} responde a ({})", last.len())))
        };

        alternate(live(&registry, id, &stop_notify), ("Mika", "Haru"), "abertura".into(), |who, line| said.push((who.to_string(), line.to_string())), generate).await;

        assert_eq!(said.len(), MAX_DEBATE_TURNS as usize);
        assert_eq!(generated, MAX_DEBATE_TURNS, "no line is generated beyond the ones shown");
        assert_eq!(said[0], ("Mika".to_string(), "abertura".to_string()));
        assert!(said[1].0 == "Haru" && said[1].1.starts_with("Haru responde"), "{:?}", said[1]);
        assert_eq!(said[7].0, "Haru");
        assert!(!is_current(&registry, id), "the slot is free when the debate ends");
    }

    #[tokio::test]
    async fn a_stop_in_the_middle_says_nothing_more() {
        let registry = local_registry();
        let (id, _signal, stop_notify) = begin(&registry);
        let mut said = 0;
        let generate = |_: String, _: String, _: String| {
            stop_on(&registry);
            std::future::ready(Ok("tarde demais".to_string()))
        };
        alternate(live(&registry, id, &stop_notify), ("Mika", "Haru"), "abertura".into(), |_, _| said += 1, generate).await;
        assert_eq!(said, 1);
    }

    #[test]
    fn stop_on_aborts_the_turn_signal_of_the_session_it_clears() {
        let registry = local_registry();
        let (id, signal, _stop_notify) = begin(&registry);
        assert!(!signal.is_aborted());

        stop_on(&registry);
        assert!(!is_current(&registry, id));
        assert!(signal.is_aborted(), "stop deveria abortar a geração em voo, não só limpar o slot");
    }
}
