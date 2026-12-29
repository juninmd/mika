use super::*;
use chrono::FixedOffset;
use serde_json::json;

fn now() -> DateTime<FixedOffset> {
    FixedOffset::west_opt(3 * 3600).unwrap().with_ymd_and_hms(2026, 12, 11, 10, 0, 0).unwrap()
}

fn routine(kind: &str, interval: Option<u32>, at: Option<u32>) -> Routine {
    Routine {
        id: "r".into(), name: "n".into(), prompt: "p".into(), kind: kind.into(), interval_minutes: interval, at_minutes: at, weekdays: None, target: None,
        enabled: true, next_run_at: Some(0), last_run_at: None, last_status: None, run_count: 0, created_at: 0,
    }
}

#[test]
fn interval_converts_units_and_starts_one_span_from_now() {
    let t = resolve_trigger("interval", &json!({ "amount": 2, "unit": "hours" }), &now()).unwrap();
    assert_eq!((t.interval_minutes, t.next_run_at), (Some(120), Some(now().timestamp_millis() + 120 * 60_000)));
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
    assert_eq!(resolve_trigger("once", &json!({ "runAt": at }), &now()).unwrap().next_run_at, Some(at));
    assert!(resolve_trigger("once", &json!({ "runAt": now().timestamp_millis() }), &now()).is_err());
    assert!(resolve_trigger("once", &json!({ "atTime": "18:30" }), &now()).is_ok());
    assert!(resolve_trigger("once", &json!({ "amount": 1, "unit": "days" }), &now()).is_ok());
    assert!(resolve_trigger("once", &json!({}), &now()).is_err());
}

#[test]
fn daily_keeps_the_wall_clock_anchor() {
    let t = resolve_trigger("daily", &json!({ "atTime": "09:30" }), &now()).unwrap();
    assert_eq!(t.at_minutes, Some(9 * 60 + 30));
    assert_eq!(t.next_run_at, Some(now().timestamp_millis() + 23 * 3_600_000 + 30 * 60_000));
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

/// 2026-12-11 is a Friday, 10:00.
#[test]
fn a_daily_routine_waits_for_one_of_its_days_also_after_it_ran() {
    let args = json!({ "atTime": "09:30", "days": ["mon", "fri"] });
    let trigger = resolve_trigger("daily", &args, &now()).unwrap();
    let monday = now().timestamp_millis() + 3 * 86_400_000 - 30 * 60_000;
    assert_eq!(trigger.next_run_at, Some(monday), "today's 09:30 passed, and the weekend is not on the list");
    let ran = Routine { weekdays: trigger.weekdays, ..routine("daily", None, trigger.at_minutes) };
    let after = now().timezone().timestamp_millis_opt(monday).unwrap();
    assert_eq!(next_after_fire(&ran, &after), Some(monday + 4 * 86_400_000), "then Friday");
}

#[test]
fn days_are_known_names_and_all_of_them_is_every_day() {
    assert!(resolve_trigger("daily", &json!({ "atTime": "09:30", "days": ["segunda"] }), &now()).is_err());
    assert_eq!(resolve_trigger("daily", &json!({ "atTime": "09:30", "days": WEEKDAYS }), &now()).unwrap().weekdays, None);
}

#[test]
fn an_event_has_a_target_and_no_clock() {
    let app = resolve_trigger("app", &json!({ "app": " Steam " }), &now()).unwrap();
    assert_eq!((app.target.as_deref(), app.next_run_at), (Some("Steam"), None));
    let here = std::env::temp_dir();
    assert!(resolve_trigger("folder", &json!({ "folder": here }), &now()).is_ok());
    for args in [json!({}), json!({ "folder": "Downloads" }), json!({ "folder": here.join("nao-existe-mesmo") })] {
        assert!(resolve_trigger("folder", &args, &now()).is_err(), "{args}");
    }
    assert!(resolve_trigger("app", &json!({ "app": " " }), &now()).is_err());
}
