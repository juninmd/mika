//! Acumula o uso de tokens de cada turno do chat em `token_usage.db` — porte de
//! `nextTokenUsageStats` (`chat-token-usage.ts`). Sem isto o painel de uso lia uma tabela que
//! ninguém escrevia e mostrava zero para sempre.

use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{LazyLock, Mutex, OnceLock};

use rusqlite::{params, Connection};
use serde_json::Value;
use tauri::AppHandle;

/// Preço por token (USD) de entrada e saída de cada modelo do OpenRouter, alimentado pelo catálogo
/// vivo (`llm::fetch_openrouter_models`). O Google não publica preço por API: o dele vem da lista pública
/// (`llm::public_catalog`). O de um endpoint OpenAI-compatível fica desconhecido, nunca chutado.
static OPENROUTER_PRICES: LazyLock<Mutex<HashMap<String, (f64, f64)>>> = LazyLock::new(Mutex::default);
static LAST_PRICE_REFRESH_MS: AtomicI64 = AtomicI64::new(0);
/// Para quem gasta token sem `AppHandle` no ponto de chamada (embedding, ver [`record_embedding`]).
static APP: OnceLock<AppHandle> = OnceLock::new();
const PRICE_REFRESH_INTERVAL_MS: i64 = 10 * 60 * 1000;

/// Pura: `(custo a somar, turnos desconhecidos)`. `None`, NaN e inf são desconhecidos — somar
/// zero viraria um piso disfarçado de total.
fn cost_for_turn(cost_usd: Option<f64>) -> (f64, i64) {
    match cost_usd.filter(|c| c.is_finite()) {
        Some(cost) => (cost, 0),
        None => (0.0, 1),
    }
}

/// What one call used. `cached` is `None` when the provider said nothing about its cache: that is not 0%.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Tokens {
    input: u64,
    output: u64,
    total: u64,
    cached: Option<u64>,
}

impl Tokens {
    /// A counter that was not sent counts as zero. Gemini leaves the cache counter out when nothing came from
    /// the cache; for the other providers a missing one means they do not tell.
    fn of(provider: &str, usage: &rig_core::completion::Usage) -> Self {
        let cached = usage.cached_input_tokens.or((provider == "google").then_some(0));
        Self { input: usage.input_tokens.unwrap_or(0), output: usage.output_tokens.unwrap_or(0), total: usage.total_tokens.unwrap_or(0), cached }
    }

    fn total(&self) -> u64 {
        if self.total == 0 { self.input + self.output } else { self.total }
    }

    /// `(from the cache, input it is a part of)`, both zero when unknown.
    fn cache(&self) -> (i64, i64) {
        self.cached.map_or((0, 0), |cached| (cached as i64, self.input as i64))
    }
}

/// `cost_usd: None` é preço desconhecido: conta o turno em `unknown_cost_turns` em vez de somar
/// zero — somar zero viraria um piso disfarçado de total.
fn record_with(conn: &Connection, tokens: Tokens, cost_usd: Option<f64>, now_ms: i64) -> Result<(), String> {
    let (cached, cache_input) = tokens.cache();
    let (cost, unknown) = cost_for_turn(cost_usd);
    conn.execute(
        "INSERT INTO token_usage (id, total_tokens, total_prompt_tokens, total_completion_tokens, \
            total_cost_usd, unknown_cost_turns, total_interactions, first_used_at, last_used_at, \
            total_cached_tokens, cache_known_prompt_tokens) \
         VALUES (1, ?1, ?2, ?3, ?4, ?5, 1, ?6, ?6, ?7, ?8) \
         ON CONFLICT(id) DO UPDATE SET \
            total_tokens = total_tokens + ?1, total_prompt_tokens = total_prompt_tokens + ?2, \
            total_completion_tokens = total_completion_tokens + ?3, total_cost_usd = total_cost_usd + ?4, \
            unknown_cost_turns = unknown_cost_turns + ?5, total_interactions = total_interactions + 1, \
            first_used_at = CASE WHEN first_used_at = 0 THEN ?6 ELSE first_used_at END, last_used_at = ?6, \
            total_cached_tokens = total_cached_tokens + ?7, cache_known_prompt_tokens = cache_known_prompt_tokens + ?8",
        params![tokens.total() as i64, tokens.input as i64, tokens.output as i64, cost, unknown, now_ms, cached, cache_input],
    )
    .map_err(|e| format!("falha ao gravar token_usage: {e}"))?;
    Ok(())
}

