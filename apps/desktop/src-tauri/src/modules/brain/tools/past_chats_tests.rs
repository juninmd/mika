use super::*;

fn sao_paulo() -> TimeZone {
    resolve_zone("America/Sao_Paulo")
}

fn at(text: &str) -> i64 {
    sao_paulo().to_timestamp(text.parse::<DateTime>().unwrap()).unwrap().as_millisecond()
}

struct TempDb(PathBuf);

impl TempDb {
    fn with(messages: &[(&str, &str, &str)]) -> Self {
        let path = std::env::temp_dir().join(format!("mika-past-chats-{}.db", uuid::Uuid::new_v4()));
        crate::modules::chat::past_chats::write_for_test(&path, &messages.iter().map(|(role, text, when)| (*role, *text, at(when))).collect::<Vec<_>>());
        Self(path)
    }

    fn ask(&self, args: Value) -> Value {
        run(&self.0, &args, &sao_paulo())
    }
}

impl Drop for TempDb {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Late at night in São Paulo it is already the next day in UTC.
#[test]
fn a_day_is_the_users_day() {
    let db = TempDb::with(&[
        ("user", "cedo demais", "2026-12-27T23:59:59"),
        ("user", "oi", "2026-12-28T00:00:00"),
        ("assistant", "<|happy|> oi oi", "2026-12-28T00:00:05"),
        ("user", "tchau", "2026-12-28T23:59:59"),
        ("user", "hoje", "2026-12-29T00:00:00"),
    ]);
    let answer = db.ask(json!({ "since": "2026-12-28", "until": "2026-12-28" }));
    let expected = json!([{ "when": "2026-12-28 00:00:00", "user": "oi", "you": "oi oi" }, { "when": "2026-12-28 23:59:59", "user": "tchau" }]);
    assert_eq!(answer["data"], json!({ "conversations": expected }));
}

#[test]
fn the_note_leads_to_the_older_ones_with_none_lost() {
    let db = TempDb::with(&[("user", "um", "2026-12-28T10:00:00"), ("user", "dois", "2026-12-28T10:00:00.250"), ("user", "três", "2026-12-28T10:00:00.900")]);
    let newest = db.ask(json!({ "limit": 2 }));
    assert_eq!(newest["data"]["conversations"][0]["user"], "dois");
    let note = newest["data"]["note"].as_str().unwrap();
    let until = note.split('"').nth(1).unwrap();
    assert_eq!(db.ask(json!({ "until": until }))["data"]["conversations"], json!([{ "when": "2026-12-28 10:00:00", "user": "um" }]));
}

/// "Nothing" and "it was erased by then" are different answers, and neither is one to invent.
#[test]
fn nothing_found_says_since_when_there_is_a_history() {
    let db = TempDb::with(&[("user", "oi", "2026-12-28T10:00:00")]);
    let answer = db.ask(json!({ "query": "zelda" }));
    assert_eq!(answer["data"]["conversations"], json!([]));
    assert!(answer["data"]["note"].as_str().unwrap().contains("starts at 2026-12-28 10:00:00"), "{answer}");
}

#[test]
fn a_date_it_cannot_read_goes_back_with_the_format_and_today() {
    let db = TempDb::with(&[]);
    for args in [json!({ "since": "ontem" }), json!({ "until": "28/12/2026" }), json!({ "since": "2026-13-40" })] {
        let answer = db.ask(args);
        assert_eq!(answer["errorCode"], "invalid_args", "{answer}");
        assert!(answer["error"].as_str().unwrap().contains("a day like 2026-12-28; now it is 2"), "{answer}");
    }
    assert_eq!(db.ask(json!({ "since": "2026-12-28", "until": "2026-12-20" }))["errorCode"], "invalid_args");
}

#[test]
fn a_long_message_is_cut_around_the_word_and_secrets_do_not_come_back() {
    let long = format!("{} o hotel de Gramado {}", "antes ".repeat(200), "depois ".repeat(200));
    let db = TempDb::with(&[("user", &long, "2026-12-28T10:00:00"), ("user", "a senha do hotel é abc12345", "2026-12-28T11:00:00")]);
    let found = db.ask(json!({ "query": "Gramado" }))["data"]["conversations"][0]["user"].as_str().unwrap().to_string();
    assert!(found.contains("o hotel de Gramado") && found.starts_with('…') && found.ends_with('…') && found.chars().count() <= 502, "{found}");
    assert_eq!(db.ask(json!({ "query": "senha" }))["data"]["conversations"][0]["user"], "a senha do hotel é [KEY]");
}
