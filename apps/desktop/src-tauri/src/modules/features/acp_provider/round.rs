//! Uma rodada do laço de turno sobre um pedido ACP. O laço pensa em rodadas ("o modelo pediu tools,
//! rodei, pergunto de novo"); o agente pensa num pedido só, que espera as tools no meio. A rodada
//! termina com as chamadas suspensas guardadas aqui, e a seguinte as responde e continua o mesmo pedido.

use std::collections::HashSet;
use std::sync::Mutex;
use std::time::Duration;

use rmcp::model::ContentBlock;
use serde_json::Value;
use tokio::time::{sleep_until, Instant};

use super::connection::{AgentEvent, Prompt, PromptEnd};
use super::tool_server::ToolCall;

/// Chamadas em paralelo chegam por conexões separadas: espera este silêncio antes de entregá-las juntas.
const PARALLEL_CALLS_WINDOW: Duration = Duration::from_millis(250);
/// Sem sinal de vida do agente. O limite de 180 s por tool não conta aqui: ali é a Mika que trabalha.
const SILENCE_LIMIT: Duration = Duration::from_secs(120);
/// O agente insiste sozinho num erro do provedor; passado isto sem resposta, é melhor avisar logo.
const RETRY_GRACE: Duration = Duration::from_secs(6);
/// Quanto uma rodada guardada espera a continuação antes de o pedido ser cancelado.
const PARKED_LIMIT: Duration = Duration::from_secs(5 * 60);

pub enum Step {
    Text(String),
    Alive,
    Calls(Vec<(String, String, Value)>),
    End(PromptEnd),
}

pub struct Round {
    prompt: Prompt,
    tools: Vec<String>,
    waiting: Vec<ToolCall>,
    refusal: Option<(String, Instant)>,
    quiet_since: Instant,
}

static PARKED: Mutex<Vec<Round>> = Mutex::new(Vec::new());

impl Round {
    pub fn new(prompt: Prompt, tools: Vec<String>) -> Self {
        Self { prompt, tools, waiting: Vec::new(), refusal: None, quiet_since: Instant::now() }
    }

    fn deadline(&self) -> Instant {
        if !self.waiting.is_empty() {
            return self.quiet_since + PARALLEL_CALLS_WINDOW;
        }
        let silence = self.quiet_since + SILENCE_LIMIT;
        self.refusal.as_ref().map_or(silence, |(_, since)| silence.min(*since + RETRY_GRACE))
    }

    pub async fn next(&mut self) -> Result<Step, String> {
        loop {
            let deadline = self.deadline();
            let event = tokio::select! {
                biased;
                event = self.prompt.events.recv() => event.ok_or("o agente encerrou a conversa")?,
                () = sleep_until(deadline) => return self.on_deadline(),
            };
            match event {
                AgentEvent::ProviderError(message) => {
                    self.refusal.get_or_insert((message, Instant::now()));
                    continue;
                }
                AgentEvent::Done(Ok(end)) => return Ok(Step::End(end)),
                AgentEvent::Done(Err(error)) => return Err(self.refusal.take().map_or(error, |(refusal, _)| refusal)),
                _ => {}
            }
            self.quiet_since = Instant::now();
            self.refusal = None;
            match event {
                AgentEvent::Text(text) => return Ok(Step::Text(text)),
                AgentEvent::Tool(call) => self.waiting.push(call),
                _ => return Ok(Step::Alive),
            }
        }
    }

    fn on_deadline(&mut self) -> Result<Step, String> {
        if !self.waiting.is_empty() {
            return Ok(Step::Calls(self.waiting.iter().map(|call| (call.id.clone(), call.name.clone(), call.arguments.clone())).collect()));
        }
        Err(match self.refusal.take() {
            Some((message, _)) => message,
            None => format!("o agente ficou {}s sem responder", SILENCE_LIMIT.as_secs()),
        })
    }

    fn call_ids(&self) -> HashSet<&str> {
        self.waiting.iter().map(|call| call.id.as_str()).collect()
    }

    /// Guarda a rodada até o laço voltar com os resultados.
    pub fn park(self) {
        let Some(id) = self.waiting.first().map(|call| call.id.clone()) else { return };
        parked().push(self);
        tokio::spawn(async move {
            tokio::time::sleep(PARKED_LIMIT).await;
            // Um turno abortado nunca volta: largar a rodada cancela o pedido no agente.
            drop(take(&HashSet::from([id.as_str()])));
        });
    }
}

fn parked() -> std::sync::MutexGuard<'static, Vec<Round>> {
    PARKED.lock().unwrap_or_else(|e| e.into_inner())
}

fn take(ids: &HashSet<&str>) -> Option<Round> {
    let mut rounds = parked();
    let index = rounds.iter().position(|round| !round.call_ids().is_disjoint(ids))?;
    Some(rounds.swap_remove(index))
}

/// The turn went on without these answers (something else was said after them): nobody comes back for the
/// round, so its request is cancelled now and not when [`PARKED_LIMIT`] ends.
pub fn forget(answered: &[String]) {
    drop(take(&answered.iter().map(String::as_str).collect()));
}

/// Continua o pedido suspenso com `results`. `None` quando não há continuação fiel (resultado
/// faltando, catálogo de tools mudou): quem chama recomeça com a conversa por escrito, e o pedido
/// suspenso é cancelado.
pub fn resume(results: Vec<(String, Vec<ContentBlock>)>, tools: &[String]) -> Option<Round> {
    let mut round = take(&results.iter().map(|(id, _)| id.as_str()).collect())?;
    let answered = results.iter().map(|(id, _)| id.as_str()).collect::<HashSet<_>>() == round.call_ids();
    if !answered || round.tools != tools {
        return None;
    }
    let mut results: std::collections::HashMap<_, _> = results.into_iter().collect();
    for call in round.waiting.drain(..) {
        let _ = call.reply.send(results.remove(&call.id).unwrap_or_default());
    }
    round.quiet_since = Instant::now();
    Some(round)
}
