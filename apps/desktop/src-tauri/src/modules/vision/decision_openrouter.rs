//! Decision provider `openrouter`: a small cloud vision model answers the same four questions as
//! the Ollama provider (JSON in the reply text), mapped back to the `/v1/systemone` shape.
//! The frame leaves the machine, so `build_remote_vision_model` applies the offline-mode gate and the
//! API key is the one from the LLM tab.

use rig_core::completion::{CompletionRequest, Message};
use rig_core::message::{AssistantContent, ImageMediaType, MimeType, UserContent};
use serde_json::Value;

use crate::config::store::ConfigStore;
use crate::modules::brain::llm_provider;
use crate::modules::llm::model_profile;

/// Provider-health "URL": there is no server address, only the provider.
pub(super) const HEALTH_KEY: &str = "openrouter";
/// Four short scores and a label: a larger budget only invites a reasoning model to ramble.
const MAX_OUTPUT_TOKENS: u64 = 256;

fn chosen_model(store: &ConfigStore) -> Option<String> {
    super::stored(store, "vision.decisionOpenrouterModel")
}

fn user_message(images: &[String]) -> Message {
    let mut content = vec![UserContent::text(super::ollama::prompt())];
    for image in images {
        let (mime, data) = image
            .strip_prefix("data:")
            .and_then(|rest| rest.split_once(";base64,"))
            .map_or(("image/jpeg", image.as_str()), |(mime, data)| (mime, data));
        content.push(UserContent::image_base64(data.to_string(), ImageMediaType::from_mime_type(mime).or(Some(ImageMediaType::JPEG)), None));
    }
    Message::User { content }
}

/// The reply text with any markdown fence or preamble around the JSON object cut away.
pub(super) fn json_object(text: &str) -> &str {
    match (text.find('{'), text.rfind('}')) {
        (Some(start), Some(end)) if start < end => &text[start..=end],
        _ => text,
    }
}

pub(super) async fn ask(store: &ConfigStore, images: &[String]) -> Result<Value, String> {
    let model_name = chosen_model(store).ok_or("nenhum modelo de decisão escolhido")?;
    let mut config = llm_provider::resolve_remote_config(store, "openrouter");
    config.model = model_name.clone();
    let model = llm_provider::build_remote_vision_model(store, "openrouter", &config)?;
    let profile = model_profile::resolve(store, "openrouter", &model_name).await;
    super::super::llm_client::ensure_reads_images(&model_name, &profile).map_err(|err| err.to_string())?;
    let request = CompletionRequest::new(user_message(images))
        .max_tokens(MAX_OUTPUT_TOKENS)
        .additional_params(super::super::llm_client::remote_vision_params("openrouter", &model_name, None, &profile));
    let response = model.call(request).await.map_err(|err| err.to_string())?;
    let text: String = response
        .choice
        .into_iter()
        .filter_map(|item| match item {
            AssistantContent::Text(text) => Some(text.text),
            _ => None,
        })
        .collect();
    super::ollama::answers_from_text(json_object(&text)).ok_or_else(|| super::MISSING_ANSWERS.to_string())
}
