use serde_json::{json, Value};

use super::*;

fn schema(version: &str) -> String {
    format!("https://agent-plugins.org/schemas/{version}/plugin.schema.json")
}

fn with(version: &str, extra: Value) -> Vec<u8> {
    let mut doc = json!({ "$schema": schema(version), "name": "acme.tools" });
    doc.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    serde_json::to_vec(&doc).unwrap()
}

/// O mesmo arquivo lido pelas duas versões: os campos da 1.1 só existem quando ela é declarada.
#[test]
fn the_declared_version_decides_which_fields_exist() {
    let extra = json!({ "displayName": "Acme Tools", "privacyPolicyUrl": "https://acme.dev/p" });
    let (modern, issues) = parse(&with("1.1.0", extra.clone())).unwrap();
    assert_eq!((modern.title(), modern.privacy_policy_url.as_deref()), ("Acme Tools", Some("https://acme.dev/p")));
    assert!(issues.is_empty());

    let (legacy, issues) = parse(&with("1.0.0", extra)).unwrap();
    assert_eq!((legacy.title(), legacy.privacy_policy_url.as_deref()), ("acme.tools", None));
    assert_eq!(issues.iter().filter_map(|i| i.item.as_deref()).collect::<Vec<_>>(), ["displayName", "privacyPolicyUrl"]);
}

#[test]
fn unsupported_or_missing_version_is_refused_instead_of_guessed() {
    for doc in [json!({ "name": "a" }), json!({ "$schema": schema("2.0.0"), "name": "a" }), json!({ "$schema": 1, "name": "a" })] {
        assert!(parse(&serde_json::to_vec(&doc).unwrap()).is_err(), "{doc}");
    }
}

#[test]
fn only_unknown_top_level_fields_are_forgiven() {
    let (_, issues) = parse(&with("1.1.0", json!({ "tools": [] }))).unwrap();
    assert_eq!(issues[0].item.as_deref(), Some("tools"));
    for bad in [
        json!({ "version": 1 }),
        json!({ "author": { "name": "x", "twitter": "@x" } }),
        json!({ "author": "x" }),
        json!({ "keywords": ["a", 1] }),
        json!({ "extensions": { "com.x": 1 } }),
        json!({ "displayName": 7 }),
    ] {
        assert!(parse(&with("1.1.0", bad.clone())).is_err(), "{bad}");
    }
}

/// Diferença entre as versões que a spec registra: `extensions` malformado só é fatal na 1.1.0.
#[test]
fn malformed_extensions_are_fatal_only_in_1_1() {
    let extra = json!({ "extensions": "x" });
    assert!(parse(&with("1.1.0", extra.clone())).is_err());
    assert_eq!(parse(&with("1.0.0", extra)).unwrap().1.len(), 1);
    assert!(parse(&with("1.0.0", json!({ "extensions": { "com.x": 1 } }))).unwrap().1.is_empty(), "namespace alheio não é validado");
}

/// O nome vira pasta e prefixo de servidor: nada que escape disso passa.
#[test]
fn names_follow_the_spec_and_never_become_a_path() {
    for ok in ["my-plugin", "acme.tools", "lint3r", "a"] {
        assert!(is_valid_name(ok), "{ok}");
    }
    let long = "a".repeat(65);
    for bad in ["", "My-Plugin", "-start", "end-", "has--double", "too.many..dots", "..", "a/b", "a\\b", "ção", &long] {
        assert!(!is_valid_name(bad), "{bad}");
    }
}
