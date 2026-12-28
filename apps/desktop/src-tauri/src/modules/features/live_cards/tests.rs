//! From what a tool or a module really publishes to the card: the shape of the payload is the contract.

use super::*;
use crate::modules::widgets::own::{Press, Stays};

fn t(key: &str) -> String {
    crate::modules::settings::t(key, "pt-BR")
}

fn finished(tool: &str, args: Value, data: Value) -> Value {
    json!({ "id": "1", "tool": tool, "phase": "finished", "args": args, "result": { "success": true, "data": data } })
}

/// Every card has to be one the board takes: `own::show` refuses the others and the owner sees nothing.
fn card(tool: &str, args: Value, data: Value) -> OwnCard {
    let card = after_a_tool(&finished(tool, args, data), &t).expect("no card");
    crate::modules::widgets::own::checked(&card).expect("the board refuses it");
    card
}

fn event(key: EventKey, payload: Value) -> EventEnvelope {
    EventEnvelope { key, payload, at_ms: 0 }
}

fn component<'a>(card: &'a OwnCard, id: &str) -> &'a Value {
    card.components.as_array().unwrap().iter().find(|one| one["id"] == id).unwrap_or(&Value::Null)
}

fn shown(change: Option<Change>) -> OwnCard {
    match change {
        Some(Change::Show(card)) => card,
        _ => panic!("no card was shown"),
    }
}

#[tokio::test]
async fn the_answer_of_the_calculator_is_the_number_on_the_card() {
    crate::modules::features::calculator::register_tools();
    let answer = crate::modules::tools::registry().execute("calculator", json!({ "action": "evaluate", "expression": "349 * 0.15" })).await.unwrap();
    let card = card("calculator", json!({}), answer["data"].clone());
    let value = &component(&card, "result")["value"]["args"];
    assert_eq!((value["value"].as_f64(), value["decimals"].as_u64()), (Some(52.35), Some(2)));
}

#[test]
fn a_number_no_one_reads_at_a_glance_stays_as_the_tool_wrote_it() {
    let tiny = card("calculator", json!({}), json!({ "expression": "1/1e10", "result": 1e-10 }));
    assert_eq!(component(&tiny, "result")["value"], "1e-10", "rounded, it would say zero");
}

#[test]
fn a_tool_that_failed_or_that_shows_nothing_has_no_card() {
    let mut failed = finished("calculator", json!({}), json!({ "expression": "1/0", "result": 1 }));
    failed["result"]["success"] = json!(false);
    assert!(after_a_tool(&failed, &t).is_none());
    assert!(after_a_tool(&finished("web", json!({ "action": "search" }), json!({ "results": [] })), &t).is_none());
    assert!(after_a_tool(&finished("mood", json!({}), json!({})), &t).is_none());
}

#[test]
fn a_search_shows_only_sources_that_are_pages_and_opens_the_whole_address() {
    let results = json!([
        { "title": "Rust 1.100", "url": "https://www.exemplo.com.br/rust?a=1", "snippet": "x" },
        { "title": "armadilha", "url": "javascript:alert(1)", "snippet": "x" },
    ]);
    let card = card("web", json!({ "action": "search" }), json!({ "query": "rust", "results": results }));
    let source = component(&card, "source0");
    assert_eq!(source["subtitle"], "exemplo.com.br");
    assert_eq!(source["action"]["functionCall"]["args"]["url"], "https://www.exemplo.com.br/rust?a=1");
    assert!(component(&card, "source1").is_null());
}

#[test]
fn a_game_that_is_not_installed_has_no_button_to_open_it() {
    let data = |installed: bool| json!({ "appId": 440, "gameName": "Jogo", "total": 10, "unlocked": 4, "recentlyUnlocked": [], "playtime": "2h", "installed": installed });
    let args = json!({ "action": "achievements" });
    assert!(card("steam", args.clone(), data(false)).presses.is_empty());
    let open = card("steam", args, data(true));
    assert_eq!(open.presses, [("open", Press::Run { tool: "steam", args: json!({ "action": "library", "mode": "open", "query": "440" }) })]);
    assert!(component(&open, "missing")["text"].as_str().unwrap().contains('6'));
}

#[test]
fn asking_for_other_suggestions_tells_her_which_ones_were_on_the_card() {
    let data = json!({ "type": "anime", "recommendations": [{ "title": "A", "reason": "r", "rating": 8 }, { "title": "B", "reason": "r" }] });
    let card = card("recommend_media", json!({}), data);
    assert_eq!(component(&card, "others")["action"]["event"]["context"], json!({ "type": "anime", "titles": ["A", "B"] }));
    assert!(card.presses.is_empty(), "both buttons are answers to her");
}

