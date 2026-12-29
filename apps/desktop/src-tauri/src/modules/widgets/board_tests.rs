use super::*;

fn surface(id: &str, kind: Kind) -> Surface {
    Surface { id: id.into(), kind, components: json!([{ "id": "root", "component": "Text", "text": id }]), data: json!({}), stay: Stay::Open, held_until: None, pinned: false, source: None, presses: Vec::new() }
}

fn deleted(messages: &[Value]) -> Vec<&str> {
    messages.iter().filter_map(|m| m["deleteSurface"]["surfaceId"].as_str()).collect()
}

/// The specification makes a `createSurface` on a live id an INTEGRITY_ERROR.
#[test]
fn showing_a_card_again_deletes_the_live_one_first() {
    let mut board = Board::default();
    board.put(surface("inbox", Kind::Widget));
    let messages = board.put(surface("inbox", Kind::Widget));
    assert_eq!(deleted(&messages), ["inbox"]);
    assert_eq!(messages[1]["createSurface"]["surfaceId"], "inbox");
    assert_eq!(board.snapshot().len(), 1);
}

#[test]
fn the_oldest_card_leaves_and_what_she_is_doing_stays() {
    let mut board = Board::default();
    board.put(surface("activity", Kind::Activity));
    for id in ["a", "b", "c"] {
        assert!(deleted(&board.put(surface(id, Kind::Widget))).is_empty());
    }
    for (id, kind) in [("steps", Kind::Steps), ("question", Kind::Question)] {
        assert!(deleted(&board.put(surface(id, kind))).is_empty(), "{id} pushed a card of the owner out");
    }
    assert_eq!(deleted(&board.put(surface("d", Kind::Draft))), ["a"]);
    assert!(board.kind("activity").is_some());
}

/// By age alone, a server that sends card after card would take away a message the owner is writing.
#[test]
fn cards_of_a_server_leave_first_and_never_take_a_draft_away() {
    let mut board = Board::default();
    board.put(surface("draft", Kind::Draft));
    board.put(surface("inbox", Kind::Widget));
    board.put(surface("a", Kind::Connector));
    assert_eq!(deleted(&board.put(surface("b", Kind::Connector))), ["a"]);
    assert_eq!(deleted(&board.put(surface("email", Kind::Draft))), ["b"]);
    assert_eq!(deleted(&board.put(surface("c", Kind::Connector))), ["inbox"]);
    board.put(surface("whatsapp", Kind::Draft));
    assert_eq!(deleted(&board.put(surface("d", Kind::Connector))), ["d"], "three drafts leave no room for it");
}

/// Three sums in a row must not cost the owner the message being written, nor the button that stops an agent.
#[test]
fn a_card_for_a_glance_never_takes_away_one_that_waits_for_the_owner() {
    let glance = |id: &str| Surface { stay: Stay::leaving(Instant::now(), Duration::from_secs(30)), ..surface(id, Kind::Own) };
    let mut board = Board::default();
    board.put(surface("draft", Kind::Draft));
    board.put(surface("agent", Kind::Own));
    board.put(glance("sum"));
    assert_eq!(deleted(&board.put(glance("search"))), ["sum"]);
    assert_eq!(deleted(&board.put(surface("reminder", Kind::Own))), ["search"]);
    assert_eq!(deleted(&board.put(glance("steam"))), ["steam"], "no room for it");
    assert_eq!(deleted(&board.put(surface("memory", Kind::Own))), ["agent"], "among those that wait, the oldest");
    assert!(board.get("draft").is_some());
}

#[test]
fn only_what_is_due_expires() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(Surface { stay: Stay::Silent(now + Duration::from_secs(5)), ..surface("activity", Kind::Activity) });
    board.put(surface("inbox", Kind::Widget));
    assert!(board.expire(now).is_empty());
    assert_eq!(deleted(&board.expire(now + Duration::from_secs(5))), ["activity"]);
    assert!(!board.is_empty());
}

#[test]
fn a_card_being_read_waits_and_then_gets_its_whole_time_again() {
    let now = Instant::now();
    let after = |seconds| now + Duration::from_secs(seconds);
    let mut board = Board::default();
    board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(6)), ..surface("quote", Kind::Widget) });
    assert_eq!(board.leaving(after(4)), json!({ "quote": { "left": 2000, "total": 6000, "held": false } }));

    board.hold("quote", true, after(5));
    assert!(board.expire(after(60)).is_empty());
    assert_eq!(board.leaving(after(60))["quote"]["held"], true);
    assert_eq!(board.leaving(after(3600))["quote"]["held"], false, "past the longest hold it is on its way out");

    board.hold("quote", false, after(60));
    assert!(board.expire(after(65)).is_empty());
    assert_eq!(deleted(&board.expire(after(66))), ["quote"]);
}

