//! Modelo e matemática de agenda das rotinas: o que a rotina é, e como o gatilho vira `next_run_at`.
//! Sem I/O — tudo aqui é função pura sobre um relógio injetado, para o teste fixar o fuso.

use chrono::{DateTime, TimeZone};
use serde::Serialize;
use serde_json::Value;

use super::super::tool::{next_local_time_at, parse_hh_mm};

pub const MIN_INTERVAL_MINUTES: i64 = 5;
pub const MAX_INTERVAL_MINUTES: i64 = 30 * 1440;
pub const MAX_NAME_CHARS: usize = 80;
pub const MAX_PROMPT_CHARS: usize = 600;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: String,
    pub name: String,
    pub prompt: String,
    /// `once`, `interval` ou `daily`.
    pub kind: String,
    pub interval_minutes: Option<u32>,
    /// Hora de parede original (minutos desde 00:00) de uma rotina `daily`.
    pub at_minutes: Option<u32>,
    pub enabled: bool,
    /// `None` numa rotina única que já rodou.
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_status: Option<String>,
    pub run_count: u32,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineRun {
    pub id: i64,
    pub routine_id: String,
    pub ran_at: i64,
    /// `schedule` (relógio) ou `manual` (botão "Rodar agora").
    pub origin: String,
    /// `ok`, `quiet` (o modelo respondeu `[PASS]`: nada a dizer), `silent` (o turno não gerou fala) ou `skipped`.
    pub status: String,
    pub detail: Option<String>,
}

/// Gatilho já resolvido: o que o banco guarda.
#[derive(Debug, Clone, PartialEq)]
pub struct Trigger {
    pub kind: &'static str,
    pub interval_minutes: Option<u32>,
    pub at_minutes: Option<u32>,
    pub next_run_at: i64,
}

fn unit_minutes(unit: &str) -> Option<i64> {
    match unit {
        "minutes" => Some(1),
        "hours" => Some(60),
        "days" => Some(1440),
        _ => None,
    }
}

/// `amount` + `unit` em minutos, dentro dos limites de intervalo.
fn span_minutes(args: &Value) -> Result<i64, String> {
    let amount = args.get("amount").and_then(Value::as_i64);
    let unit = args.get("unit").and_then(Value::as_str).and_then(unit_minutes);
    let (Some(amount), Some(unit)) = (amount, unit) else {
        return Err("Provide amount and unit (minutes, hours or days).".into());
    };
    amount.checked_mul(unit).filter(|m| *m > 0).ok_or_else(|| "amount must be positive and not absurdly large.".to_string())
}

fn once_trigger<Tz: TimeZone>(args: &Value, now: &DateTime<Tz>) -> Result<Trigger, String> {
    let now_ms = now.timestamp_millis();
    let next_run_at = if let Some(at) = args.get("runAt").and_then(Value::as_i64) {
        at
    } else if let Some(text) = args.get("atTime").and_then(Value::as_str) {
        let (hour, minute) = parse_hh_mm(text).ok_or("atTime must use the 24h format \"HH:mm\".")?;
        next_local_time_at(now, hour, minute)
    } else {
        now_ms + span_minutes(args)? * 60_000
    };
    if next_run_at <= now_ms {
        return Err("The requested time has already passed.".into());
    }
    Ok(Trigger { kind: "once", interval_minutes: None, at_minutes: None, next_run_at })
}

fn interval_trigger(args: &Value, now_ms: i64) -> Result<Trigger, String> {
    let minutes = span_minutes(args)?;
    if !(MIN_INTERVAL_MINUTES..=MAX_INTERVAL_MINUTES).contains(&minutes) {
        return Err(format!("An interval must be between {MIN_INTERVAL_MINUTES} minutes and 30 days."));
    }
    Ok(Trigger { kind: "interval", interval_minutes: Some(minutes as u32), at_minutes: None, next_run_at: now_ms + minutes * 60_000 })
}

fn daily_trigger<Tz: TimeZone>(args: &Value, now: &DateTime<Tz>) -> Result<Trigger, String> {
    let text = args.get("atTime").and_then(Value::as_str).ok_or("kind=daily needs atTime (\"HH:mm\").")?;
    let (hour, minute) = parse_hh_mm(text).ok_or("atTime must use the 24h format \"HH:mm\".")?;
    Ok(Trigger { kind: "daily", interval_minutes: None, at_minutes: Some(hour * 60 + minute), next_run_at: next_local_time_at(now, hour, minute) })
}

/// Gatilho a partir dos argumentos da tool (ou do formulário, que usa a mesma tool).
pub fn resolve_trigger<Tz: TimeZone>(kind: &str, args: &Value, now: &DateTime<Tz>) -> Result<Trigger, String> {
    match kind {
        "once" => once_trigger(args, now),
        "interval" => interval_trigger(args, now.timestamp_millis()),
        "daily" => daily_trigger(args, now),
        other => Err(format!("kind must be once, interval or daily, got \"{other}\".")),
    }
}