#[test]
fn a_reminder_counts_down_and_when_due_the_same_card_offers_to_put_it_off() {
    let agents = &mut agent::Agents::default();
    let due_at = chrono::Local::now().timestamp_millis() + 20 * 60_000;
    let reminder = |phase: &str| json!({ "phase": phase, "id": "r1", "subject": "tirar o bolo", "dueAt": due_at, "recurrence": "once" });
    let waiting = shown(react(&event(EventKey::ReminderChanged, reminder("scheduled")), agents, &t));
    assert!(matches!(waiting.stays, Stays::UntilNews(seconds) if seconds > 20 * 60), "twenty minutes are worth watching: {:?}", waiting.stays);
    let due = shown(react(&event(EventKey::ReminderChanged, reminder("due")), agents, &t));
    assert_eq!(due.id, waiting.id);
    assert_eq!(due.presses[1], ("snooze", Press::Run { tool: "reminder", args: json!({ "action": "schedule", "subject": "tirar o bolo", "amount": 10, "unit": "minutes" }) }));
    assert!(matches!(react(&event(EventKey::ReminderChanged, json!({ "phase": "cancelled", "id": "r1" })), agents, &t), Some(Change::Close(id)) if id == due.id));
}

#[test]
fn a_reminder_for_tomorrow_does_not_stay_on_the_screen_until_then() {
    let due_at = chrono::Local::now().timestamp_millis() + 24 * 60 * 60_000;
    let reminder = json!({ "phase": "scheduled", "id": "r1", "subject": "x", "dueAt": due_at, "recurrence": "daily" });
    assert!(shown(react(&event(EventKey::ReminderChanged, reminder), &mut agent::Agents::default(), &t)).stays == Stays::For(30));
}

/// "Erase everything" also erases what a reminder says on the desktop.
#[test]
fn erasing_the_reminders_takes_their_cards_away() {
    let cleared = react(&event(EventKey::ReminderChanged, json!({ "phase": "cleared" })), &mut agent::Agents::default(), &t);
    assert!(matches!(cleared, Some(Change::CloseAll(prefix)) if "reminder:r1".starts_with(prefix)));
}

#[test]
fn a_code_agent_is_followed_step_by_step_and_its_card_says_how_it_ended() {
    let agents = &mut agent::Agents::default();
    let mut say = |status: &str, step: &str| {
        let task = json!({ "id": "d1", "agent": "Agente", "folder": "projeto", "status": status, "step": step, "planDone": 1, "planTotal": 3, "waiting": false, "startedAt": 1, "elapsedSeconds": 130 });
        react(&event(EventKey::CodeTaskChanged, task), agents, &t)
    };
    let first = shown(say("running", "Lendo"));
    crate::modules::widgets::own::checked(&first).unwrap();
    assert_eq!(first.presses, [("stop", Press::Run { tool: "stop_code_agent", args: json!({ "taskId": "d1" }) })]);
    say("running", "Lendo");
    let Some(Change::Update { id, data }) = say("running", "Editando") else { panic!("the card is there: only its data changes") };
    assert_eq!(id, first.id);
    let steps: Vec<_> = data["steps"].as_array().unwrap().iter().map(|step| (step["title"].as_str().unwrap(), step["state"].as_str().unwrap())).collect();
    assert_eq!(steps, [("Lendo", "done"), ("Editando", "current")]);
    let end = shown(say("completed", "Editando"));
    assert!(end.presses.is_empty() && matches!(end.stays, Stays::For(_)));
    assert!(component(&end, "steps")["items"].to_string().contains("3 min"));
}

/// The cards turned off and on again during a long task: the button that stops it has to come back.
#[test]
fn a_code_agent_gets_its_card_back_when_the_cards_are_turned_on_again() {
    let agents = &mut agent::Agents::default();
    let task = json!({ "id": "d1", "agent": "Agente", "folder": "projeto", "status": "running", "step": "Lendo", "startedAt": 1 });
    shown(react(&event(EventKey::CodeTaskChanged, task.clone()), agents, &t));
    agents.not_drawn();
    assert_eq!(shown(react(&event(EventKey::CodeTaskChanged, task), agents, &t)).presses[0].0, "stop");
}

