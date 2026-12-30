//! The PDFs of the conversation, for the chat turn that is about to run. `chat::documents` reads the files
//! and picks what bears on the question; the prompt composition reads it here, also when the turn starts
//! again on the backup provider.

use std::future::Future;

tokio::task_local! {
    static DOCUMENTS: Option<String>;
}

/// Said in the place of a file that the model refused for its size: without it she would answer by guessing.
pub(super) const DID_NOT_FIT: &str = "(The PDF of this conversation did not fit this model. Say so to the user and do not guess what it says.)";

pub(crate) async fn with_documents<F: Future>(documents: Option<String>, turn: F) -> F::Output {
    DOCUMENTS.scope(documents, turn).await
}

pub(super) fn prompt_block() -> Option<String> {
    DOCUMENTS.try_with(Clone::clone).ok().flatten()
}
