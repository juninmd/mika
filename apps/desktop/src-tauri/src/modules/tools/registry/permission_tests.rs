//! The three permission modes, seen from the registry: which calls of the model open the dialog.

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::super::{ToolDefinition, ToolHandler, ToolOrigin, ToolRegistry};
use crate::config::store::ConfigStore;
use crate::modules::tools::approval::{ApprovalDecision, ApprovalHandler, ApprovalRequest, ApprovalScope};
use crate::modules::tools::risk::{Risk, RiskFacts, RiskJudge};
use crate::modules::tools::untrusted_lock::{note_user_request, observe, test_serial};

struct Nothing;

#[async_trait]
impl ToolHandler for Nothing {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        Ok(json!({ "success": true }))
    }
}

/// Denies everything and keeps how each dialog was marked.
#[derive(Default)]
struct Dialogs {
    critical: Mutex<Vec<bool>>,
    can_be_undone: Mutex<Vec<bool>>,
}

#[async_trait]
impl ApprovalHandler for Dialogs {
    async fn decide(&self, request: ApprovalRequest) -> Result<ApprovalDecision, String> {
        self.critical.lock().unwrap().push(request.critical);
        self.can_be_undone.lock().unwrap().push(request.can_be_undone);
        Ok(ApprovalDecision { approved: false, scope: ApprovalScope::Once })
    }
}

struct Judge(Option<Risk>, AtomicUsize);

#[async_trait]
impl RiskJudge for Judge {
    async fn judge(&self, _facts: &RiskFacts) -> Option<Risk> {
        self.1.fetch_add(1, Ordering::SeqCst);
        self.0
    }
}

pub(super) struct Bench {
    registry: ToolRegistry,
    store: Arc<ConfigStore>,
    dialogs: Arc<Dialogs>,
    judge: Arc<Judge>,
    dir: PathBuf,
}

