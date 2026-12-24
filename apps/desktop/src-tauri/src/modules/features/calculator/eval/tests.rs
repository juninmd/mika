use super::*;

fn approx(expr: &str, expected: f64) {
    let got = evaluate(expr).unwrap_or_else(|err| panic!("{expr}: {err}"));
    assert!(
        (got - expected).abs() < 1e-9,
        "{expr}: esperado {expected}, veio {got}"
    );
}

#[test]
fn precedence_and_parentheses_follow_math_rules() {
    approx("2 + 3 * 4", 14.0);
    approx("(2 + 3) * 4", 20.0);
    approx("10 - 6 / 3", 8.0);
    approx("2 * 3 ^ 2", 18.0);
    approx("-2 ^ 2", -4.0);
    approx("(-2) ^ 2", 4.0);
    approx("2 ^ 3 ^ 2", 512.0);
    approx("2 ^ -2", 0.25);
}

#[test]
fn percent_postfix_and_functions_cover_everyday_math() {
    approx("200 * 15%", 30.0);
    approx("80 + 25%", 80.25);
    approx("50%", 0.5);
    approx("sqrt(16) + cbrt(27)", 7.0);
    approx("round(1.6) + floor(2.9) + ceil(2.1)", 7.0);
    approx("abs(-7) + min(4, 2, 9) + max(4, 2, 9)", 18.0);
    approx("sin(0) + cos(0)", 1.0);
    approx("log10(1000) + ln(e)", 4.0);
    approx("log(100)", 2.0);
    approx("tan(0)", 0.0);
    approx(".5 + 1.5e2", 150.5);
    approx("pi", std::f64::consts::PI);
}

#[test]
fn everyday_examples_are_exact_and_printable() {
    for (expression, expected) in [
        ("(87.90 + 23.45 + 19.90) / 3", "43.75"),
        ("200 * 15%", "30"),
        ("200 - 200 * 15%", "170"),
        ("2^10", "1024"),
        ("sqrt(144) + 5^2", "37"),
        ("min(90, 45) + max(10, 30)", "75"),
        ("round(1 / 3 * 1000) / 1000", "0.333"),
        ("1200 / 12", "100"),
    ] {
        let value = evaluate(expression).unwrap_or_else(|err| panic!("{expression}: {err}"));
        let formatted = format_number(value);
        assert_eq!(formatted, expected, "{expression}");
        println!("{expression:<30} = {formatted}");
    }
    let err = evaluate("1 / 0").unwrap_err();
    println!("{:<30} ! {err}", "1 / 0");
}

#[test]
fn format_strips_float_noise_and_prints_compact_exponents() {
    assert_eq!(format_number(0.1 + 0.2), "0.3");
    assert_eq!(format_number(30.0), "30");
    assert_eq!(format_number(-4.0), "-4");
    assert_eq!(format_number(1e15), "1e15");
    assert_eq!(format_number(1e-10), "1e-10");
    assert_eq!(format_number(0.0), "0");
}

#[test]
fn malformed_or_unsafe_expressions_become_named_errors() {
    for (expr, needle) in [
        ("", "vazia"),
        ("   ", "vazia"),
        ("2 +", "incompleta"),
        ("(2 + 3", "ausente"),
        ("2 + 3)", "sem abertura"),
        ("2 3", "fim da expressão"),
        ("foo + 1", "desconhecido"),
        ("foo(1)", "desconhecida"),
        ("sqrt(1, 2)", "argumento"),
        ("min(1)", "argumento"),
        ("1 / 0", "divisão por zero"),
        ("sqrt(-1)", "não negativo"),
        ("ln(0)", "positivo"),
        ("1e308 * 10", "não é finito"),
        ("2 + @", "inválido"),
    ] {
        let err = evaluate(expr).expect_err("deveria falhar");
        assert!(
            err.contains(needle),
            "{expr}: esperado \"{needle}\" em \"{err}\""
        );
    }
}

#[test]
fn overly_long_and_deeply_nested_inputs_are_rejected() {
    let long = "1+".repeat(300) + "1";
    assert!(evaluate(&long).unwrap_err().contains("longa demais"));

    let deep = "(".repeat(80) + "1" + &")".repeat(80);
    assert!(evaluate(&deep).unwrap_err().contains("aninhada demais"));

    let deep_signs = "-".repeat(80) + "1";
    assert!(evaluate(&deep_signs)
        .unwrap_err()
        .contains("aninhada demais"));
}
