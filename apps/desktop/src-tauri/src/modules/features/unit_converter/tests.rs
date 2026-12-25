use serde_json::json;

use crate::modules::tools::ToolHandler;

use super::table::{self, Dimension};
use super::units::{convert, ConvertError};
use super::{register_tools, tool};

fn assert_close(actual: f64, expected: f64, tolerance: f64) {
    assert!(
        (actual - expected).abs() <= tolerance,
        "expected {expected}, got {actual}"
    );
}

#[test]
fn converts_every_dimension_through_its_base_unit() {
    let cases = [
        (10.0, "km", "mi", Dimension::Length, 6.213_711_922_373_394),
        (1.0, "lb", "g", Dimension::Mass, 453.592_37),
        (1.0, "gal", "l", Dimension::Volume, 3.785_411_784),
        (2.0, "h", "min", Dimension::Time, 120.0),
        (
            100.0,
            "km/h",
            "mph",
            Dimension::Speed,
            62.137_119_223_733_94,
        ),
        (1.0, "ha", "m2", Dimension::Area, 10_000.0),
        (1.0, "gib", "mib", Dimension::Data, 1024.0),
        (1.0, "kcal", "kj", Dimension::Energy, 4.184),
    ];
    for (value, from, to, dimension, expected) in cases {
        let conversion = convert(value, from, to).expect("valid conversion");
        assert_eq!(conversion.dimension, dimension);
        assert_close(conversion.result, expected, expected.abs() * 1e-12 + 1e-12);
    }
}

#[test]
fn temperature_uses_affine_formulas() {
    assert_close(convert(100.0, "c", "f").unwrap().result, 212.0, 1e-9);
    assert_close(convert(32.0, "f", "c").unwrap().result, 0.0, 1e-9);
    assert_close(convert(-40.0, "c", "f").unwrap().result, -40.0, 1e-9);
    assert_close(convert(0.0, "c", "k").unwrap().result, 273.15, 1e-9);
    assert_close(convert(0.0, "k", "c").unwrap().result, -273.15, 1e-9);
    assert_close(convert(212.0, "f", "k").unwrap().result, 373.15, 1e-9);
}

#[test]
fn aliases_accept_case_spacing_accents_and_symbols() {
    assert_eq!(table::find(" KM ").map(|unit| unit.id), Some("km"));
    assert_eq!(table::find("°C").map(|unit| unit.id), Some("c"));
    assert_eq!(table::find("quilômetros").map(|unit| unit.id), Some("km"));
    assert_eq!(table::find("sq m").map(|unit| unit.id), Some("m2"));
    assert_eq!(table::find("m²").map(|unit| unit.id), Some("m2"));
    assert_eq!(table::find("km / h").map(|unit| unit.id), Some("km/h"));
    assert_eq!(table::find("MIB").map(|unit| unit.id), Some("mib"));
    assert_eq!(table::find("fl oz").map(|unit| unit.id), Some("floz"));
    assert_eq!(table::find("lightyear").map(|unit| unit.id), None);
    assert_eq!(table::find("   ").map(|unit| unit.id), None);
}

#[test]
fn unknown_incompatible_and_invalid_values_return_named_errors() {
    assert!(matches!(
        convert(1.0, "parsec", "m"),
        Err(ConvertError::UnknownUnit(ref unit)) if unit == "parsec"
    ));
    let incompatible = convert(1.0, "c", "m").unwrap_err();
    assert!(matches!(incompatible, ConvertError::Incompatible { .. }));
    assert!(incompatible.to_string().contains("temperature"));
    assert!(incompatible.to_string().contains("length"));
    assert_eq!(convert(f64::NAN, "m", "km"), Err(ConvertError::NonFinite));
    assert_eq!(
        convert(f64::INFINITY, "m", "km"),
        Err(ConvertError::NonFinite)
    );
    assert_eq!(convert(f64::MAX, "mi", "mm"), Err(ConvertError::Overflow));
}