/// Mesmo turno, quebrado por `surface`+`provider`+`model` (`token_usage_by_provider`, aditiva —
/// ver o cabeçalho de `create_token_usage_table` em `telemetry.rs`). Total e quebra nunca divergem
/// porque as duas gravações partem do mesmo `usage`/`cost_usd`/`now_ms` desta chamada.
fn record_by_provider_with(
    conn: &Connection,
    surface: &str,
    provider: &str,
    model: &str,
    tokens: Tokens,
    cost_usd: Option<f64>,
    duration_ms: Option<u64>,
    now_ms: i64,
) -> Result<(), String> {
    let (cached, cache_input) = tokens.cache();
    let (cost, unknown) = cost_for_turn(cost_usd);
    // Turno sem duração medida não entra na média de latência (`timed_interactions`), em vez de puxá-la para zero.
    let (duration, timed) = (duration_ms.unwrap_or(0) as i64, i64::from(duration_ms.is_some()));
    conn.execute(
        "INSERT INTO token_usage_by_provider (surface, provider, model, total_tokens, total_prompt_tokens, \
            total_completion_tokens, total_cost_usd, unknown_cost_turns, total_interactions, first_used_at, last_used_at, \
            total_duration_ms, timed_interactions, total_cached_tokens, cache_known_prompt_tokens) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?9, ?10, ?11, ?12, ?13) \
         ON CONFLICT(surface, provider, model) DO UPDATE SET \
            total_tokens = total_tokens + ?4, total_prompt_tokens = total_prompt_tokens + ?5, \
            total_completion_tokens = total_completion_tokens + ?6, total_cost_usd = total_cost_usd + ?7, \
            unknown_cost_turns = unknown_cost_turns + ?8, total_interactions = total_interactions + 1, \
            first_used_at = CASE WHEN first_used_at = 0 THEN ?9 ELSE first_used_at END, last_used_at = ?9, \
            total_duration_ms = total_duration_ms + ?10, timed_interactions = timed_interactions + ?11, \
            total_cached_tokens = total_cached_tokens + ?12, cache_known_prompt_tokens = cache_known_prompt_tokens + ?13",
        params![surface, provider, model, tokens.total() as i64, tokens.input as i64, tokens.output as i64, cost, unknown, now_ms, duration, timed, cached, cache_input],
    )
    .map_err(|e| format!("falha ao gravar token_usage_by_provider: {e}"))?;
    Ok(())
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// Guarda os preços de um catálogo do OpenRouter já normalizado (`promptPrice`/`completionPrice`
/// como string decimal por token). Modelo sem os dois preços não entra.
pub(crate) fn remember_openrouter_prices(models: &[Value]) {
    let price = |m: &Value, key: &str| m.get(key)?.as_str()?.parse::<f64>().ok().filter(|p| p.is_finite() && *p >= 0.0);
    let Ok(mut prices) = OPENROUTER_PRICES.lock() else { return };
    for m in models {
        if let (Some(id), Some(input), Some(output)) = (m.get("id").and_then(Value::as_str), price(m, "promptPrice"), price(m, "completionPrice")) {
            prices.insert(id.to_string(), (input, output));
        }
    }
}

/// Pura: Ollama roda local (zero); OpenRouter usa o preço guardado; o resto é desconhecido.
fn priced(provider: &str, model: &str, input_tokens: u64, output_tokens: u64) -> Option<f64> {
    match provider {
        "ollama" => Some(0.0),
        "openrouter" => {
            let (input, output) = *OPENROUTER_PRICES.lock().ok()?.get(model)?;
            Some(input * input_tokens as f64 + output * output_tokens as f64)
        }
        _ => None,
    }
}

/// What the provider says it charged. Only OpenRouter reports it; for the others `rig` may fill in its own
/// list price, older than the one [`cost_for`] uses.
fn charged(provider: &str, usage: &rig_core::completion::Usage) -> Option<f64> {
    usage.cost.filter(|cost| provider == "openrouter" && cost.is_complete()).map(|cost| cost.total)
}

/// Custo em USD de um turno: o cobrado, quando o provedor informa; senão, o calculado. Modelo do OpenRouter ainda sem preço ao vivo usa o da lista pública
/// NESTE turno e dispara (no máximo a cada 10 min) a busca do catálogo em segundo
/// plano, para os próximos saírem com valor — nunca atrasa a resposta esperando a rede.
pub fn cost_for(app: &AppHandle, provider: &str, model: &str, usage: &rig_core::completion::Usage) -> Option<f64> {
    if let Some(cost) = charged(provider, usage) {
        return Some(cost);
    }
    let cost = priced(provider, model, usage.input_tokens.unwrap_or(0), usage.output_tokens.unwrap_or(0));
    if cost.is_none() && provider == "openrouter" {
        refresh_openrouter_prices(app);
    }
    cost.or_else(|| super::llm::public_catalog::price(provider, model, usage))
}

fn refresh_openrouter_prices(app: &AppHandle) {
    let now = now_ms();
    let last = LAST_PRICE_REFRESH_MS.load(Ordering::Relaxed);
    if now - last < PRICE_REFRESH_INTERVAL_MS || LAST_PRICE_REFRESH_MS.compare_exchange(last, now, Ordering::Relaxed, Ordering::Relaxed).is_err() {
        return;
    }
    let Ok(store) = crate::state::config_store(app) else { return };
    tauri::async_runtime::spawn(async move { super::llm::refresh_openrouter_prices(&store).await });
}

pub fn arm(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

/// Quem grava uso sem `AppHandle` no ponto de chamada (TTS/STT, ver `provider_billing::usage`).
pub(crate) fn armed_app() -> Option<&'static AppHandle> {
    APP.get()
}

/// Embedding remoto (OpenRouter/OpenAI-compatível) que devolveu `usage.prompt_tokens`, surface
/// `"embeddings"`. Sem [`arm`] (testes) não grava nada.
pub(crate) fn record_embedding(provider: &str, model: &str, input_tokens: u64) {
    let Some(app) = APP.get() else { return };
    let cost = priced(provider, model, input_tokens, 0);
    if cost.is_none() && provider == "openrouter" {
        refresh_openrouter_prices(app);
    }
    record_tokens(app, "embeddings", provider, model, Tokens { input: input_tokens, total: input_tokens, ..Tokens::default() }, cost, None);
}

/// `surface` identifica quem gastou o token: `"chat"`, `"background"`, `"subagent"`, `"vision"` e
/// `"embeddings"` (ver `specs/10-observability.md`, "Custo").
pub fn record(app: &AppHandle, surface: &str, provider: &str, model: &str, usage: &rig_core::completion::Usage, cost_usd: Option<f64>) {
    record_tokens(app, surface, provider, model, Tokens::of(provider, usage), cost_usd, None);
}

/// [`record`] com a duração do turno, que alimenta a latência média por papel no painel de uso.
pub fn record_timed(app: &AppHandle, surface: &str, provider: &str, model: &str, usage: &rig_core::completion::Usage, cost_usd: Option<f64>, took: std::time::Duration) {
    record_tokens(app, surface, provider, model, Tokens::of(provider, usage), cost_usd, Some(took.as_millis() as u64));
}

/// [`record`] for a turn that a backup answered in place of `provider`: what its counters leave out says
/// nothing about the cache of the provider that did not answer.
pub fn record_backup(app: &AppHandle, surface: &str, provider: &str, model: &str, usage: &rig_core::completion::Usage, cost_usd: Option<f64>, took: Option<std::time::Duration>) {
    let tokens = Tokens { cached: None, ..Tokens::of(provider, usage) };
    record_tokens(app, surface, provider, model, tokens, cost_usd, took.map(|took| took.as_millis() as u64));
}

fn record_tokens(app: &AppHandle, surface: &str, provider: &str, model: &str, tokens: Tokens, cost_usd: Option<f64>, duration_ms: Option<u64>) {
    let now_ms = now_ms();
    let (app, surface, provider, model) = (app.clone(), surface.to_string(), provider.to_string(), model.to_string());
    // Dois UPSERTs em SQLite no fim de todo turno: fora do worker async, e sem esperar — contabilidade
    // não pode atrasar a resposta que o usuário já está esperando.
    drop(tauri::async_runtime::spawn_blocking(move || {
        let result = super::telemetry::token_usage_db(&app).and_then(|db| {
            let conn = db.lock().unwrap_or_else(|e| e.into_inner());
            record_with(&conn, tokens, cost_usd, now_ms)?;
            record_by_provider_with(&conn, &surface, &provider, &model, tokens, cost_usd, duration_ms, now_ms)
        });
        if let Err(error) = result {
            log::warn!("uso de tokens não registrado: {error}");
        }
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        super::super::telemetry::create_token_usage_table(&conn).unwrap();
        conn
    }

    fn tokens(input: u64, output: u64, total: u64) -> Tokens {
        Tokens { input, output, total, cached: None }
    }

    /// The share is over the turns whose provider reports a cache: a local model, and all that was used before
    /// this was recorded, would otherwise drag it down.
    #[test]
    fn the_cache_share_leaves_out_the_turns_that_say_nothing_about_it() {
        let conn = conn();
        let cached = Tokens { cached: Some(750), ..tokens(1_000, 10, 0) };
        for (provider, tokens) in [("openrouter", cached), ("ollama", tokens(5_000, 10, 0))] {
            record_with(&conn, tokens, Some(0.0), 1).unwrap();
            record_by_provider_with(&conn, "chat", provider, "m", tokens, Some(0.0), None, 1).unwrap();
        }
        let stats = super::super::telemetry::token_usage_get_with(&conn).unwrap();
        assert_eq!((&stats["totalCachedPromptTokens"], &stats["cacheKnownPromptTokens"]), (&750.into(), &1_000.into()));
        let row = |provider: &str| stats["byRole"].as_array().unwrap().iter().find(|row| row["provider"] == provider).cloned().unwrap();
        assert_eq!((&row("openrouter")["cachedPromptTokens"], &row("openrouter")["cacheKnownPromptTokens"]), (&750.into(), &1_000.into()));
        assert_eq!(row("ollama")["cacheKnownPromptTokens"], 0);
    }

    #[test]
    fn only_gemini_means_zero_by_leaving_the_cache_out() {
        let usage = rig_core::completion::Usage::new().input_tokens(10).output_tokens(1);
        assert_eq!(Tokens::of("google", &usage).cached, Some(0));
        assert_eq!(Tokens::of("openaiCompatible", &usage).cached, None);
    }

    #[test]
    fn the_charged_cost_wins_only_where_the_provider_is_the_one_who_reports_it() {
        let reported: rig_core::completion::Cost = serde_json::from_value(serde_json::json!({ "total": 0.02 })).unwrap();
        let usage = rig_core::completion::Usage::new().input_tokens(10).cost(reported);
        assert_eq!(charged("openrouter", &usage), Some(0.02));
        assert_eq!(charged("google", &usage), None);
        assert_eq!(charged("openrouter", &rig_core::completion::Usage::new()), None);
    }

    #[test]
    fn turns_accumulate_and_unknown_cost_is_counted_not_summed_as_zero() {
        let conn = conn();
        record_with(&conn, tokens(100, 20, 0), Some(0.0), 1_000).unwrap();
        record_with(&conn, tokens(50, 10, 60), None, 2_000).unwrap();
        let stats = super::super::telemetry::token_usage_get_with(&conn).unwrap();
        assert_eq!(stats["totalTokens"], 180);
        assert_eq!(stats["totalPromptTokens"], 150);
        assert_eq!(stats["totalCompletionTokens"], 30);
        assert_eq!(stats["totalInteractions"], 2);
        assert_eq!(stats["unknownCostTurns"], 1);
        assert_eq!(stats["firstUsedAt"], 1_000);
        assert_eq!(stats["lastUsedAt"], 2_000);
    }

    #[test]
    fn a_non_finite_cost_never_poisons_the_total() {
        let conn = conn();
        record_with(&conn, tokens(1, 1, 2), Some(f64::NAN), 1).unwrap();
        assert_eq!(super::super::telemetry::token_usage_get_with(&conn).unwrap()["totalCostUsd"], 0.0);
    }

    /// NaN/inf não é preço: o turno precisa cair em `unknownCostTurns`, senão o total sai
    /// subestimado sem aviso.
    #[test]
    fn a_non_finite_cost_is_counted_as_unknown_not_as_free() {
        let conn = conn();
        record_with(&conn, tokens(1, 1, 2), Some(f64::NAN), 1).unwrap();
        record_with(&conn, tokens(1, 1, 2), Some(f64::INFINITY), 2).unwrap();
        record_by_provider_with(&conn, "chat", "openrouter", "m", tokens(1, 1, 2), Some(f64::NEG_INFINITY), None, 3).unwrap();
        let stats = super::super::telemetry::token_usage_get_with(&conn).unwrap();
        assert_eq!(stats["unknownCostTurns"], 2);
        assert_eq!(provider_row_unknown(&conn, "chat", "openrouter", "m"), 1);
    }

    #[test]
    fn cost_for_turn_maps_none_and_non_finite_to_unknown() {
        assert_eq!(cost_for_turn(Some(0.5)), (0.5, 0));
        assert_eq!(cost_for_turn(Some(0.0)), (0.0, 0));
        assert_eq!(cost_for_turn(None), (0.0, 1));
        assert_eq!(cost_for_turn(Some(f64::NAN)), (0.0, 1));
        assert_eq!(cost_for_turn(Some(f64::INFINITY)), (0.0, 1));
    }

    #[test]
    fn ollama_is_free_and_openrouter_is_priced_from_the_live_catalog_or_unknown() {
        assert_eq!(priced("ollama", "qwen3.5:4b", 1_000, 1_000), Some(0.0));
        assert_eq!(priced("openrouter", "test/unseen-model", 1_000, 1_000), None, "sem catálogo, desconhecido");
        remember_openrouter_prices(&[
            serde_json::json!({ "id": "test/priced-model", "promptPrice": "0.000001", "completionPrice": "0.000004" }),
            serde_json::json!({ "id": "test/no-price", "promptPrice": null, "completionPrice": "0.1" }),
        ]);
        let cost = priced("openrouter", "test/priced-model", 1_000, 500).unwrap();
        assert!((cost - 0.003).abs() < 1e-12, "{cost}");
        assert_eq!(priced("openrouter", "test/no-price", 1, 1), None);
        assert_eq!(priced("google", "gemini-3.8-flash", 1, 1), None, "só a lista pública tem o preço do Google");
    }

    fn provider_row_unknown(conn: &Connection, surface: &str, provider: &str, model: &str) -> i64 {
        conn.query_row(
            "SELECT unknown_cost_turns FROM token_usage_by_provider WHERE surface = ?1 AND provider = ?2 AND model = ?3",
            params![surface, provider, model],
            |row| row.get(0),
        )
        .unwrap()
    }

    fn provider_row(conn: &Connection, surface: &str, provider: &str, model: &str) -> (i64, i64) {
        conn.query_row(
            "SELECT total_tokens, total_interactions FROM token_usage_by_provider \
                WHERE surface = ?1 AND provider = ?2 AND model = ?3",
            params![surface, provider, model],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .unwrap()
    }

    #[test]
    fn breaks_down_usage_by_surface_provider_and_model_without_mixing_them() {
        let conn = conn();
        record_by_provider_with(&conn, "chat", "ollama", "llama3.2", tokens(100, 20, 0), Some(0.0), None, 1_000).unwrap();
        record_by_provider_with(&conn, "chat", "ollama", "llama3.2", tokens(50, 10, 0), Some(0.0), None, 2_000).unwrap();
        record_by_provider_with(&conn, "chat", "google", "gemini-2.5-flash", tokens(30, 5, 0), None, None, 3_000).unwrap();

        assert_eq!(provider_row(&conn, "chat", "ollama", "llama3.2"), (180, 2));
        assert_eq!(provider_row(&conn, "chat", "google", "gemini-2.5-flash"), (35, 1));
    }

    /// `record()` grava as duas visões do mesmo turno — total agregado e quebra por provider — sem
    /// deixar uma delas para trás.
    #[test]
    fn record_with_and_record_by_provider_with_agree_on_the_same_turn() {
        let conn = conn();
        record_with(&conn, tokens(100, 20, 0), Some(0.0), 1_000).unwrap();
        record_by_provider_with(&conn, "chat", "ollama", "llama3.2", tokens(100, 20, 0), Some(0.0), None, 1_000).unwrap();

        let total = super::super::telemetry::token_usage_get_with(&conn).unwrap();
        assert_eq!(total["totalTokens"], 120);
        assert_eq!(provider_row(&conn, "chat", "ollama", "llama3.2"), (120, 1));
    }

    /// O painel "por papel" mostra latência média só dos turnos medidos: um turno sem duração
    /// (embedding, visão) não pode puxar a média do mesmo par para baixo.
    #[test]
    fn the_role_breakdown_averages_latency_over_timed_turns_only() {
        let conn = conn();
        record_by_provider_with(&conn, "subagent", "google", "gemini-3.5-flash", tokens(100, 20, 0), None, Some(900), 1_000).unwrap();
        record_by_provider_with(&conn, "subagent", "google", "gemini-3.5-flash", tokens(100, 20, 0), None, Some(1_100), 2_000).unwrap();
        record_by_provider_with(&conn, "subagent", "google", "gemini-3.5-flash", tokens(10, 0, 0), None, None, 3_000).unwrap();
        record_by_provider_with(&conn, "embeddings", "ollama", "nomic", tokens(10, 0, 0), Some(0.0), None, 3_000).unwrap();

        let roles = super::super::telemetry::token_usage_get_with(&conn).unwrap()["byRole"].clone();
        let row = |surface: &str| roles.as_array().unwrap().iter().find(|r| r["surface"] == surface).cloned().unwrap();
        assert_eq!(row("subagent")["avgLatencyMs"], 1_000);
        assert_eq!(row("subagent")["interactions"], 3);
        assert_eq!(row("subagent")["unknownCostTurns"], 3);
        assert!(row("embeddings")["avgLatencyMs"].is_null(), "sem turno medido não há média, nunca zero");
    }
}