/// The pointer rests on "what she is doing" while the steps change and the last one ends.
#[test]
fn news_on_a_card_being_read_do_not_let_go_of_it() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(Surface { stay: Stay::Silent(now), ..surface("activity", Kind::Activity) });
    board.hold("activity", true, now);
    board.set_data("activity", json!({}), Stay::leaving(now, Duration::from_secs(6)));
    board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(6)), ..surface("activity", Kind::Activity) });
    assert!(board.expire(now + Duration::from_secs(60)).is_empty());
    // The window may have gone away under the pointer without a word.
    assert_eq!(deleted(&board.expire(now + LONGEST_HOLD)), ["activity"]);
}

#[test]
fn a_plan_left_open_leaves_when_the_turn_ends_and_a_finished_one_keeps_its_time() {
    let now = Instant::now();
    let after = |seconds| now + Duration::from_secs(seconds);
    let mut board = Board::default();
    board.put(Surface { stay: Stay::Silent(after(600)), ..surface("steps", Kind::Steps) });
    assert_eq!(board.let_go("steps", Stay::leaving(now, Duration::from_secs(8))).len(), 1);
    assert!(board.let_go("steps", Stay::leaving(after(5), Duration::from_secs(8))).is_empty());
    assert_eq!(deleted(&board.expire(after(8))), ["steps"]);
}

/// She stops waiting at the end of the bar: a card held under the pointer would take an answer nobody reads.
#[test]
fn a_question_leaves_on_time_even_under_the_pointer() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(9)), ..surface("question", Kind::Question) });
    board.hold("question", true, now);
    assert_eq!(deleted(&board.expire(now + Duration::from_secs(9))), ["question"]);
}

/// A bar on a card that stays, or whose action is still running, would announce something false.
#[test]
fn only_a_card_that_leaves_by_itself_counts_down() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(surface("inbox", Kind::Widget));
    board.put(Surface { stay: Stay::Silent(now), ..surface("activity", Kind::Activity) });
    assert_eq!(board.leaving(now), json!({}));
}

/// The status of a draft changes while the owner may have edited the text in it.
#[test]
fn writing_one_key_does_not_send_the_others() {
    let mut board = Board::default();
    board.put(Surface { data: json!({ "body": "oi", "status": "" }), ..surface("draft", Kind::Draft) });
    let messages = board.set_key("draft", "status", json!("ok"));
    assert_eq!(messages, [protocol::update_data("draft", "/status", &json!("ok"))]);
}

#[test]
fn a_pinned_card_does_not_expire_or_count_down() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(5)), ..surface("quote", Kind::Widget) });
    assert!(board.pin("quote", true));
    assert_eq!(board.pinned(), vec!["quote".to_string()]);
    assert_eq!(board.leaving(now + Duration::from_secs(1)), json!({}));
    assert!(board.next_expiry().is_none());
    assert!(board.expire(now + Duration::from_secs(60)).is_empty());
    assert!(board.get("quote").is_some());
    assert!(!board.pin("missing", true));
}

#[test]
fn unpinning_gives_the_card_its_whole_time_again() {
    let now = Instant::now();
    let mut board = Board::default();
    board.put(Surface { stay: Stay::leaving(now, Duration::from_secs(5)), ..surface("quote", Kind::Widget) });
    board.pin("quote", true);
    let before = Instant::now();
    board.pin("quote", false);
    let after = Instant::now();
    let leaving = board.leaving(after);
    let left = leaving["quote"]["left"].as_u64().unwrap_or(0);
    let elapsed = after.duration_since(before).as_millis() as u64;
    assert!(left >= 5_000u64.saturating_sub(elapsed + 10) && left <= 5_000, "{leaving}");
    assert_eq!(leaving["quote"]["total"].as_u64(), Some(5_000));
    let left = Duration::from_millis(left);
    assert!(board.expire(after + left.saturating_sub(Duration::from_millis(50))).is_empty());
    assert_eq!(deleted(&board.expire(after + left + Duration::from_millis(50))), ["quote"]);
}

#[test]
fn a_pinned_card_is_never_evicted_by_new_cards() {
    let mut board = Board::default();
    board.put(surface("pinned", Kind::Widget));
    board.pin("pinned", true);
    for id in ["a", "b", "c"] {
        board.put(surface(id, Kind::Widget));
    }
    assert!(board.get("pinned").is_some_and(|s| s.pinned));
    assert_eq!(board.pinned(), vec!["pinned".to_string()]);
    assert_eq!(board.snapshot().len(), MAX_WIDGETS);

    let mut all_pinned = Board::default();
    for id in ["p1", "p2", "p3"] {
        all_pinned.put(surface(id, Kind::Widget));
        all_pinned.pin(id, true);
    }
    let messages = all_pinned.put(surface("new", Kind::Widget));
    assert_eq!(deleted(&messages), ["new"], "no pinned card leaves for a new one");
    assert_eq!(all_pinned.pinned(), vec!["p1".to_string(), "p2".to_string(), "p3".to_string()]);
    assert!(all_pinned.get("new").is_none());
}

#[test]
fn updating_a_pinned_card_keeps_the_pin() {
    let mut board = Board::default();
    board.put(surface("quote", Kind::Widget));
    board.pin("quote", true);
    board.put(surface("quote", Kind::Widget));
    assert!(board.get("quote").is_some_and(|s| s.pinned));
    assert_eq!(board.pinned(), vec!["quote".to_string()]);
}
