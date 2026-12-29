//! Modelo e matemática de agenda das rotinas: o que a rotina é, e como o gatilho vira `next_run_at`.
//! Sem I/O — tudo aqui é função pura sobre um relógio injetado, para o teste fixar o fuso.

use chrono::{DateTime, Datelike, TimeZone};
use serde::Serialize;
use serde_json::Value;

use super::super::tool::{next_local_time_at, parse_hh_mm};

pub const MIN_INTERVAL_MINUTES: i64 = 5;
pub const MAX_INTERVAL_MINUTES: i64 = 30 * 1440;
pub const MAX_NAME_CHARS: usize = 80;
pub const MAX_PROMPT_CHARS: usize = 600;
pub const MAX_TARGET_CHARS: usize = 400;
/// In the order of the bits of [`Routine::weekdays`].
pub const WEEKDAYS: [&str; 7] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Routine {
    pub id: String,
    pub name: String,
    pub prompt: String,
    /// By the clock: `once`, `interval` or `daily`. By what happens on the computer: `app` or `folder`.
    pub kind: String,
    pub interval_minutes: Option<u32>,
    /// Hora de parede original (minutos desde 00:00) de uma rotina `daily`.
    pub at_minutes: Option<u32>,
    /// The days a `daily` routine runs, one bit per day from Monday. `None`: every day.
    pub weekdays: Option<u8>,
    /// The program of an `app` routine, the path of a `folder` one.
    pub target: Option<String>,
    pub enabled: bool,
    /// `None` when no clock moves it: a one-off that already ran, or a routine set off by an event.
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_status: Option<String>,
    pub run_count: u32,
    pub created_at: i64,
}

impl Routine {
    pub fn is_finished(&self) -> bool {
        self.kind == "once" && self.next_run_at.is_none()
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RoutineRun {
    pub id: i64,
    pub routine_id: String,
    pub ran_at: i64,
    /// `schedule` (relógio), `event` (programa aberto, arquivo novo) ou `manual` (botão "Rodar agora").
    pub origin: String,
    /// `ok`, `quiet` (o modelo respondeu `[PASS]`: nada a dizer), `silent` (o turno não gerou fala) ou `skipped`.
    pub status: String,
    pub detail: Option<String>,
}

/// Gatilho já resolvido: o que o banco guarda.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Trigger {
    pub kind: &'static str,
    pub interval_minutes: Option<u32>,
    pub at_minutes: Option<u32>,
    pub weekdays: Option<u8>,
    pub target: Option<String>,
    pub next_run_at: Option<i64>,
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
    Ok(Trigger { kind: "once", next_run_at: Some(next_run_at), ..Trigger::default() })
}

fn interval_trigger(args: &Value, now_ms: i64) -> Result<Trigger, String> {
    let minutes = span_minutes(args)?;
    if !(MIN_INTERVAL_MINUTES..=MAX_INTERVAL_MINUTES).contains(&minutes) {
        return Err(format!("An interval must be between {MIN_INTERVAL_MINUTES} minutes and 30 days."));
    }
    Ok(Trigger { kind: "interval", interval_minutes: Some(minutes as u32), next_run_at: Some(now_ms + minutes * 60_000), ..Trigger::default() })
}

fn daily_trigger<Tz: TimeZone>(args: &Value, now: &DateTime<Tz>) -> Result<Trigger, String> {
    let text = args.get("atTime").and_then(Value::as_str).ok_or("kind=daily needs atTime (\"HH:mm\").")?;
    let (hour, minute) = parse_hh_mm(text).ok_or("atTime must use the 24h format \"HH:mm\".")?;
    let weekdays = weekdays(args)?;
    let at_minutes = hour * 60 + minute;
    Ok(Trigger { kind: "daily", at_minutes: Some(at_minutes), weekdays, next_run_at: Some(next_on_days(now, at_minutes, weekdays)), ..Trigger::default() })
}

/// `days` as bits; every day, or none given, is `None`.
fn weekdays(args: &Value) -> Result<Option<u8>, String> {
    let Some(days) = args.get("days").and_then(Value::as_array) else { return Ok(None) };
    let mut mask = 0u8;
    for day in days {
        let position = WEEKDAYS.iter().position(|known| Some(*known) == day.as_str()).ok_or("days takes mon, tue, wed, thu, fri, sat and sun.")?;
        mask |= 1 << position;
    }
    Ok((mask != 0 && mask != 0b111_1111).then_some(mask))
}

pub fn weekday_names(weekdays: Option<u8>) -> Vec<&'static str> {
    WEEKDAYS.iter().enumerate().filter(|(bit, _)| weekdays.is_none_or(|mask| mask & (1 << bit) != 0)).map(|(_, day)| *day).collect()
}

/// The next time the clock shows `at_minutes` on one of the days in `weekdays`.
fn next_on_days<Tz: TimeZone>(now: &DateTime<Tz>, at_minutes: u32, weekdays: Option<u8>) -> i64 {
    let mut next = next_local_time_at(now, at_minutes / 60, at_minutes % 60);
    for _ in 0..WEEKDAYS.len() {
        let Some(day) = now.timezone().timestamp_millis_opt(next).single() else { break };
        if weekdays.is_none_or(|mask| mask & (1 << day.weekday().num_days_from_monday()) != 0) {
            break;
        }
        next = next_local_time_at(&day, at_minutes / 60, at_minutes % 60);
    }
    next
}

fn app_trigger(args: &Value) -> Result<Trigger, String> {
    let target = target(args, "app").ok_or("kind=app needs app: the name of the program.")?;
    Ok(Trigger { kind: "app", target: Some(target), ..Trigger::default() })
}

fn folder_trigger(args: &Value) -> Result<Trigger, String> {
    let path = target(args, "folder").ok_or("kind=folder needs folder: the full path.")?;
    if !std::path::Path::new(&path).is_absolute() || !std::path::Path::new(&path).is_dir() {
        return Err(format!("\"{path}\" is not a folder on this computer; give the full path."));
    }
    Ok(Trigger { kind: "folder", target: Some(path), ..Trigger::default() })
}

fn target(args: &Value, key: &str) -> Option<String> {
    let text = args.get(key).and_then(Value::as_str)?.trim();
    (!text.is_empty() && text.chars().count() <= MAX_TARGET_CHARS).then(|| text.to_string())
}

/// Gatilho a partir dos argumentos da tool (ou do formulário, que usa a mesma tool).
pub fn resolve_trigger<Tz: TimeZone>(kind: &str, args: &Value, now: &DateTime<Tz>) -> Result<Trigger, String> {
    match kind {
        "once" => once_trigger(args, now),
        "interval" => interval_trigger(args, now.timestamp_millis()),
        "daily" => daily_trigger(args, now),
        "app" => app_trigger(args),
        "folder" => folder_trigger(args),
        other => Err(format!("kind must be once, interval, daily, app or folder, got \"{other}\".")),
    }
}

/// Próxima execução depois de uma disparada em `now`. `None` = rotina única, terminou. Um intervalo
/// conta a partir de AGORA, não do horário perdido: o app fechado por um dia não vira rajada de falas.
pub fn next_after_fire<Tz: TimeZone>(routine: &Routine, now: &DateTime<Tz>) -> Option<i64> {
    match routine.kind.as_str() {
        "interval" => routine.interval_minutes.map(|m| now.timestamp_millis() + i64::from(m) * 60_000),
        "daily" => routine.at_minutes.map(|m| next_on_days(now, m, routine.weekdays)),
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
#[path = "model_tests.rs"]
mod tests;
