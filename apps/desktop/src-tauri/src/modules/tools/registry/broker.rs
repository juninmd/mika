//! Gate de aprovação por RISCO DA CHAMADA (nome + argumentos), compartilhado pelas duas portas de
//! entrada do registro — antes só o IPC `mika:tool-execute` o aplicava, e o loop de chat (o LLM)
//! chamava `execute()` direto: `memory_console clear_episodic`, `person_catalog delete`,
//! `user_profile forget`, `desktop launch` e `export_data` rodavam sem pergunta nenhuma.
//!
//! [`ToolOrigin`] é a distinção: `User` é o clique do usuário na UI (o IPC pergunta por
//! `is_high_risk_call` e já chega aqui aprovado), `Llm` é o modelo escolhendo a ação sozinho
//! (pergunta por `is_llm_gated_call`, a política mais larga), `System` é código do próprio app
//! (mood, atalhos) e nunca tem risco por ação.

use std::sync::Arc;

use serde_json::{json, Value};

use super::permission::Ruling;
use super::{ToolRegistry, ToolOrigin};
use crate::config::store::ConfigStore;
use crate::modules::tools::{access, grants, untrusted_lock};
use crate::modules::tools::approval::{ApprovalRequest, ApprovalScope};
use crate::modules::tools::risk::Risk;

impl ToolRegistry {
    /// Guarda o `ConfigStore` para o gate honrar `brain.permissionMode`/`brain.autoApproveTools`
    /// nas chamadas do LLM. Sem store (boot incompleto) o gate PERGUNTA — nunca libera.
    pub fn bind_config(&self, store: Arc<ConfigStore>) {
        *self.config.write().unwrap_or_else(|e| e.into_inner()) = Some(store);
    }

    pub(crate) fn coerced_args(&self, name: &str, args: &Value) -> Value {
        let tools = self.tools.read().unwrap_or_else(|e| e.into_inner());
        match tools.get(&Self::normalize_name(name)) {
            Some(entry) => super::super::coercion::coerce_args(&entry.definition.input_schema, args.clone()),
            None => args.clone(),
        }
    }

