//! Human-readable formatting of calculator results: removes float noise and trims zeros.

/// Formata o resultado para leitura humana, sem o ruído de ponto flutuante (`0.30000000000000004`
/// vira `0.3`) e sem perder precisão prática em inteiros pequenos.
pub fn format_number(value: f64) -> String {
    if value == 0.0 {
        return "0".into();
    }
    let abs = value.abs();
    if !(1e-9..1e15).contains(&abs) {
        let raw = format!("{value:.10e}");
        if let Some((mantissa, exponent)) = raw.split_once('e') {
            let mantissa = mantissa.trim_end_matches('0').trim_end_matches('.');
            let exponent = exponent.parse::<i32>().unwrap_or(0);
            return format!("{mantissa}e{exponent}");
        }
        return raw;
    }
    let rounded = (value * 1e12).round() / 1e12;
    if rounded == 0.0 {
        return "0".into();
    }
    let mut out = format!("{rounded:.12}");
    while out.ends_with('0') {
        out.pop();
    }
    if out.ends_with('.') {
        out.pop();
    }
    out
}