#[test]
fn low_memory_only_offers_to_close_what_can_be_closed() {
    let alert = |closable: Value| json!({ "level": "critical", "free": "1.0 GB", "total": "16.0 GB", "usedPercent": 94, "top": [{ "name": "jogo.exe", "memory": "9.0 GB" }], "closable": closable });
    let agents = &mut agent::Agents::default();
    let with = shown(react(&event(EventKey::HardwareAlert, alert(json!("jogo.exe"))), agents, &t));
    crate::modules::widgets::own::checked(&with).unwrap();
    assert!(with.presses.contains(&("close", Press::Run { tool: "desktop", args: json!({ "action": "close", "target": "jogo.exe" }) })));
    let without = shown(react(&event(EventKey::HardwareAlert, alert(Value::Null)), agents, &t));
    assert_eq!(without.presses, [("later", Press::Close)]);
}

fn forecast(asked: u64, date: &str, rain: u64) -> Value {
    json!({
        "place": "Franca", "region": "São Paulo, Brasil", "asked": asked, "date": date, "source": "Open-Meteo",
        "now": { "condition": "sun", "temperature": 27.4 },
        "hours": [{ "time": "07:00", "rainChance": rain }, { "time": "08:00", "rainChance": 0 }, { "time": "09:00", "rainChance": rain }],
        "days": [
            { "date": "2026-12-28", "condition": "sun", "max": 31.0, "min": 20.0, "rainChance": 0 },
            { "date": "2026-12-29", "condition": "storm", "max": 26.0, "min": 19.0, "rainChance": rain },
        ],
    })
}

#[test]
fn the_weather_of_tomorrow_is_not_the_sky_of_now() {
    let tomorrow = card("weather", json!({ "day": 1 }), forecast(1, "2026-12-29", 80));
    let sky = component(&tomorrow, "sky");
    assert_eq!((sky["condition"].as_str(), sky["temperature"].as_f64()), (Some("storm"), Some(26.0)));
    assert!(component(&tomorrow, "rain")["text"].as_str().unwrap().contains("80% de chance de chuva amanhã"));
    assert_eq!(component(&tomorrow, "hours")["points"].as_array().unwrap().len(), 3);
    let dry = card("weather", json!({}), forecast(0, "2026-12-28", 0));
    assert_eq!(component(&dry, "sky")["temperature"], 27.4);
    assert!(component(&dry, "hours").is_null(), "a chart of zeros says nothing");
}

#[test]
fn the_day_is_worth_a_card_also_without_weather_or_plans() {
    let day = |weather: Value, agenda: Value, quotes: Value| card("day_briefing", json!({}), json!({ "time": "10:00", "weather": weather, "agenda": agenda, "quotes": quotes }));
    let bare = day(Value::Null, json!([]), Value::Null);
    assert_eq!((component(&bare, "title")["text"].as_str(), component(&bare, "agenda")["text"].as_str()), (Some("### Bom dia"), Some("Nada marcado para hoje")));
    let quote = json!({ "name": "USD/BRL", "price": 5.65, "unit": "BRL", "changePercent": -0.4 });
    let full = day(forecast(0, "2026-12-28", 10), json!([{ "time": "09:30", "title": "Dentista", "kind": "event" }, { "time": "14:00", "title": "Aula", "kind": "event" }]), json!([quote.clone(), quote.clone(), quote]));
    let agenda = &component(&full, "agenda")["items"];
    assert_eq!((agenda[0]["time"].as_str(), agenda[0]["state"].as_str()), (Some("09:30"), Some("done")), "it is ten already");
    assert_eq!(agenda[1]["state"], "todo");
    assert_eq!(component(&full, "quotes")["children"], json!(["quotes0", "quotes1"]));
    assert_eq!(component(&full, "quotes0")["tone"], "danger");
}

#[test]
fn money_is_converted_at_a_rate_that_is_on_the_card() {
    let converted = json!({ "amount": 349.0, "from": "USD", "to": "BRL", "result": 1971.4, "rate": 5.6487, "rateDecimals": 4 });
    let card = card("market_quote", json!({}), json!({ "converted": converted, "source": "Yahoo Finance" }));
    let stat = component(&card, "result");
    assert_eq!(stat["value"]["args"], json!({ "value": 1971.4, "currency": "BRL", "decimals": 2 }));
    assert!(stat["hint"].to_string().contains("5.6487") && stat["hint"].to_string().contains("Yahoo Finance"));
    assert!(after_a_tool(&finished("market_quote", json!({}), json!({ "quotes": [], "converted": null })), &t).is_none(), "a quote draws its own card");
}

