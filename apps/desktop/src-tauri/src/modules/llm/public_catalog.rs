//! What a provider leaves out about its own models, read from the public list models.dev.
//!
//! Google declares neither price nor image input nor the thinking levels a Gemini takes. `rig-core` ships
//! a copy of the list (MIT), and a newer one is fetched at most once a day while Google is in use and
//! saved, so a model released after this build is known too. The request carries nothing about the user or the model.
//!
//! What the provider itself declares always wins: this only fills what is `None`.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rig_core::catalog::{Catalog, ModelSpec, ReasoningSupport};
use rig_core::completion::{Effort, Usage};
use rig_core::providers::registry::ProviderId;
use serde_json::{Map, Value};
use tokio::sync::OnceCell;

use super::model_profile::{ModelProfile, ReasoningControl};
use crate::config::atomic::write_atomic;
use crate::config::schemas::provider_endpoints::MODELS_DEV_URL;
use crate::config::store::ConfigStore;
use crate::modules::privacy;

const MAX_BYTES: usize = 32 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(30);
const REFRESH_MS: i64 = 24 * 60 * 60 * 1000;
const RETRY_MS: i64 = 10 * 60 * 1000;

const FILE_NAME: &str = "models-dev.json";
/// Names in the list of the vendors that [`vendor`] knows.
const VENDORS: [&str; 2] = ["google", "openrouter"];

struct Fetched {
    catalog: Catalog,
    at: SystemTime,
}

static FETCHED: RwLock<Option<Fetched>> = RwLock::new(None);
static NEXT_REFRESH_MS: AtomicI64 = AtomicI64::new(0);
static SAVED: OnceCell<()> = OnceCell::const_new();

/// The name `rig-core` lists a provider under. Only the ones whose models the list describes.
fn vendor(provider: &str) -> Option<ProviderId> {
    ProviderId::catalog(match provider {
        "google" => "gcp.gemini",
        "openrouter" => "openrouter",
        _ => return None,
    })
}

fn spec(provider: &str, model: &str) -> Option<Arc<ModelSpec>> {
    let vendor = vendor(provider)?;
    let fetched = FETCHED.read().unwrap_or_else(|e| e.into_inner());
    let find = |catalog: &Catalog| {
        let listed = |model: &str| catalog.get(vendor, model).map(|found| found.shared());
        listed(model).or_else(|| listed(without_revision(model)?))
    };
    fetched.as_ref().map_or_else(|| find(Catalog::builtin()), |fetched| find(&fetched.catalog))
}

/// `gemini-2.0-flash-001` and `gemini-2.5-flash-preview-09-2025` are revisions of a listed model.
fn without_revision(model: &str) -> Option<&str> {
    let numbered = model.rsplit_once('-').filter(|(_, revision)| revision.len() == 3 && revision.bytes().all(|byte| byte.is_ascii_digit()));
    let tagged = || ["-preview", "-exp"].iter().find_map(|tag| model.split_once(tag));
    numbered.or_else(tagged).map(|(base, _)| base).filter(|base| !base.is_empty())
}

/// When the list in use was made, in epoch milliseconds.
pub(crate) fn listed_at() -> u64 {
    let fetched = FETCHED.read().unwrap_or_else(|e| e.into_inner()).as_ref().map(|fetched| fetched.at);
    epoch_ms(fetched.unwrap_or_else(Catalog::generated_at)) as u64
}

/// The list price of `usage` in USD. `None` when any part of it has no listed price. The dearer rate that some
/// models have for a single request above 200k tokens is left out: `usage` is the sum of a whole turn.
pub(crate) fn price(provider: &str, model: &str, usage: &Usage) -> Option<f64> {
    let cost = spec(provider, model)?.pricing?.cost(usage)?;
    cost.is_complete().then_some(cost.total)
}

fn reasoning_control(support: &ReasoningSupport) -> Option<ReasoningControl> {
    let levels = support.levels()?;
    let efforts = [Effort::Max, Effort::XHigh, Effort::High, Effort::Medium, Effort::Low, Effort::Minimal];
    let efforts: Vec<String> = efforts.iter().filter(|effort| levels.contains(effort)).map(|effort| effort.as_str().to_string()).collect();
    let silent_by_default = matches!(support.default_effort(), None | Some(Effort::Minimal));
    let budget = support.budget().map(|range| (u64::from(*range.start()), u64::from(*range.end())));
    Some(ReasoningControl {
        mandatory: support.can_disable() != Some(true),
        level_to_think: silent_by_default.then(|| Effort::High.as_str().to_string()).filter(|high| efforts.contains(high)),
        efforts,
        budget: budget.is_some(),
        budget_range: budget,
    })
}

