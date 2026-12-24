//! Pure arithmetic evaluator behind the `calculator` tool.
//!
//! No `eval`, no third-party parser: a small tokenizer + recursive-descent parser with strict
//! input/nesting limits. It exists so everyday math (bills, discounts, damage, ratios) comes back
//! from a safe, non-destructive tool instead of an LLM guess or an approved JS sandbox.

mod format;
mod lexer;
mod parser;

pub use format::format_number;
use lexer::tokenize;
use parser::Parser;

const MAX_EXPRESSION_CHARS: usize = 512;

/// Avalia uma expressão aritmética e devolve o valor bruto. Entradas vazias, malformadas,
/// longas demais, profundas demais ou não finitas viram erro nomeado — nunca panic.
pub fn evaluate(input: &str) -> Result<f64, String> {
    if input.trim().is_empty() {
        return Err("expressão vazia".into());
    }
    if input.chars().count() > MAX_EXPRESSION_CHARS {
        return Err(format!(
            "expressão longa demais (máximo {MAX_EXPRESSION_CHARS} caracteres)"
        ));
    }
    let tokens = tokenize(input)?;
    let value = Parser::new(tokens).parse()?;
    if !value.is_finite() {
        return Err("resultado não é finito (overflow ou indefinido)".into());
    }
    Ok(value)
}

#[cfg(test)]
mod tests;