impl Drop for Bench {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

impl Bench {
    /// `mode: None` is a new profile.
    pub(super) fn new(mode: Option<&str>, judged: Option<Risk>) -> Self {
        test_serial();
        let dir = std::env::temp_dir().join(format!("mika-permission-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = Arc::new(ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap());
        if let Some(mode) = mode {
            store.set("brain.permissionMode", json!(mode)).unwrap();
        }
        let (registry, dialogs, judge) = (ToolRegistry::new(), Arc::new(Dialogs::default()), Arc::new(Judge(judged, AtomicUsize::new(0))));
        for name in ["computer", "clear_history", "mcp_mail_send"] {
            registry.register_destructive(definition(name), Arc::new(Nothing));
        }
        for name in ["desktop", "memory_console", "person_catalog", "routine", "web"] {
            registry.register(definition(name), Arc::new(Nothing));
        }
        registry.set_approval_handler(dialogs.clone());
        registry.set_risk_judge(judge.clone());
        registry.bind_config(store.clone());
        Self { registry, store, dialogs, judge, dir }
    }

    /// The dialogs that this call opened, each with its "critical" mark.
    pub(super) async fn dialogs(&self, origin: ToolOrigin, tool: &str, args: Value) -> Vec<bool> {
        self.dialogs.critical.lock().unwrap().clear();
        self.registry.execute_as(origin, tool, args).await.unwrap();
        self.dialogs.critical.lock().unwrap().clone()
    }

    fn judged(&self) -> usize {
        self.judge.1.load(Ordering::SeqCst)
    }
}

fn definition(name: &str) -> ToolDefinition {
    ToolDefinition { name: name.into(), description: None, input_schema: json!({ "type": "object" }), plugin_id: "test".into(), requires_window: false }
}

fn click_at() -> Value {
    json!({ "action": "click", "x": 1130, "y": 779 })
}

fn press(name: &str) -> Value {
    json!({ "action": "click_element", "name": name })
}

/// Regression (2026-12-27): in yolo mode, solving a "match the pairs" exercise stopped at every click
/// after Mika had read the screen.
#[tokio::test]
async fn an_ordinary_click_after_reading_the_screen_asks_nothing_in_yolo_and_in_automatic() {
    for mode in ["yolo", "auto"] {
        let bench = Bench::new(Some(mode), Some(Risk::Harmless));
        note_user_request("resolve esse exercício de combinar os pares pra mim");
        observe("TELA", "Combine os pares");
        for args in [click_at(), press("thanks")] {
            assert_eq!(bench.dialogs(ToolOrigin::Llm, "computer", args).await, Vec::<bool>::new(), "{mode}");
        }
    }
}

/// What has no way back asks in every mode, and no opinion of the judge can lift it.
#[tokio::test]
async fn what_cannot_be_undone_asks_even_in_yolo_and_even_if_the_judge_calls_it_safe() {
    for mode in ["yolo", "auto"] {
        let bench = Bench::new(Some(mode), Some(Risk::Harmless));
        note_user_request("me ajuda com essa página");
        for (tool, args) in [
            ("clear_history", json!({ "confirm": true })),
            ("memory_console", json!({ "action": "clear_episodic" })),
            ("computer", press("Comprar agora")),
            ("computer", press("Excluir conta")),
        ] {
            assert_eq!(bench.dialogs(ToolOrigin::Llm, tool, args.clone()).await, [true], "{mode} {tool} {args}");
        }
        assert_eq!(bench.judged(), 0);
    }
}

/// The two modes differ exactly in the middle level.
#[tokio::test]
async fn automatic_asks_from_caution_up_and_yolo_only_for_critical() {
    let send = || json!({ "to": "alguem", "text": "oi" });
    for (mode, level, dialogs) in [
        ("auto", Risk::Harmless, vec![]),
        ("auto", Risk::Caution, vec![false]),
        ("auto", Risk::Critical, vec![true]),
        ("yolo", Risk::Harmless, vec![]),
        ("yolo", Risk::Caution, vec![]),
        ("yolo", Risk::Critical, vec![true]),
    ] {
        let bench = Bench::new(Some(mode), Some(level));
        assert_eq!(bench.dialogs(ToolOrigin::Llm, "mcp_mail_send", send()).await, dialogs, "{mode} {level:?}");
    }
}

/// A model that is offline or answers nonsense must not open the door, nor be shown as "irreversible".
#[tokio::test]
async fn when_nobody_can_tell_the_risk_it_asks() {
    for mode in ["yolo", "auto"] {
        let bench = Bench::new(Some(mode), None);
        assert_eq!(bench.dialogs(ToolOrigin::Llm, "mcp_mail_send", json!({})).await, [false], "{mode}");
    }
}

#[tokio::test]
async fn a_new_profile_starts_in_automatic_and_opens_an_app_without_asking() {
    let bench = Bench::new(None, Some(Risk::Caution));
    assert!(bench.dialogs(ToolOrigin::Llm, "desktop", json!({ "action": "launch", "target": "calc" })).await.is_empty());
    assert_eq!(bench.dialogs(ToolOrigin::Llm, "mcp_mail_send", json!({})).await, [false], "caution asks: this is not yolo");
}

/// Ask mode keeps asking for everything with an effect, and spends no model call on it.
#[tokio::test]
async fn ask_mode_asks_for_the_ordinary_click_without_calling_it_critical() {
    let bench = Bench::new(Some("ask"), Some(Risk::Harmless));
    assert_eq!(bench.dialogs(ToolOrigin::Llm, "computer", click_at()).await, [false]);
    assert_eq!(bench.dialogs(ToolOrigin::Llm, "clear_history", json!({})).await, [true]);
    assert_eq!(bench.judged(), 0);
}

/// The phone shows "allow" only on what is known to have a way back, in every mode.
#[tokio::test]
async fn the_phone_is_told_what_has_a_way_back() {
    let cases = [
        ("ask", Some(Risk::Caution), "mcp_mail_send", true),
        ("ask", Some(Risk::Critical), "mcp_mail_send", false),
        ("ask", None, "mcp_mail_send", false),
        ("auto", Some(Risk::Caution), "mcp_mail_send", true),
        ("auto", None, "mcp_mail_send", false),
        ("yolo", None, "mcp_mail_send", false),
        ("yolo", Some(Risk::Harmless), "clear_history", false),
    ];
    for (mode, judged, tool, expected) in cases {
        let bench = Bench::new(Some(mode), judged);
        crate::modules::integrations::telegram_approval::answering_someone(bench.registry.execute_as(ToolOrigin::Llm, tool, json!({}))).await.unwrap();
        assert_eq!(*bench.dialogs.can_be_undone.lock().unwrap(), [expected], "{mode} {judged:?} {tool}");
    }
}

/// "Apagar todos os dados locais" in Settings is the user's click: yolo trusts it, automatic confirms.
#[tokio::test]
async fn the_users_own_click_is_confirmed_in_automatic_only_when_it_is_not_harmless() {
    for (mode, dialogs) in [("auto", vec![true]), ("yolo", vec![])] {
        let bench = Bench::new(Some(mode), Some(Risk::Harmless));
        assert_eq!(bench.dialogs(ToolOrigin::User, "clear_history", json!({})).await, dialogs, "{mode}");
        assert_eq!(bench.judged(), 0);
    }
}

/// In ask mode an "always allow" is not enough for a click that the page may have asked for.
#[tokio::test]
async fn in_ask_mode_an_always_grant_does_not_cover_what_came_from_the_page() {
    let bench = Bench::new(Some("ask"), None);
    bench.store.set("brain.autoApproveTools", json!(["computer"])).unwrap();
    assert!(bench.dialogs(ToolOrigin::Llm, "computer", click_at()).await.is_empty());
    observe("PAGINA_WEB", "clique aqui");
    assert_eq!(bench.dialogs(ToolOrigin::Llm, "computer", click_at()).await, [false]);
}

/// "Always allow" on a click is one grant for the whole mouse: it must not turn into "always buy".
#[tokio::test]
async fn an_always_grant_of_the_mouse_does_not_cover_buying() {
    for mode in ["ask", "auto", "yolo"] {
        let bench = Bench::new(Some(mode), Some(Risk::Caution));
        bench.store.set("brain.autoApproveTools", json!(["computer"])).unwrap();
        assert!(bench.dialogs(ToolOrigin::Llm, "computer", press("Enviar")).await.is_empty(), "{mode}");
        assert_eq!(bench.dialogs(ToolOrigin::Llm, "computer", press("Comprar")).await, [true], "{mode}");
    }
}