/// Fills what Google did not declare; OpenRouter and the local servers declare it all themselves.
pub(crate) fn fill(provider: &str, model: &str, profile: ModelProfile) -> ModelProfile {
    if provider != "google" {
        return profile;
    }
    let Some(spec) = spec(provider, model) else {
        // Not listed: how it thinks is unknown, so nothing is asked and the screen offers no budget.
        let unknown = ReasoningControl { mandatory: true, ..ReasoningControl::default() };
        return ModelProfile { reasoning_control: profile.reasoning_control.or(Some(unknown)), ..profile };
    };
    ModelProfile {
        context_window: profile.context_window.or(spec.input_limit().map(u64::from)),
        max_output_tokens: profile.max_output_tokens.or(spec.output_limit().map(u64::from)),
        reasoning: profile.reasoning.or(Some(spec.reasoning.supported())),
        image_input: profile.image_input.or(Some(spec.input.image)),
        reasoning_control: profile.reasoning_control.or_else(|| reasoning_control(&spec.reasoning)),
        ..profile
    }
}

/// Uses the newest list there is and looks for a newer one when the day is over. Reads the saved copy once;
/// the network is never waited for.
pub(crate) async fn keep_current(store: &ConfigStore) {
    let path = store.data_dir().join(FILE_NAME);
    SAVED.get_or_init(|| load_saved(path.clone())).await;
    let now = epoch_ms(SystemTime::now());
    let due = NEXT_REFRESH_MS.load(Ordering::Relaxed);
    if now < due || NEXT_REFRESH_MS.compare_exchange(due, now + RETRY_MS, Ordering::Relaxed, Ordering::Relaxed).is_err() {
        return;
    }
    if let Err(blocked) = privacy::assert_network_allowed(store, MODELS_DEV_URL, "llm:models-dev") {
        return log::info!("models.dev not read: {blocked}");
    }
    tauri::async_runtime::spawn(async move {
        match fetch(path).await {
            Ok(catalog) => adopt(catalog, SystemTime::now()),
            Err(error) => log::info!("models.dev not read, keeping the list in use: {error}"),
        }
    });
}

fn epoch_ms(at: SystemTime) -> i64 {
    at.duration_since(UNIX_EPOCH).map_or(0, |at| at.as_millis() as i64)
}

fn adopt(catalog: Catalog, at: SystemTime) {
    *FETCHED.write().unwrap_or_else(|e| e.into_inner()) = Some(Fetched { catalog, at });
    NEXT_REFRESH_MS.store(epoch_ms(at) + REFRESH_MS, Ordering::Relaxed);
}

async fn load_saved(path: PathBuf) {
    let saved = tauri::async_runtime::spawn_blocking(move || saved(&path)).await;
    if let Ok(Some((catalog, at))) = saved {
        adopt(catalog, at);
    }
}

/// `None` when there is no copy, when it does not read, or when this build came with a newer list.
fn saved(path: &Path) -> Option<(Catalog, SystemTime)> {
    let at = std::fs::metadata(path).ok()?.modified().ok()?;
    let newer = at > Catalog::generated_at() && at <= SystemTime::now();
    newer.then(|| read(&std::fs::read_to_string(path).ok()?).ok()).flatten().map(|catalog| (catalog, at))
}

async fn fetch(path: PathBuf) -> Result<Catalog, String> {
    // Only in the `e2e` binary: the double serves the list too.
    let url = crate::modules::brain::llm_provider::e2e_cloud_base().map_or_else(|| MODELS_DEV_URL.to_string(), |base| format!("{base}/api.json"));
    let mut response = privacy::fixed_endpoint_client().get(url).timeout(TIMEOUT).send().await.map_err(|error| error.without_url().to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.without_url().to_string())? {
        if body.len() + chunk.len() > MAX_BYTES {
            return Err("the list is too large".to_string());
        }
        body.extend_from_slice(&chunk);
    }
    tauri::async_runtime::spawn_blocking(move || keep(&body, &path)).await.map_err(|error| error.to_string())?
}

/// Reads a fetched list and saves the vendors that are looked up, about a tenth of it.
fn keep(body: &[u8], path: &Path) -> Result<Catalog, String> {
    let mut list: Map<String, Value> = serde_json::from_slice(body).map_err(|error| error.to_string())?;
    list.retain(|vendor, _| VENDORS.contains(&vendor.as_str()));
    let text = Value::Object(list).to_string();
    let catalog = read(&text)?;
    if let Err(error) = write_atomic(path, text.as_bytes()) {
        log::warn!("the models.dev list was not saved: {error}");
    }
    Ok(catalog)
}

