//! Permission requests of a turn asked for on Telegram, answered there: the owner is away from the computer,
//! and the dialog on its screen would run out alone. Off until the owner turns it on, because it lets the
//! allowed people say yes. Three limits hold on top of the dialog's own: only the person whose message is being
//! answered, in a private chat; only "this once"; and only what is known to have a way back and fits whole in
//! the message. The rest is still confirmed on the computer.

use std::future::Future;
use std::sync::Mutex;

use serde_json::{json, Value};
use tokio::sync::oneshot;

use super::settings::{random_secret, BridgeSettings};
use super::telegram::{call, Incoming};
use crate::events::EventKey;
use crate::modules::settings::tf;
use crate::modules::tools::approval::{ApprovalDecision, ApprovalRequest, ApprovalScope};

/// Telegram takes 4,096 in a message; the summary needs its share.
const ARGUMENT_CHARS: usize = 2_500;
const ALLOW: &str = "allow";
const DENY: &str = "deny";

/// A tap on one of the buttons.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Press {
    pub id: String,
    pub from: String,
    pub chat_id: String,
    pub data: String,
}

/// Who is being answered now.
#[derive(Debug, Clone)]
struct Asker {
    token: String,
    chat_id: String,
}

/// A request that waits for a tap. `secret` is in the buttons: a tap on an old message finds nothing.
#[derive(Debug, Clone)]
struct Waiting {
    secret: String,
    chat_id: String,
    tool_call_id: String,
    answer: Option<bool>,
}

tokio::task_local! {
    /// In the turn and in the tasks its tools run in, never in another turn that asks at the same time.
    static ASKER: Asker;
}

static WAITING: Mutex<Vec<Waiting>> = Mutex::new(Vec::new());

fn lock<T>(of: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    of.lock().unwrap_or_else(|e| e.into_inner())
}

/// Where the requests of the turn that answers `message` go.
fn asker_of(settings: &BridgeSettings, message: &Incoming) -> Option<Asker> {
    (settings.approvals && message.private).then(|| Asker { token: settings.token.clone(), chat_id: message.chat_id.clone() })
}

pub(super) async fn answering<F: Future>(settings: &BridgeSettings, message: &Incoming, turn: F) -> F::Output {
    match asker_of(settings, message) {
        Some(asker) => ASKER.scope(asker, turn).await,
        None => turn.await,
    }
}

pub(crate) fn is_answering() -> bool {
    ASKER.try_with(|_| ()).is_ok()
}

#[cfg(test)]
pub(crate) async fn answering_someone<F: Future>(turn: F) -> F::Output {
    ASKER.scope(Asker { token: "t".into(), chat_id: "42".into() }, turn).await
}

/// For the task a tool runs in.
pub(crate) fn carried<F: Future>(work: F) -> impl Future<Output = F::Output> {
    let asker = ASKER.try_with(Clone::clone).ok();
    async move {
        match asker {
            Some(asker) => ASKER.scope(asker, work).await,
            None => work.await,
        }
    }
}

pub(super) fn press_in(update: &Value) -> Option<Press> {
    let press = update.get("callback_query")?;
    Some(Press {
        id: press["id"].as_str()?.into(),
        from: press["from"]["id"].as_i64()?.to_string(),
        chat_id: press["message"]["chat"]["id"].as_i64()?.to_string(),
        data: press["data"].as_str()?.into(),
    })
}

/// The tool call a tap answers and the answer, or `None` when that person may not answer it.
fn verdict(settings: &BridgeSettings, waiting: &mut [Waiting], press: &Press) -> Option<(String, bool)> {
    // In a private chat the chat and the person have the same id.
    let is_allowed = settings.approvals && press.from == press.chat_id && settings.allowed.contains(&press.from);
    let (answer, secret) = press.data.split_once(':')?;
    let approved = match answer {
        ALLOW => true,
        DENY => false,
        _ => return None,
    };
    let asked = waiting.iter_mut().find(|asked| asked.secret == secret && asked.chat_id == press.chat_id && asked.answer.is_none())?;
    is_allowed.then(|| {
        asked.answer = Some(approved);
        (asked.tool_call_id.clone(), approved)
    })
}

pub(super) async fn pressed(settings: &BridgeSettings, press: &Press) {
    let decided = verdict(settings, &mut lock(&WAITING), press);
    match (&decided, crate::modules::tools::window_approval::installed()) {
        (Some((tool_call_id, approved)), Some(dialog)) => {
            log::info!("permission answered on Telegram: approved={approved} id={tool_call_id}");
            dialog.resolve(tool_call_id, ApprovalDecision { approved: *approved, scope: ApprovalScope::Once });
        }
        _ => log::info!("ponte Telegram: toque num pedido que já acabou ou que não é desta pessoa"),
    }
    // Without this the button keeps spinning on the phone.
    if let Err(error) = call(&settings.token, "answerCallbackQuery", json!({ "callback_query_id": press.id })).await {
        log::warn!("ponte Telegram: {error}");
    }
}

