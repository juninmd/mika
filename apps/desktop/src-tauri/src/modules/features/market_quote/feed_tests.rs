use super::*;
use serde_json::json;

/// Shape and values of a real answer (2026-12-28), cut to three days.
fn dollar() -> serde_json::Value {
    json!({ "chart": { "error": null, "result": [{
        "meta": {
            "currency": "BRL", "symbol": "USDBRL=X", "instrumentType": "CURRENCY", "gmtoffset": 0,
            "regularMarketTime": 1798418550, "regularMarketPrice": 5.6487, "regularMarketChangePercent": 0.0904,
            "longName": "USD/BRL", "shortName": "USD/BRL", "priceHint": 4, "chartPreviousClose": 5.6503
        },
        "timestamp": [1798070400, 1798156800, 1798418550],
        "indicators": { "quote": [{ "close": [5.6452, null, 5.6487] }] }
    }] } })
}

fn read(body: serde_json::Value) -> Result<Quote, FeedError> {
    parse(body.to_string().as_bytes())
}

#[test]
fn a_day_without_a_close_is_not_a_crash_to_zero() {
    let quote = read(dollar()).unwrap();
    assert_eq!((quote.price, quote.change_percent, quote.at), (5.6487, Some(0.0904), 1_798_418_550));
    assert_eq!(quote.history, [Close { day: "2026-12-24".into(), price: 5.6452 }, Close { day: "2026-12-28".into(), price: 5.6487 }]);
}

/// The Ibovespa comes with `currency: BRL`, but 166,987 is not an amount of money.
#[test]
fn an_index_is_in_points_and_a_stock_in_money() {
    let mut body = dollar();
    body["chart"]["result"][0]["meta"]["instrumentType"] = json!("INDEX");
    assert_eq!(read(body).unwrap().currency, None);
    assert_eq!(read(dollar()).unwrap().currency.as_deref(), Some("BRL"));
}

/// The São Paulo session of the 23rd opens at 13:00 UTC, but a 24-hour market stamps its days at local
/// midnight: read in UTC, the day would be the one before.
#[test]
fn a_day_is_the_day_of_the_exchange() {
    let mut body = dollar();
    let series = &mut body["chart"]["result"][0];
    series["meta"]["gmtoffset"] = json!(32_400);
    series["timestamp"] = json!([1_798_038_000]);
    assert_eq!(read(body).unwrap().history[0].day, "2026-12-24");
}

#[test]
fn an_answer_in_another_shape_is_an_error_and_never_a_number() {
    for body in [json!({}), json!({ "chart": { "result": null } }), json!({ "chart": { "result": [{ "meta": { "symbol": "X" } }] } })] {
        assert!(matches!(read(body.clone()), Err(FeedError::Unavailable(_))), "{body}");
    }
    assert!(matches!(parse(b"<html>blocked</html>"), Err(FeedError::Unavailable(_))));
}

#[test]
fn a_pair_is_found_however_the_model_spells_it() {
    for asked in ["USD/BRL", "usd-brl", "USD=BRL", "USDBRL", "USD BRL"] {
        assert!(spellings(asked).contains(&"USDBRL=X".to_string()), "{asked}");
    }
    assert!(spellings("btc/brl").contains(&"BTC-BRL".to_string()));
    // The right spelling goes first: it costs one request.
    for exact in ["USDBRL=X", "^BVSP", "PETR4.SA", "BTC-USD"] {
        assert_eq!(spellings(exact)[0], exact);
    }
}

/// Neither a name nor anything that could reach another address of the source.
#[test]
fn what_cannot_be_a_symbol_is_only_searched_for() {
    for asked in ["", "Banco do Brasil", "../v1/finance/search", "A?range=max", "dólar", "AAAAAAAAAAAAAAAAAAAAA"] {
        assert!(spellings(asked).is_empty(), "{asked}");
    }
}

#[test]
fn a_name_is_taken_only_when_it_is_the_whole_name() {
    let body = json!({ "quotes": [{ "symbol": "^BVSP", "shortname": "IBOVESPA" }, { "symbol": "PETR4.SA", "shortname": "PETROBRAS   PN  EDJ N2" }, { "symbol": "PBR" }] });
    let found = parse_search(body.to_string().as_bytes());
    assert_eq!(called_exactly(&found, "Ibovespa"), Some("^BVSP"));
    assert_eq!(called_exactly(&found, "Petrobras"), None);
    assert_eq!(called_exactly(&found, ""), None);
    assert_eq!(found[1].line(), "PETR4.SA: PETROBRAS PN EDJ N2");
    assert!(parse_search(b"nope").is_empty());
}
