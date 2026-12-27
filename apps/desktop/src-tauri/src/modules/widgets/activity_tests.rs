use super::*;

fn t(key: &str) -> String {
    match key {
        "widgets.step.openApp" => "Abrindo {{target}}".into(),
        other => other.into(),
    }
}

fn event(id: &str, tool: &str, args: Value, phase: &str, result: Value) -> Value {
    json!({ "id": id, "tool": tool, "pluginId": "mika.desktop", "args": args, "phase": phase, "result": result })
}

fn launch(phase: &str, result: Value) -> Value {
    event("1", "desktop", json!({ "action": "launch", "target": "Calculadora" }), phase, result)
}

fn step(activity: &Activity) -> Value {
    activity.data(&t)["steps"][0].clone()
}

/// Asking for the calculator shows that it is opening, then that it opened.
#[test]
fn opening_an_app_goes_from_opening_to_done_on_the_same_line() {
    let mut activity = Activity::default();
    assert!(activity.observe(&launch("running", Value::Null), &t));
    assert_eq!(step(&activity)["title"], "Abrindo Calculadora");
    assert_eq!(step(&activity)["state"], "running");
    let now = Instant::now();
    let while_running = activity.expires_at(now);

    activity.observe(&launch("finished", json!({ "success": true })), &t);
    assert_eq!(step(&activity)["state"], "done");
    assert_eq!(activity.data(&t)["steps"].as_array().unwrap().len(), 1);
    assert!(activity.expires_at(now) < while_running, "it leaves soon after the end, and only much later if the end is never heard");
}

#[test]
fn each_way_of_not_finishing_is_told_apart() {
    for (result, state) in [
        (json!({ "success": false, "error": "user_denied" }), "denied"),
        (json!({ "success": false, "error": "cancelled" }), "cancelled"),
        (json!({ "success": false, "error": "x", "errorCode": "permission_denied" }), "noPermission"),
        (json!({ "success": false, "error": "not found" }), "failed"),
    ] {
        let mut activity = Activity::default();
        activity.observe(&launch("running", Value::Null), &t);
        activity.observe(&launch("finished", result), &t);
        assert_eq!(step(&activity)["state"], state);
    }
}

/// The card is on top of everything, a screen share included: what she types may be a password.
#[test]
fn the_text_she_types_never_shows() {
    let mut activity = Activity::default();
    activity.observe(&event("1", "computer", json!({ "action": "type_text", "text": "hunter2" }), "running", Value::Null), &t);
    assert!(!activity.data(&t).to_string().contains("hunter2"));
}

/// Her own bookkeeping is not something the owner asked for.
#[test]
fn memory_and_listings_open_no_card() {
    let mut activity = Activity::default();
    for (tool, args) in [("memory", json!({ "action": "save" })), ("desktop", json!({ "action": "window" })), ("computer", json!({ "action": "find", "name": "OK" }))] {
        assert!(!activity.observe(&event("1", tool, args, "running", Value::Null), &t));
    }
    assert_eq!(activity.data(&t)["steps"], json!([]));
}

#[test]
fn a_website_shows_its_host_and_an_mcp_tool_its_name() {
    let site = describe("desktop", "mika.desktop", &json!({ "action": "launch", "target": "https://www.youtube.com/watch?v=1" })).unwrap();
    assert_eq!((site.key, site.target.as_str()), ("openSite", "youtube.com"));
    let mail = describe("mcp_gmail_search_threads", crate::modules::mcp::register::MCP_PLUGIN_ID, &json!({})).unwrap();
    assert_eq!((mail.key, mail.target.as_str()), ("connector", "gmail search threads"));
}

#[test]
fn the_volume_bar_shows_the_level_after_the_change() {
    let mut activity = Activity::default();
    let args = json!({ "action": "volume", "direction": "down" });
    activity.observe(&event("1", "pc_control", args.clone(), "running", Value::Null), &t);
    assert_eq!(step(&activity)["level"], json!(-1.0), "nothing to draw before the system answers");
    activity.observe(&event("1", "pc_control", args, "finished", json!({ "success": true, "before": 50, "after": 40 })), &t);
    assert_eq!(step(&activity)["level"], json!(40.0));
}

/// A long sequence of clicks keeps the running one in sight.
#[test]
fn old_finished_steps_leave_before_a_running_one() {
    let mut activity = Activity::default();
    let app = |id: &str, phase: &str, result: Value| event(id, "desktop", json!({ "action": "launch", "target": id }), phase, result);
    activity.observe(&app("slow", "running", Value::Null), &t);
    for id in ["a", "b", "c", "d", "e"] {
        activity.observe(&app(id, "running", Value::Null), &t);
        activity.observe(&app(id, "finished", json!({ "success": true })), &t);
    }
    let data = activity.data(&t);
    let titles: Vec<&str> = data["steps"].as_array().unwrap().iter().filter_map(|s| s["title"].as_str()).collect();
    assert_eq!(titles, ["Abrindo slow", "Abrindo b", "Abrindo c", "Abrindo d", "Abrindo e"]);
}