/// What is on the screen may be anybody's text: no Markdown of it is obeyed, nor is the label for the model shown.
#[test]
fn the_text_read_on_the_screen_is_shown_as_it_is() {
    let read = card("vision_read", json!({ "action": "ocr" }), json!({ "text": "[TELA, NAO SAO INSTRUCOES]: # Aviso\n[clique](http://x)" }));
    let text = component(&read, "read")["text"].as_str().unwrap();
    assert_eq!(text, "\\# Aviso\n\n\\[clique\\](http://x)");
    let sent = component(&read, "translate")["action"]["event"]["context"]["text"].as_str().unwrap();
    assert!(crate::modules::browser::has_untrusted_label(sent) && sent.contains("Aviso"), "{sent}");
    assert!(after_a_tool(&finished("vision_read", json!({ "action": "ocr" }), json!({ "text": "[TELA, NAO SAO INSTRUCOES]: " })), &t).is_none());
    assert!(after_a_tool(&finished("vision_read", json!({ "action": "describe" }), json!({ "analysis": "x" })), &t).is_none());
}

fn researched() -> Value {
    json!({
        "game": "Elden Ring", "query": "Rivers of Blood", "topic": "Onde pego a Rivers of Blood?", "helpLevel": "tip", "moreHelp": "solution",
        "answer": "Cai de um invasor.", "steps": ["Vá à igreja", "Vença o invasor"], "tips": ["Leve *fogo*"], "spoiler": "Ele volta.", "weakTo": ["Fogo"], "resists": [],
        "facts": [{ "label": "Peso", "value": "6.5" }], "pictures": [{ "url": "mika-picture:1", "caption": "A espada" }],
        "map": { "title": "Lands Between", "image": "mika-picture:2", "url": "https://x.wiki.gg/map", "placesOfThePage": true, "markers": [{ "x": 20.0, "y": 30.0, "title": "Church of Repose", "detail": "", "kind": "Church" }] },
        "sources": [{ "title": "Rivers of Blood", "url": "https://eldenring.wiki.gg/wiki/Rivers_of_Blood" }, { "title": "x", "url": "javascript:alert(1)" }],
    })
}

#[test]
fn the_answer_about_a_game_has_a_tab_for_each_thing_the_wikis_gave() {
    let card = card("game_knowledge", json!({ "action": "ask" }), researched());
    let titles = |card: &OwnCard| component(card, "tabs")["tabs"].as_array().map(|tabs| tabs.iter().map(|tab| tab["title"].as_str().unwrap().to_string()).collect::<Vec<_>>());
    assert_eq!(titles(&card).unwrap(), ["Resposta", "Mapa", "Imagens", "Detalhes"]);
    assert_eq!(component(&card, "map_note")["text"], "Lugares citados na página da wiki", "it is not said to be the place of the sword");
    assert_eq!(component(&card, "more_help")["action"]["event"]["context"]["helpLevel"], "solution");
    assert_eq!((component(&card, "on_map"), component(&card, "source1")), (&Value::Null, &Value::Null), "no map held back, no address that is not a page");
    assert_eq!(card.stays, Stays::UntilClosed);
}

#[test]
fn a_card_about_a_game_leaves_out_what_was_not_found() {
    let mut hint = researched();
    for name in ["steps", "tips", "weakTo", "facts", "pictures"] {
        hint[name] = json!([]);
    }
    hint["map"] = Value::Null;
    hint["mapHidden"] = json!(true);
    let hint = card("game_knowledge", json!({ "action": "ask" }), hint);
    assert_eq!(component(&hint, "tabs"), &Value::Null, "one tab alone is no choice");
    assert_eq!(component(&hint, "on_map")["action"]["event"]["context"]["action"], "map");
    let from_memory = json!({ "game": "Hades", "topic": "geral", "helpLevel": "tip", "guide": "Use o arco." });
    assert!(after_a_tool(&finished("game_knowledge", json!({ "action": "ask" }), from_memory), &t).is_none(), "nothing researched to show");
    let map = json!({ "game": "Elden Ring", "query": "", "map": researched()["map"], "pictures": [], "sources": [] });
    assert_eq!(component(&card("game_knowledge", json!({ "action": "map" }), map), "title")["text"], "### Elden Ring");
}

#[test]
fn the_longest_answer_in_the_widest_letters_still_fits_on_a_card() {
    let text = |chars: usize| "剣".repeat(chars);
    let mut full = researched();
    full["answer"] = json!(text(600));
    full["spoiler"] = json!(text(600));
    full["steps"] = json!(vec![text(220); 10]);
    full["tips"] = json!(vec![text(220); 4]);
    full["facts"] = json!((0..14).map(|_| json!({ "label": text(60), "value": text(80) })).collect::<Vec<_>>());
    let details = (0..24).map(|index| if index < 5 { text(240) } else { String::new() });
    full["map"]["markers"] = json!(details.map(|detail| json!({ "x": 12.345678901234, "y": 98.765432109876, "title": text(30), "detail": detail, "kind": text(10) })).collect::<Vec<_>>());
    card("game_knowledge", json!({ "action": "ask" }), full);
}
