//! A chronicle chapter and its limits, wherever it comes from: the LLM or the disk.

use serde::{Deserialize, Serialize};

pub(crate) const MAX_CHAPTERS: usize = 24;
pub(crate) const MAX_CHOICES: usize = 3;
pub(crate) const MAX_SCENE: usize = 2400;
pub(crate) const MAX_TITLE: usize = 120;
pub(crate) const MAX_CHOICE: usize = 120;
pub(crate) const MAX_SOURCE_CHARS: usize = 4000;
pub(crate) const MAX_SOURCE_MESSAGES: i64 = 12;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Choice {
    pub id: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Chapter {
    pub id: String,
    pub title: String,
    pub scene: String,
    pub choices: Vec<Choice>,
    pub source_session_id: String,
    #[serde(default)]
    pub source_title: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default)]
    pub chosen_choice_id: Option<String>,
    #[serde(default)]
    pub chosen_text: Option<String>,
    pub created_at: i64,
}

impl Chapter {
    pub(crate) fn new(
        draft: Draft,
        source_session_id: &str,
        source_title: &str,
        parent_id: Option<String>,
        now: i64,
    ) -> Self {
        let choices = draft
            .choices
            .into_iter()
            .take(MAX_CHOICES)
            .enumerate()
            .map(|(index, text)| Choice { id: format!("c{}", index + 1), text })
            .collect();
        Self {
            id: new_id(),
            title: draft.title,
            scene: draft.scene,
            choices,
            source_session_id: source_session_id.to_string(),
            source_title: source_title.to_string(),
            parent_id,
            chosen_choice_id: None,
            chosen_text: None,
            created_at: now,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Draft {
    pub title: String,
    pub scene: String,
    pub choices: Vec<String>,
}

fn new_id() -> String {
    format!("ch_{}", &uuid::Uuid::new_v4().simple().to_string()[..12])
}