#[test]
fn catalog_lists_every_dimension_with_units() {
    for dimension in Dimension::ALL {
        let ids = table::ids_for(dimension);
        assert!(!ids.is_empty(), "{} has no units", dimension.label());
    }
}

#[test]
fn definition_is_a_core_tool_that_never_asks_for_permission() {
    let def = tool::definition();
    assert_eq!(def.name, "unit_converter");
    assert_eq!(def.plugin_id, "core");
    assert!(!def.requires_window);
    assert_eq!(
        def.input_schema["properties"]["action"]["enum"],
        json!(["convert", "list"])
    );
    let description = def.description.unwrap();
    assert!(
        description.contains("never ask for permission in text"),
        "{description}"
    );
}

#[tokio::test]
async fn registered_tool_converts_and_lists_through_the_registry() {
    register_tools();
    let registry = crate::modules::tools::registry();
    assert!(!registry.is_destructive_tool("unit_converter"));

    for (value, from, to, expected) in [
        (10.0, "km", "mi", "6.213711922373"),
        (100.0, "°C", "°F", "212"),
        (1.0, "gib", "mib", "1024"),
        (2.0, "h", "min", "120"),
    ] {
        let result = registry
            .execute(
                "unit_converter",
                json!({ "action": "convert", "value": value, "from": from, "to": to }),
            )
            .await
            .unwrap();
        assert_eq!(result["success"], json!(true));
        assert_eq!(result["data"]["from"], json!(table::find(from).unwrap().id));
        assert_eq!(result["data"]["to"], json!(table::find(to).unwrap().id));
        assert_eq!(result["data"]["formatted"], json!(expected));
        println!(
            "unit_converter {value} {from} -> {to} = {}",
            result["data"]["formatted"]
        );
    }

    let listed = registry
        .execute("unit_converter", json!({ "action": "list" }))
        .await
        .unwrap();
    let categories = &listed["data"]["categories"];
    assert_eq!(
        categories["length"],
        json!(table::ids_for(Dimension::Length))
    );
    assert_eq!(categories["temperature"], json!(["c", "f", "k"]));
    assert!(categories.as_object().unwrap().len() >= 9);
}

#[tokio::test]
async fn invalid_arguments_degrade_with_named_errors() {
    register_tools();
    let registry = crate::modules::tools::registry();

    let missing_value = registry
        .execute(
            "unit_converter",
            json!({ "action": "convert", "from": "m", "to": "km" }),
        )
        .await
        .unwrap_err();
    assert!(missing_value.contains("value"), "got: {missing_value}");

    let text_value = tool::UnitConverterHandler
        .call(json!({ "action": "convert", "value": "10", "from": "m", "to": "km" }))
        .await
        .unwrap_err();
    assert!(text_value.contains("numérico"), "got: {text_value}");

    let missing_unit = registry
        .execute(
            "unit_converter",
            json!({ "action": "convert", "value": 1, "from": " ", "to": "km" }),
        )
        .await
        .unwrap_err();
    assert!(missing_unit.contains("'from'"), "got: {missing_unit}");

    let long_unit = "a".repeat(65);
    let too_long = tool::UnitConverterHandler
        .call(json!({ "action": "convert", "value": 1, "from": long_unit, "to": "km" }))
        .await
        .unwrap_err();
    assert!(too_long.contains("64"), "got: {too_long}");

    let incompatible = registry
        .execute(
            "unit_converter",
            json!({ "action": "convert", "value": 1, "from": "c", "to": "m" }),
        )
        .await
        .unwrap_err();
    assert!(
        incompatible.contains("não dá para converter"),
        "got: {incompatible}"
    );

    let unknown_action = tool::UnitConverterHandler
        .call(json!({ "action": "graph" }))
        .await
        .unwrap_err();
    assert!(
        unknown_action.contains("ação desconhecida"),
        "got: {unknown_action}"
    );
}
