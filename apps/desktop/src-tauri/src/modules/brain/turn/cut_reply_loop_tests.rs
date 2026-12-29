//! A reply that stops in the middle of a sentence, through the whole turn.

use super::*;

const START: &str = "São dois jogos: Celeste e";
const REST: &str = "Celeste e Hades.";

async fn answer(model: &FakeModel, observer: &CollectingObserver) -> Result<TurnResult, TurnError> {
    let (_handle, signal) = TurnAbortHandle::new();
    let turn = run_turn(model.model(), "system".into(), vec![], "quais?", vec![], 6, None, None, None, signal, observer);
    interjection::listening(Default::default(), plugin_stop::allow(turn)).await
}

fn shown(observer: &CollectingObserver) -> String {
    observer.events().iter().filter_map(|event| if let TurnEvent::TextChunk(text) = event { Some(text.as_str()) } else { None }).collect()
}

#[tokio::test]
async fn a_reply_that_ran_out_of_tokens_is_finished() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text(START), FakeChunk::OutOfTokens], vec![FakeChunk::Text(REST)]]);
    let observer = CollectingObserver::new();
    assert_eq!(answer(&model, &observer).await.unwrap().text, "São dois jogos: Celeste e Hades.");
    assert_eq!(shown(&observer).trim_end(), "São dois jogos: Celeste e Hades.", "the screen and the voice get the same text");
    assert!(model.requests.lock().unwrap()[1].contains("It stopped at: São dois jogos: Celeste e"));
}

/// It used to end in an error, with half a sentence on the screen.
#[tokio::test(start_paused = true)]
async fn a_connection_that_drops_in_the_middle_does_not_end_the_reply() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text(START), FakeChunk::Fail(ProviderError::Truncated)], vec![FakeChunk::Text(REST)]]);
    let observer = CollectingObserver::new();
    assert_eq!(answer(&model, &observer).await.unwrap().text, "São dois jogos: Celeste e Hades.");
}

#[tokio::test(start_paused = true)]
async fn a_connection_that_does_not_come_back_is_still_an_error() {
    let drop = || vec![FakeChunk::Text(START), FakeChunk::Fail(ProviderError::Truncated)];
    let model = FakeModel::new(vec![drop(), drop(), drop(), drop()]);
    let result = answer(&model, &CollectingObserver::new()).await;
    assert!(matches!(result, Err(TurnError::Provider(_))), "she already spoke: another provider would say it all again");
    assert_eq!(model.call_count(), 3);
}

/// Without the rest, half an answer is better than an error.
#[tokio::test]
async fn an_endless_reply_stops_after_two_more_pieces() {
    let piece = |text| vec![FakeChunk::Text(text), FakeChunk::OutOfTokens];
    let model = FakeModel::new(vec![piece("Um,"), piece("dois,"), piece("três,"), piece("quatro,")]);
    assert_eq!(answer(&model, &CollectingObserver::new()).await.unwrap().text, "Um, dois, três,");
    assert_eq!(model.call_count(), 3);
}

/// A bad request says the same thing every time.
#[tokio::test]
async fn an_error_that_waiting_does_not_fix_is_not_tried_again() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text(START), FakeChunk::Fail(ProviderError::Provider("recusado".into()))]]);
    assert!(answer(&model, &CollectingObserver::new()).await.is_err());
    assert_eq!(model.call_count(), 1);
}

/// Some models think out loud when they are given a notice; she must not say that in the middle of a sentence.
#[tokio::test]
async fn what_the_model_thinks_on_the_way_is_not_said() {
    let thought = FakeChunk::Text("<|THINKING|> [thinking] O usuário quer que eu continue.\n\n");
    let model = FakeModel::new(vec![vec![FakeChunk::Text(START), FakeChunk::OutOfTokens], vec![thought, FakeChunk::Text(REST)]]);
    assert_eq!(answer(&model, &CollectingObserver::new()).await.unwrap().text, "São dois jogos: Celeste e Hades.");
    let only = vec![FakeChunk::Text("<|THINKING|> [thinking] O usuário quer que eu continue.")];
    let model = FakeModel::new(vec![vec![FakeChunk::Text(START), FakeChunk::OutOfTokens], only]);
    assert_eq!(answer(&model, &CollectingObserver::new()).await.unwrap().text, START);
}
