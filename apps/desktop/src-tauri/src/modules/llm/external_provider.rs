//! Ponto de extensão para um provedor de LLM que mora numa feature (`features/acp_provider`). O
//! núcleo não importa feature: ela se registra aqui no boot e turno, visão, catálogo, perfil e saúde
//! consultam só este registro. Sem registro, o id não existe e a conversa cai no padrão (`ollama`).

use std::sync::{Arc, RwLock};

use async_trait::async_trait;
use serde_json::Value;

use super::model_profile::ModelProfile;
use crate::config::store::ConfigStore;
use crate::modules::brain::llm_provider::ChatModel;

#[async_trait]
pub trait ExternalProvider: Send + Sync {
    /// Valor de `llm.provider`.
    fn id(&self) -> &'static str;
    /// Nome nas mensagens ao usuário.
    fn label(&self) -> &'static str;
    /// Chave de config com o modelo escolhido.
    fn model_path(&self) -> &'static str;
    /// Pronto para conversar, sem sondar a rede nem subir processo.
    fn is_ready(&self, store: &ConfigStore) -> bool;
    /// O que distingue dois catálogos do mesmo provedor (entra na chave de cache do perfil).
    fn endpoint(&self, store: &ConfigStore) -> String;
    /// `image_input`: o que o perfil disse do modelo; `None` = o provedor não informou.
    fn build_model(&self, store: &ConfigStore, model: &str, image_input: Option<bool>) -> Result<ChatModel, String>;
    /// Itens no formato de `mika:llm-models`.
    async fn list_models(&self, store: &ConfigStore) -> Result<Vec<Value>, String>;
    async fn profile(&self, store: &ConfigStore, model: &str) -> Result<ModelProfile, String>;
}

static PROVIDERS: RwLock<Vec<Arc<dyn ExternalProvider>>> = RwLock::new(Vec::new());

/// Idempotente: registrar o mesmo id troca o anterior.
pub fn register(provider: Arc<dyn ExternalProvider>) {
    let mut providers = PROVIDERS.write().unwrap_or_else(|e| e.into_inner());
    providers.retain(|known| known.id() != provider.id());
    providers.push(provider);
}

pub fn get(id: &str) -> Option<Arc<dyn ExternalProvider>> {
    PROVIDERS.read().unwrap_or_else(|e| e.into_inner()).iter().find(|provider| provider.id() == id).cloned()
}

pub fn model_of(store: &ConfigStore, provider: &dyn ExternalProvider) -> String {
    store.get(provider.model_path()).and_then(|v| v.as_str().map(|s| s.trim().to_string())).unwrap_or_default()
}
