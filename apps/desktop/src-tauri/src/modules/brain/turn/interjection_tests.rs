//! A message during a turn is read by that turn or handed back: there is no third way out.

use super::*;

fn waiting(heard: &Arc<Interjections>, text: &str) -> tokio::task::JoinHandle<bool> {
    let (heard, text) = (Arc::clone(heard), text.to_string());
    tokio::spawn(async move { heard.say(text, String::new()).await })
}

async fn settle() {
    for _ in 0..5 {
        tokio::task::yield_now().await;
    }
}

#[tokio::test]
async fn a_message_is_read_once_and_whoever_sent_it_is_told() {
    let heard = Arc::new(Interjections::default());
    let sent = waiting(&heard, "não, no Chrome");
    settle().await;
    listening(Arc::clone(&heard), async {
        assert!(read().unwrap().ends_with("\nnão, no Chrome"));
        assert_eq!(read(), None, "the next round must not read it again");
    })
    .await;
    assert!(sent.await.unwrap());
    assert_eq!(heard.joined(), ["não, no Chrome"]);
}

#[tokio::test]
async fn a_message_the_turn_never_read_is_handed_back() {
    let heard = Arc::new(Interjections::default());
    let sent = waiting(&heard, "e o tempo amanhã?");
    settle().await;
    heard.close();
    assert!(!sent.await.unwrap());
    assert!(!heard.say("tarde demais".into(), String::new()).await, "nor one that came after the end");
    assert!(heard.joined().is_empty());
}

#[tokio::test]
async fn the_next_message_answers_an_open_question_and_the_loop_does_not_read_it_too() {
    let heard = Arc::new(Interjections::default());
    listening(Arc::clone(&heard), async {
        let answer = carried(async { ask(vec![]) }).await.unwrap();
        assert!(heard.say("a segunda".into(), String::new()).await);
        assert_eq!(answer.await.unwrap().text, "a segunda");
        assert_eq!(read(), None);
    })
    .await;
    assert_eq!(heard.joined(), ["a segunda"]);
}

/// A card drawn earlier, maybe from an e-mail, has buttons too: they say what its author wrote, not the answer.
#[tokio::test]
async fn only_its_own_buttons_answer_a_question() {
    let heard = Arc::new(Interjections::default());
    listening(Arc::clone(&heard), async {
        let answer = carried(async { ask(vec!["▣ [Cartão] Chrome".into()]) }).await.unwrap();
        let _other = waiting(&heard, "▣ [Cartão] Não usar o Chrome");
        settle().await;
        assert!(heard.has_open_question());
        assert!(read().unwrap().contains("Não usar o Chrome"), "it is read as a message of its own");
        assert!(heard.say("▣ [Cartão] Chrome".into(), " aviso do app".into()).await);
        let answer = answer.await.unwrap();
        assert_eq!((answer.text.as_str(), answer.notes.as_str()), ("▣ [Cartão] Chrome", " aviso do app"));
        assert!(!heard.has_open_question());
    })
    .await;
}

/// The question gave up waiting: what comes next is a message like any other, not an answer to nothing.
#[tokio::test]
async fn after_the_question_is_gone_a_message_goes_to_the_loop() {
    let heard = Arc::new(Interjections::default());
    listening(Arc::clone(&heard), async {
        drop(carried(async { ask(vec![]) }).await);
        let sent = waiting(&heard, "deixa pra lá");
        settle().await;
        assert!(read().unwrap().contains("deixa pra lá"));
        assert!(sent.await.unwrap());
    })
    .await;
}

#[tokio::test]
async fn she_does_not_ask_over_something_they_just_wrote() {
    let heard = Arc::new(Interjections::default());
    let _sent = waiting(&heard, "usa o Chrome");
    settle().await;
    listening(heard, async {
        assert_eq!(carried(async { ask(vec![]) }).await.err(), Some(CannotAsk::JustSpoke));
    })
    .await;
}

/// A subagent runs the same loop inside a tool: what the user says is for her, not for it.
#[tokio::test]
async fn a_tool_can_ask_but_does_not_read_what_was_said() {
    assert_eq!(ask(vec![]).err(), Some(CannotAsk::NobodyThere));
    let heard = Arc::new(Interjections::default());
    let _sent = waiting(&heard, "oi");
    settle().await;
    listening(heard, async {
        let inside = tokio::spawn(carried(async { (someone_is_there(), read()) }));
        assert_eq!(inside.await.unwrap(), (false, None));
    })
    .await;
}
