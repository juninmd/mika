#![cfg(test)]
use super::*;

#[test]
fn a_role_is_accepted_in_any_case_and_by_the_name_the_model_uses() {
    for (asked, role) in [("Button", "button"), (" LINK ", "hyperlink"), ("textbox", "edit"), ("label", "text")] {
        assert_eq!(canonical_role(asked), Some(role), "{asked}");
    }
    assert_eq!(canonical_role("spaceship"), None);
}

/// What `find` reports must be accepted back by `click_element` (smoke 2026-09-27: "botão").
#[test]
fn every_role_find_reports_is_accepted_back() {
    for role in ROLES {
        assert_eq!(canonical_role(role), Some(role));
    }
}

#[test]
fn refuses_type_text_only_when_the_focused_field_is_positively_a_password() {
    assert_eq!(refuse_if_password(Some(true)), Some("refused: the focused field is a password field"));
    assert_eq!(refuse_if_password(Some(false)), None);
    // Can't verify -> allow: the human approval gate already ran.
    assert_eq!(refuse_if_password(None), None);
}