fn read(text: &str) -> Result<Catalog, String> {
    let (fetched, _skipped) = Catalog::from_models_dev(text).map_err(|error| error.to_string())?;
    Ok(Catalog::builtin().with_models_dev(&fetched))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn usage(input: u64, output: u64) -> Usage {
        Usage::new().input_tokens(input).output_tokens(output)
    }

    #[test]
    fn gemini_has_a_price_and_an_unknown_model_or_server_has_none() {
        let cost = price("google", "gemini-2.5-flash", &usage(1_000_000, 1_000_000)).unwrap();
        assert!((cost - 2.8).abs() < 1e-9, "{cost}");
        assert_eq!(price("google", "gemini-that-does-not-exist", &usage(1, 1)), None);
        assert_eq!(price("openaiCompatible", "gemini-2.5-flash", &usage(1, 1)), None, "whose server it is, nobody knows");
        assert_eq!(price("google", "gemini-2.5-flash", &Usage::new()), None, "no count is not zero");
    }

    #[test]
    fn a_revision_is_priced_as_the_model_it_revises() {
        let listed = price("google", "gemini-2.5-flash", &usage(1_000, 1_000));
        assert_eq!(price("google", "gemini-2.5-flash-001", &usage(1_000, 1_000)), listed);
        assert_eq!(price("google", "gemini-2.5-flash-preview-09-2025", &usage(1_000, 1_000)), listed);
    }

    /// Without the saved copy every start forgot what was fetched, and an offline day had only the list of the build.
    #[test]
    fn a_fetched_list_is_there_after_a_restart_without_the_vendors_nobody_asks_for() {
        let path = std::env::temp_dir().join(format!("mika-models-dev-{}.json", std::process::id()));
        assert!(saved(&path).is_none());
        let model = r#"{"models":{"gemini-9-test":{"name":"T","reasoning":false,"tool_call":true,"modalities":{"input":["text"],"output":["text"]},"limit":{"context":1000,"output":100}}}}"#;
        keep(format!(r#"{{"google":{model},"someone-else":{model}}}"#).as_bytes(), &path).unwrap();
        let (catalog, _) = saved(&path).unwrap();
        assert!(catalog.get(vendor("google").unwrap(), "gemini-9-test").is_some());
        assert!(!std::fs::read_to_string(&path).unwrap().contains("someone-else"));
        std::fs::File::options().write(true).open(&path).unwrap().set_modified(UNIX_EPOCH).unwrap();
        assert!(saved(&path).is_none(), "an old copy never hides the list of a newer build");
        std::fs::remove_file(&path).unwrap();
    }

    /// Cached input costs less; at full price the panel would show more than was spent.
    #[test]
    fn what_came_from_the_cache_is_priced_as_cache() {
        let full = price("google", "gemini-2.5-flash", &usage(1_000_000, 0)).unwrap();
        let cached = price("google", "gemini-2.5-flash", &usage(1_000_000, 0).cached_input_tokens(1_000_000)).unwrap();
        assert!(cached < full, "{cached} < {full}");
    }

    #[test]
    fn it_fills_only_what_google_left_out() {
        let declared = ModelProfile { context_window: Some(1_000), reasoning: Some(true), ..ModelProfile::default() };
        let filled = fill("google", "gemini-3.8-flash", declared.clone());
        assert_eq!(filled.context_window, Some(1_000), "the provider's word wins");
        assert_eq!(filled.image_input, Some(true));
        assert_eq!(filled.reasoning_control.unwrap().efforts, ["high", "medium", "low"]);
        assert_eq!(fill("openrouter", "google/gemini-3.8-flash", declared.clone()), declared);
        assert_eq!(fill("google", "not-listed", declared.clone()).reasoning_control.map(|control| control.budget), Some(false), "no slider without an effect");
    }

    /// A model released after this build is known from the newer list, and the ones of the build stay.
    #[test]
    fn a_newer_list_adds_models_and_changes_prices() {
        let list = r#"{"google":{"models":{"gemini-9-test":{"name":"T","reasoning":false,"tool_call":true,"modalities":{"input":["text"],"output":["text"]},"limit":{"context":1000,"output":100},"cost":{"input":1,"output":2}}}}}"#;
        let catalog = read(list).unwrap();
        let vendor = vendor("google").unwrap();
        assert_eq!(catalog.get(vendor, "gemini-9-test").unwrap().shared().pricing.unwrap().output, 2.0);
        assert!(catalog.get(vendor, "gemini-2.5-flash").is_some());
        assert!(read("<html>").is_err());
    }
}