    fn bound_config(&self) -> Option<Arc<ConfigStore>> {
        self.config.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn call_needs_approval(origin: ToolOrigin, store: Option<&ConfigStore>, name: &str, args: &Value) -> bool {
        match origin {
            ToolOrigin::System => false,
            ToolOrigin::User => access::is_high_risk_call(name, args),
            ToolOrigin::Llm => {
                let someone_elses_idea = || untrusted_lock::requires_fresh_approval(store, origin, name, args, false, std::time::Instant::now()).is_some();
                access::is_llm_gated_call(name, args) || (access::leaves_a_standing_order(name, args) && someone_elses_idea())
            }
        }
    }

    /// Porte de `ensureBrokerApproval`. Devolve `Some(negação)` quando a chamada NÃO pode seguir.
    ///
    /// Tool marcada `destructive` fica de fora: [`ToolRegistry::execute_as`] a gateia logo depois, e
    /// dois diálogos para uma decisão só significam que o segundo chega depois de o primeiro já ter
    /// liberado. `brain.permissionMode` decide quando perguntar — exceto para URL suspeita de
    /// exfiltração, que pergunta sempre e nunca grava concessão permanente (um "sempre" aqui
    /// liberaria o canal de saída para toda URL futura).
    pub(crate) async fn ensure_call_approval(
        &self,
        origin: ToolOrigin,
        store: Option<&ConfigStore>,
        name: &str,
        args: &Value,
        call_id: &str,
    ) -> Option<Value> {
        // O handler recebe os args já coagidos (`execute_as`): a política tem de ler os mesmos, senão
        // `args` como string JSON esconde a `action` de risco e a chamada executa sem diálogo.
        let args = &self.coerced_args(name, args);
        if !Self::call_needs_approval(origin, store, name, args) || self.is_destructive_tool(name) {
            return None;
        }

        let keys = grants::grant_keys(name, args);
        // URL suspeita de exfiltração pergunta sempre e nunca é lembrada.
        let trusted = !access::is_exfil_suspect_call(name, args);
        // Só há o que lembrar ("sempre"/"sessão"/"negar sempre") quando a chamada tem chave exata.
        let remembered = keys.exact.clone().filter(|_| trusted);
        let from_llm = origin == ToolOrigin::Llm;
        // "Negar sempre" vale para o MODELO; o clique do usuário na UI já é a decisão dele.
        if trusted && from_llm && grants::is_listed(store, grants::DENY_PATH, &keys) {
            log::info!("tool call blocked by a permanent denial: {name}");
            return Some(json!({ "success": false, "error": "user_denied" }));
        }
        // The rule comes before the mode: a URL that may carry data out has no level to weigh.
        let ruling = if trusted { self.rule(origin, store, name, args, &keys, false, None).await } else { Ruling::dangerous() };
        if !ruling.ask {
            return None;
        }
        let remembered = remembered.filter(|_| ruling.can_remember);
        self.ask_and_remember(store, name, args, call_id, remembered, from_llm, ruling.risk).await
    }

    /// Gate das tools `destructive` (todas as de servidor MCP), chamado por `execute_as`. Mesmas
    /// listas e escopos do gate por risco: sem isto o "Sempre" do diálogo era descartado e a tool
    /// nunca chegava à tela de Permissões.
    pub(super) async fn gate_destructive(&self, origin: ToolOrigin, name: &str, args: &Value, purpose: Option<String>) -> Option<Value> {
        let bound = self.bound_config();
        let store = bound.as_deref();
        let keys = grants::grant_keys(name, args);
        let from_llm = origin == ToolOrigin::Llm;
        if from_llm && grants::is_listed(store, grants::DENY_PATH, &keys) {
            return Some(json!({ "success": false, "error": "user_denied" }));
        }
        let call_id = format!("tool-{name}-{}", uuid::Uuid::new_v4());
        let ruling = self.rule(origin, store, name, args, &keys, true, purpose).await;
        if !ruling.ask {
            return None;
        }
        let remembered = keys.exact.filter(|_| ruling.can_remember);
        self.ask_and_remember(store, name, args, &call_id, remembered, from_llm, ruling.risk).await
    }

    /// The owner clicked a button that a server drew on a desktop card (`mcp/cards.rs`). The label may
    /// not say what it calls: it is judged as a call of the model, not as a click that already decided.
    pub(crate) async fn denies_card_call(&self, name: &str, args: &Value, purpose: Option<String>) -> bool {
        self.gate_destructive(ToolOrigin::Llm, name, args, purpose).await.is_some()
    }

    /// Pergunta ao usuário e grava a decisão ("sempre"/"sessão"/"negar sempre") sob `remembered`.
    #[allow(clippy::too_many_arguments)]
    async fn ask_and_remember(
        &self,
        store: Option<&ConfigStore>,
        name: &str,
        args: &Value,
        call_id: &str,
        remembered: Option<String>,
        from_llm: bool,
        risk: Option<Risk>,
    ) -> Option<Value> {
        let suggest_always = remembered.as_deref().is_some_and(|key| grants::should_suggest_always(store, key));
        let can_deny_always = remembered.is_some() && from_llm && store.is_some();
        crate::modules::tools::action_progress::waiting_for_owner();
        let decision = self
            .request_approval(ApprovalRequest {
                tool_call_id: call_id.to_string(),
                tool_name: name.to_string(),
                args: args.clone(),
                suggest_always,
                can_deny_always,
                critical: risk == Some(Risk::Critical),
                can_be_undone: matches!(risk, Some(Risk::Harmless | Risk::Caution)),
            })
            .await;

        if !decision.approved {
            // Nome da tool, nunca os argumentos: `user_profile`/`person_catalog` carregam PII, e um
            // log de recusa é justamente o lugar onde ela ficaria para sempre.
            log::warn!("tool call denied by the user: {name}");
            if let (Some(key), Some(store), true) = (remembered, store, from_llm && decision.scope == ApprovalScope::Always) {
                grants::remember(store, grants::DENY_PATH, &key);
            }
            return Some(json!({ "success": false, "error": "user_denied" }));
        }

        if let Some(key) = remembered {
            self.remember_grant(store, decision.scope, key);
        }
        None
    }

    pub(super) fn is_granted(&self, store: Option<&ConfigStore>, keys: &grants::GrantKeys) -> bool {
        let in_session = keys.exact.as_ref().is_some_and(|key| self.session_grants.read().unwrap_or_else(|e| e.into_inner()).contains(key));
        in_session || grants::is_listed(store, grants::ALLOW_PATH, keys)
    }

    /// `Once` só conta para a sugestão de "sempre"; `Session` fica na memória do registro; `Always`
    /// persiste em `brain.autoApproveTools`.
    fn remember_grant(&self, store: Option<&ConfigStore>, scope: ApprovalScope, grant_key: String) {
        match scope {
            ApprovalScope::Once => {
                if let Some(store) = store {
                    grants::count_once(store, &grant_key);
                }
            }
            ApprovalScope::Session => {
                self.session_grants.write().unwrap_or_else(|e| e.into_inner()).insert(grant_key);
            }
            ApprovalScope::Always => {
                if let Some(store) = store {
                    grants::remember(store, grants::ALLOW_PATH, &grant_key);
                }
            }
        }
    }

    /// A chamada não pode ser largada no meio pelo abort/teto do turno: tool `destructive` ou ação que
    /// o broker pergunta ao usuário (risco por AÇÃO). Largar um `clear_episodic` pela metade deixa efeito parcial.
    pub fn must_finish_once_started(&self, name: &str, args: &Value) -> bool {
        self.is_destructive_tool(name) || access::is_llm_gated_call(name, &self.coerced_args(name, args))
    }

    /// Gate de [`ToolRegistry::execute_as`]: só o LLM é perguntado aqui (o IPC pergunta em
    /// `native.rs`, antes de emitir o HUD, e o sistema nunca é).
    pub(super) async fn gate_llm_call(&self, origin: ToolOrigin, name: &str, args: &Value) -> Option<Value> {
        if origin != ToolOrigin::Llm {
            return None;
        }
        let call_id = format!("llm-{name}-{}", uuid::Uuid::new_v4());
        let store = self.bound_config();
        self.ensure_call_approval(origin, store.as_deref(), name, args, &call_id).await
    }
}

#[cfg(test)]
#[path = "broker_tests.rs"]
mod tests;