/// Próxima execução depois de uma disparada em `now`. `None` = rotina única, terminou. Um intervalo
/// conta a partir de AGORA, não do horário perdido: o app fechado por um dia não vira rajada de falas.
pub fn next_after_fire<Tz: TimeZone>(routine: &Routine, now: &DateTime<Tz>) -> Option<i64> {
    match routine.kind.as_str() {
        "interval" => routine.interval_minutes.map(|m| now.timestamp_millis() + i64::from(m) * 60_000),
        "daily" => routine.at_minutes.map(|m| next_local_time_at(now, m / 60, m % 60)),
        _ => None,
    }
}

/// Valida `name`/`prompt` (já aparados): obrigatórios e com teto.
pub fn validate_text(name: &str, prompt: &str) -> Result<(), String> {
    if name.is_empty() || prompt.is_empty() {
        return Err("name and prompt are required and must not be blank.".into());
    }
    if name.chars().count() > MAX_NAME_CHARS || prompt.chars().count() > MAX_PROMPT_CHARS {
        return Err(format!("name is limited to {MAX_NAME_CHARS} characters and prompt to {MAX_PROMPT_CHARS}."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::FixedOffset;
    use serde_json::json;

    fn now() -> DateTime<FixedOffset> {
        FixedOffset::west_opt(3 * 3600).unwrap().with_ymd_and_hms(2026, 12, 11, 10, 0, 0).unwrap()
    }

    fn routine(kind: &str, interval: Option<u32>, at: Option<u32>) -> Routine {
        Routine {
            id: "r".into(), name: "n".into(), prompt: "p".into(), kind: kind.into(), interval_minutes: interval, at_minutes: at,
            enabled: true, next_run_at: Some(0), last_run_at: None, last_status: None, run_count: 0, created_at: 0,
        }
    }

    #[test]
    fn interval_converts_units_and_starts_one_span_from_now() {
        let t = resolve_trigger("interval", &json!({ "amount": 2, "unit": "hours" }), &now()).unwrap();
        assert_eq!((t.interval_minutes, t.next_run_at), (Some(120), now().timestamp_millis() + 120 * 60_000));
    }

    #[test]
    fn interval_below_the_floor_or_above_the_ceiling_is_refused() {
        for args in [json!({ "amount": 4, "unit": "minutes" }), json!({ "amount": 31, "unit": "days" })] {
            assert!(resolve_trigger("interval", &args, &now()).is_err(), "{args}");
        }
        assert!(resolve_trigger("interval", &json!({ "amount": 5, "unit": "minutes" }), &now()).is_ok());
    }

    #[test]
    fn once_accepts_run_at_at_time_or_a_span_and_refuses_the_past() {
        let at = now().timestamp_millis() + 60_000;
        assert_eq!(resolve_trigger("once", &json!({ "runAt": at }), &now()).unwrap().next_run_at, at);
        assert!(resolve_trigger("once", &json!({ "runAt": now().timestamp_millis() }), &now()).is_err());
        assert!(resolve_trigger("once", &json!({ "atTime": "18:30" }), &now()).is_ok());
        assert!(resolve_trigger("once", &json!({ "amount": 1, "unit": "days" }), &now()).is_ok());
        assert!(resolve_trigger("once", &json!({}), &now()).is_err());
    }

    #[test]
    fn daily_keeps_the_wall_clock_anchor() {
        let t = resolve_trigger("daily", &json!({ "atTime": "09:30" }), &now()).unwrap();
        assert_eq!(t.at_minutes, Some(9 * 60 + 30));
        assert_eq!(t.next_run_at, now().timestamp_millis() + 23 * 3_600_000 + 30 * 60_000);
        assert!(resolve_trigger("daily", &json!({}), &now()).is_err());
    }

    #[test]
    fn unknown_kind_is_refused() {
        assert!(resolve_trigger("weekly", &json!({}), &now()).is_err());
    }

    /// Rotina perdida por horas: o intervalo recomeça de agora, sem rajada de execuções atrasadas.
    #[test]
    fn interval_after_a_long_gap_restarts_from_now() {
        let r = routine("interval", Some(30), None);
        assert_eq!(next_after_fire(&r, &now()), Some(now().timestamp_millis() + 30 * 60_000));
    }

    #[test]
    fn once_ends_after_firing_and_daily_goes_to_the_next_slot() {
        assert_eq!(next_after_fire(&routine("once", None, None), &now()), None);
        let daily = routine("daily", None, Some(9 * 60));
        assert_eq!(next_after_fire(&daily, &now()), Some(now().timestamp_millis() + 23 * 3_600_000));
    }

    #[test]
    fn text_validation_rejects_blank_and_oversized() {
        assert!(validate_text("água", "lembra de beber").is_ok());
        assert!(validate_text("", "x").is_err());
        assert!(validate_text("x", "").is_err());
        assert!(validate_text(&"a".repeat(MAX_NAME_CHARS + 1), "x").is_err());
        assert!(validate_text("x", &"a".repeat(MAX_PROMPT_CHARS + 1)).is_err());
    }
}
