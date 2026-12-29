use super::super::validation::validate_args;
use super::*;

fn typed_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "count": { "type": "integer" },
            "ratio": { "type": "number" },
            "loud": { "type": "boolean" },
            "tags": { "type": "array" },
            "name": { "type": "string" }
        }
    })
}

/// Small models emit no-arg calls as `null`, `""` or a JSON string instead of `{}`.
#[test]
fn empty_and_stringified_arguments_become_an_object() {
    let schema = typed_schema();
    assert_eq!(coerce_args(&schema, json!(null)), json!({}));
    assert_eq!(coerce_args(&schema, json!("")), json!({}));
    assert_eq!(coerce_args(&schema, json!("{\"name\":\"a\"}")), json!({ "name": "a" }));
    assert_eq!(coerce_args(&schema, json!("not json")), json!("not json"));
}

#[test]
fn scalars_get_the_type_the_schema_declares() {
    let args = json!({ "count": "3", "ratio": "0.5", "loud": "true", "tags": "[\"a\"]", "name": 7 });
    assert_eq!(coerce_args(&typed_schema(), args), json!({ "count": 3, "ratio": 0.5, "loud": true, "tags": ["a"], "name": "7" }));
}

#[test]
fn what_cannot_be_converted_is_left_for_the_validator_to_reject() {
    let args = json!({ "count": "três", "loud": "talvez", "name": { "x": 1 }, "extra": "1" });
    assert_eq!(coerce_args(&typed_schema(), args.clone()), args);
    assert!(validate_args(&typed_schema(), &coerce_args(&typed_schema(), args)).is_err());
}

fn nested_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "action": { "type": "string", "enum": ["open", "search_web"] },
            "steps": { "type": "array", "items": { "type": "object", "properties": { "minutes": { "type": "integer" } } } },
            "tags": { "type": "array", "items": { "type": "string" } },
            "limit": { "type": ["integer", "null"] },
            "when": { "$ref": "#/$defs/When" },
            "until": { "anyOf": [{ "$ref": "#/$defs/When" }, { "type": "null" }] },
            "links": { "type": "object", "additionalProperties": { "type": "integer" } }
        },
        "required": ["action"],
        "additionalProperties": false,
        "$defs": { "When": { "type": "object", "properties": { "hour": { "type": "integer" } } } }
    })
}

fn repaired(args: Value) -> Value {
    coerce_args(&nested_schema(), args)
}

#[test]
fn the_same_repairs_reach_the_values_inside() {
    let args = json!({ "steps": [{ "minutes": "5" }], "limit": "3", "when": "{\"hour\": \"9\"}", "until": { "hour": "10" }, "links": { "a": "1" } });
    assert_eq!(repaired(args), json!({ "steps": [{ "minutes": 5 }], "limit": 3, "when": { "hour": 9 }, "until": { "hour": 10 }, "links": { "a": 1 } }));
}

#[test]
fn one_item_becomes_a_list_only_when_it_fits_in_it() {
    assert_eq!(repaired(json!({ "tags": "rpg", "steps": { "minutes": 5 } })), json!({ "tags": ["rpg"], "steps": [{ "minutes": 5 }] }));
    assert_eq!(repaired(json!({ "steps": "cinco" })), json!({ "steps": "cinco" }));
    for several in ["rpg, fps", "['rpg', 'fps']", "[\"rpg\", ", "rpg\nfps"] {
        assert_eq!(repaired(json!({ "tags": several })), json!({ "tags": several }), "not one item called that");
    }
    let options = json!({ "type": "object", "properties": { "fields": { "type": "array", "items": { "type": "string", "enum": ["name", "city"] } } } });
    assert_eq!(coerce_args(&options, json!({ "fields": "Name" })), json!({ "fields": ["name"] }));
    assert_eq!(coerce_args(&options, json!({ "fields": "age" })), json!({ "fields": "age" }));
}

#[test]
fn null_means_not_given_only_where_the_field_may_be_left_out() {
    assert_eq!(repaired(json!({ "tags": null })), json!({}));
    let kept = json!({ "action": null, "limit": null, "until": null });
    assert_eq!(repaired(kept.clone()), kept, "required, or null is a value of its own");
}

#[test]
fn an_option_written_another_way_is_that_option() {
    assert_eq!(repaired(json!({ "action": " Search web" })), json!({ "action": "search_web" }));
    assert_eq!(repaired(json!({ "action": "close" })), json!({ "action": "close" }), "never the nearest one");
}

/// Dropping it would run the action without what the model asked for.
#[test]
fn an_unknown_field_still_goes_back_to_the_model() {
    let args = repaired(json!({ "action": "open", "delay": 10 }));
    assert!(validate_args(&nested_schema(), &args).unwrap_err().contains("unknown field \"delay\""));
}

/// The approval reads the repaired call and the tool repairs it again: both must see the same one.
#[test]
fn repairing_twice_changes_nothing() {
    let once = repaired(json!({ "action": "OPEN", "tags": "rpg", "limit": "3", "when": null, "steps": "[{\"minutes\": \"5\"}]" }));
    assert_eq!(repaired(once.clone()), once);
}
