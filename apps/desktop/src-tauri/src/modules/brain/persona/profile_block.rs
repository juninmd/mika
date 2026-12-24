//! "## How The User Wants To Be Treated" — the stable profile the user dictated in conversation or
//! typed in the Memory panel: what to call them, pronouns, languages, tone (`user_profile` tool,
//! actions `set`/`set_personality`; `memory_console` action `set_user_name`; "pode me chamar de…"
//! in `post_turn::social_ingest`). It lives in the social store, not in `user.*`, so
//! [`super::user_context`] never saw it: "use she/her with me" was stored and then ignored.
//!
//! `timezone` is left out on purpose: `features::user::social_actions` mirrors it into
//! `user.timezone`, which already drives the clock and the profile block.

use crate::config::store::ConfigStore;
use crate::modules::memory::social::types::{PersonalityProfile, UserProfile};

use super::truncate_chars;

const FIELD_CHAR_CAP: usize = 80;
const FACT_CHAR_CAP: usize = 140;
/// Same budget as the long-term facts block; the newest ones are at the end of the stored list.
const MAX_FACTS: usize = 5;

pub(super) fn build_social_profile_block(store: &ConfigStore) -> String {
    let Some(social) = crate::modules::memory::social_reader() else { return String::new() };
    let profile = social.get_user_profile().unwrap_or_else(|error| {
        log::warn!("social profile left out of the prompt: {error}");
        None
    });
    let nickname = store.get("user.nickname").and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default();
    profile.map(|profile| format_profile_block(&profile, &nickname)).unwrap_or_default()
}

/// `None` for an absent or blank field — a stored `""` must not become an empty instruction.
fn clean(value: &Option<String>) -> Option<String> {
    let text = value.as_deref()?.trim();
    (!text.is_empty()).then(|| truncate_chars(text, FIELD_CHAR_CAP))
}

fn joined(values: &[String]) -> Option<String> {
    let kept: Vec<String> = values.iter().map(|v| v.trim()).filter(|v| !v.is_empty()).map(|v| truncate_chars(v, FIELD_CHAR_CAP)).collect();
    (!kept.is_empty()).then(|| kept.join(", "))
}

fn personality_lines(personality: &PersonalityProfile) -> Vec<String> {
    [
        ("How they like to be talked to", clean(&personality.communication_style)),
        ("Teasing they enjoy", clean(&personality.humor_tolerance)),
        ("Energy they like", clean(&personality.energy_level)),
        ("Top interests", joined(&personality.top_interests)),
    ]
    .into_iter()
    .filter_map(|(label, value)| value.map(|v| format!("- {label}: {v}")))
    .collect()
}

/// `nickname` is `user.nickname`, already in the profile block: the same name is not said twice.
fn format_profile_block(profile: &UserProfile, nickname: &str) -> String {
    let mut lines = Vec::new();
    if let Some(name) = clean(&profile.preferred_name).filter(|name| !name.eq_ignore_ascii_case(nickname.trim())) {
        lines.push(format!("- Call them: {name}"));
    }
    if let Some(pronouns) = clean(&profile.pronouns) {
        lines.push(format!("- Pronouns: {pronouns} (always use these when you refer to them)"));
    }
    if let Some(languages) = joined(&profile.languages) {
        lines.push(format!("- Languages they speak: {languages}"));
    }
    lines.extend(profile.personality.iter().flat_map(personality_lines));
    let newest = profile.facts.len().saturating_sub(MAX_FACTS);
    lines.extend(profile.facts[newest..].iter().map(|fact| format!("- {}", truncate_chars(fact, FACT_CHAR_CAP))));
    if lines.is_empty() {
        return String::new();
    }
    format!("\n\n## How The User Wants To Be Treated\n{}", lines.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn empty() -> UserProfile {
        UserProfile {
            id: "user".into(),
            preferred_name: None,
            pronouns: None,
            timezone: None,
            languages: vec![],
            facts: vec![],
            personality: None,
            updated_at: 1,
        }
    }

    #[test]
    fn what_the_user_asked_for_reaches_the_prompt() {
        let profile = UserProfile {
            preferred_name: Some("Bia".into()),
            pronouns: Some("ela/dela".into()),
            languages: vec!["português".into(), "inglês".into()],
            facts: vec!["trabalha de madrugada".into()],
            personality: Some(PersonalityProfile {
                communication_style: Some("direct".into()),
                humor_tolerance: Some("low".into()),
                energy_level: None,
                top_interests: vec!["Hollow Knight".into()],
            }),
            ..empty()
        };
        assert_eq!(
            format_profile_block(&profile, ""),
            "\n\n## How The User Wants To Be Treated\n- Call them: Bia\n- Pronouns: ela/dela (always use these when you refer to them)\n- Languages they speak: português, inglês\n- How they like to be talked to: direct\n- Teasing they enjoy: low\n- Top interests: Hollow Knight\n- trabalha de madrugada"
        );
    }

    #[test]
    fn a_forgotten_or_blank_profile_adds_nothing() {
        assert_eq!(format_profile_block(&empty(), ""), "");
        let blank = UserProfile { preferred_name: Some("  ".into()), pronouns: Some(String::new()), ..empty() };
        assert_eq!(format_profile_block(&blank, ""), "");
    }

    #[test]
    fn a_name_equal_to_the_settings_nickname_is_not_repeated() {
        let profile = UserProfile { preferred_name: Some("Bia".into()), ..empty() };
        assert_eq!(format_profile_block(&profile, " bia "), "");
        assert!(format_profile_block(&profile, "Beatriz").contains("- Call them: Bia"));
    }

    #[test]
    fn only_the_newest_facts_fit_the_budget() {
        let profile = UserProfile { facts: (1..=7).map(|i| format!("fato {i}")).collect(), ..empty() };
        let block = format_profile_block(&profile, "");
        assert_eq!(block.matches("- fato").count(), MAX_FACTS);
        assert!(block.contains("fato 7") && !block.contains("fato 2"), "{block}");
    }
}
