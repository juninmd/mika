//! What the tools of the previous replies returned, for the chat turn that is about to run. `chat` owns
//! the conversation and hands the text over ([`with_results`]); the prompt composition reads it, also
//! when the turn starts again on the backup provider.

use std::future::Future;

use crate::modules::brain::tools::prompts;

tokio::task_local! {
    static RESULTS: Option<String>;
}

pub(crate) async fn with_results<F: Future>(results: Option<String>, turn: F) -> F::Output {
    RESULTS.scope(results, turn).await
}

pub(super) fn prompt_block() -> Option<String> {
    let results = RESULTS.try_with(Clone::clone).ok().flatten()?;
    Some(prompts::render(prompts::RECENT_TOOL_RESULTS, &[("results", &results)]))
}