/// The request on the phone; dropping it, however it ended, takes the buttons away.
pub(crate) struct OnThePhone {
    _open: oneshot::Sender<()>,
}

/// Shows `request` to the person being answered on Telegram. `None` when no turn came from there.
pub(crate) fn show(request: &ApprovalRequest, locale: String) -> Option<OnThePhone> {
    let asker = ASKER.try_with(Clone::clone).ok()?;
    let (open, over) = oneshot::channel();
    let secret = random_secret().chars().take(24).collect::<String>();
    if can_be_answered(request) {
        let asked = Waiting { secret: secret.clone(), chat_id: asker.chat_id.clone(), tool_call_id: request.tool_call_id.clone(), answer: None };
        lock(&WAITING).push(asked);
    }
    let message = PhoneMessage { asker, locale, secret, request: request.clone() };
    tauri::async_runtime::spawn(async move { message.live(over).await });
    Some(OnThePhone { _open: open })
}

struct PhoneMessage {
    asker: Asker,
    locale: String,
    secret: String,
    request: ApprovalRequest,
}

impl PhoneMessage {
    async fn live(&self, mut over: oneshot::Receiver<()>) {
        // Before sending: the summary may be ready first.
        let mut events = crate::events::bus().subscribe();
        let mut summary = None;
        let sent = call(&self.asker.token, "sendMessage", self.body(summary.as_deref(), None)).await;
        let message_id = sent.inspect_err(|error| log::warn!("pedido de permissão não chegou ao Telegram: {error}")).ok().and_then(|doc| doc["result"]["message_id"].as_i64());
        loop {
            tokio::select! {
                _ = &mut over => break,
                event = events.recv() => {
                    let Some(event) = event else { break };
                    if event.key == EventKey::ActionSummary && event.payload["requestId"] == self.request.tool_call_id.as_str() {
                        summary = event.payload["summary"].as_str().map(str::to_string);
                        self.edit(message_id, summary.as_deref(), None).await;
                    }
                }
            }
        }
        let answer = self.settle();
        self.edit(message_id, summary.as_deref(), Some(self.ending(answer))).await;
    }

    fn settle(&self) -> Option<bool> {
        let mut waiting = lock(&WAITING);
        let at = waiting.iter().position(|asked| asked.secret == self.secret)?;
        waiting.swap_remove(at).answer
    }

    fn ending(&self, answer: Option<bool>) -> String {
        self.text(match answer {
            Some(true) => "telegram.approval.allowed",
            Some(false) => "telegram.approval.denied",
            None => "telegram.approval.over",
        })
    }

    fn text(&self, key: &str) -> String {
        tf(key, &self.locale, &[("tool", self.request.tool_name.as_str())])
    }

    fn body(&self, summary: Option<&str>, ending: Option<&str>) -> Value {
        let last = ending.map(str::to_string).unwrap_or_else(|| self.text(if can_be_answered(&self.request) { "telegram.approval.expires" } else { "telegram.approval.onlyOnThePc" }));
        let lines = [Some(self.text("telegram.approval.title")), summary.map(str::to_string), Some(exact_action(&self.request.args).0), Some(last)];
        let mut body = json!({ "chat_id": self.asker.chat_id, "text": lines.into_iter().flatten().filter(|line| !line.is_empty()).collect::<Vec<_>>().join("\n\n") });
        if ending.is_none() && can_be_answered(&self.request) {
            let button = |key, answer| json!({ "text": self.text(key), "callback_data": format!("{answer}:{}", self.secret) });
            body["reply_markup"] = json!({ "inline_keyboard": [[button("telegram.approval.allow", ALLOW), button("telegram.approval.deny", DENY)]] });
        }
        body
    }

    async fn edit(&self, message_id: Option<i64>, summary: Option<&str>, ending: Option<String>) {
        let Some(message_id) = message_id else { return };
        let mut body = self.body(summary, ending.as_deref());
        body["message_id"] = json!(message_id);
        if let Err(error) = call(&self.asker.token, "editMessageText", body).await {
            log::warn!("ponte Telegram: {error}");
        }
    }
}

fn can_be_answered(request: &ApprovalRequest) -> bool {
    request.can_be_undone && !request.critical && exact_action(&request.args).1
}

/// What will really run, next to the summary: the summary is a model's reading of it. Secrets stay here.
/// `false`: it did not fit, and nobody says yes to what they cannot read.
fn exact_action(args: &Value) -> (String, bool) {
    let text = crate::modules::memory::redact::redact_secrets(&args.to_string());
    match text.char_indices().nth(ARGUMENT_CHARS) {
        Some((end, _)) => (format!("{}…", &text[..end]), false),
        None => (text, true),
    }
}

#[cfg(test)]
#[path = "telegram_approval_tests.rs"]
mod tests;
