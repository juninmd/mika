use super::*;
use crate::modules::features::minecraft::scratch::Scratch;

/// A program that speaks the protocol of the player, short enough to read here.
async fn started(source: &str) -> (PlayerProcess, mpsc::UnboundedReceiver<PlayerEvent>, Scratch) {
    let dir = Scratch::new();
    let script = dir.path().join("player.cjs");
    std::fs::write(&script, source).unwrap();
    let (node, _) = node().await.expect("these tests need Node, like the rest of the repository");
    let (tell, events) = mpsc::unbounded_channel();
    (PlayerProcess::start(&node, &script, tell).unwrap(), events, dir)
}

const LIMIT: Duration = Duration::from_secs(20);

#[tokio::test]
async fn answers_find_their_question_even_out_of_order_and_among_events() {
    let (player, mut events, _dir) = started(
        "let held; require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
            const ask = JSON.parse(line)
            const say = (value) => console.log(JSON.stringify(value))
            if (ask.command === 'first') { held = ask; return }
            console.log('a library talking to itself')
            say({ event: 'died', detail: 'she was busy' })
            say({ id: ask.id, ok: false, code: 'needs_tool', error: 'no pickaxe' })
            say({ id: held.id, ok: true, data: { got: held.args.count } })
        })",
    )
    .await;
    let both = async { tokio::join!(player.ask("first", json!({ "count": 3 }), LIMIT), player.ask("second", json!({}), LIMIT)) };
    let (first, second) = both.await;
    assert_eq!(first.unwrap()["got"], 3);
    assert_eq!(second.unwrap_err(), Failure::new("needs_tool", "no pickaxe"));
    assert_eq!(events.recv().await, Some(PlayerEvent::Died { detail: "she was busy".into() }));
}

/// A crash in the middle of a request must not leave the turn of the conversation waiting.
#[tokio::test]
async fn a_program_that_dies_answers_whoever_was_waiting() {
    let (player, mut events, _dir) = started("process.stdin.once('data', () => process.exit(3))").await;
    let asked = std::time::Instant::now();
    assert_eq!(player.ask("status", json!({}), LIMIT).await.unwrap_err().code, "player_stopped");
    assert!(asked.elapsed() < LIMIT, "it waited for the limit");
    assert_eq!(events.recv().await, None);
    assert_eq!(player.ask("status", json!({}), LIMIT).await.unwrap_err().code, "player_stopped", "and so does the next one");
}

#[test]
fn an_old_node_is_told_from_a_new_one() {
    assert_eq!((major("v26.15.0"), major("v9.1.0"), major("oops")), (Some(26), Some(9), None));
}
