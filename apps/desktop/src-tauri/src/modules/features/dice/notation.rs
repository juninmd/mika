//! Parser da notação de dados: `NdS` com seleção opcional (`kh`/`kl`/`dh`/`dl`) e modificador fixo.
//!
//! Gramática: `[N]dS[<k|d><h|l>K][+|-M]`. Limites explícitos: até 64 caracteres, 1..=100 dados,
//! 2..=1000 faces, modificador entre -1.000.000 e +1.000.000. Entradas inválidas viram erro nomeado.

pub const MAX_NOTATION_CHARS: usize = 64;
pub const MAX_DICE_COUNT: u32 = 100;
pub const MIN_SIDES: u32 = 2;
pub const MAX_SIDES: u32 = 1000;
const MAX_MODIFIER: u32 = 1_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Selection {
    All,
    KeepHighest(u32),
    KeepLowest(u32),
    DropHighest(u32),
    DropLowest(u32),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RollSpec {
    pub count: u32,
    pub sides: u32,
    pub selection: Selection,
    pub modifier: i32,
}

/// Normaliza espaços externos e caixa, valida a gramática e devolve a especificação pronta.
pub fn parse(input: &str) -> Result<RollSpec, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("notação vazia".into());
    }
    if trimmed.chars().count() > MAX_NOTATION_CHARS {
        return Err(format!(
            "notação longa demais (máximo {MAX_NOTATION_CHARS} caracteres)"
        ));
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err("notação inválida: remova os espaços".into());
    }
    let lower = trimmed.to_ascii_lowercase();
    let (head, rest) = lower
        .split_once('d')
        .ok_or_else(|| "notação inválida: use o formato NdS, como 2d6".to_string())?;

    let count = if head.is_empty() {
        1
    } else {
        parse_u32(head, "quantidade de dados inválida")?
    };
    if !(1..=MAX_DICE_COUNT).contains(&count) {
        return Err(format!(
            "quantidade de dados fora do limite (1 a {MAX_DICE_COUNT})"
        ));
    }

    let side_len = rest
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(rest.len());
    let (side_digits, tail) = rest.split_at(side_len);
    if side_digits.is_empty() {
        return Err("notação inválida: faltam as faces (ex.: d20)".into());
    }
    let sides = parse_u32(side_digits, "faces inválidas")?;
    if !(MIN_SIDES..=MAX_SIDES).contains(&sides) {
        return Err(format!("faces fora do limite ({MIN_SIDES} a {MAX_SIDES})"));
    }

    let (selection, tail) = parse_selection(tail, count)?;
    let modifier = parse_modifier(tail)?;
    Ok(RollSpec {
        count,
        sides,
        selection,
        modifier,
    })
}

fn parse_selection(tail: &str, count: u32) -> Result<(Selection, &str), String> {
    let mut chars = tail.chars();
    let Some(kind) = chars.next() else {
        return Ok((Selection::All, tail));
    };
    if kind != 'k' && kind != 'd' {
        return Ok((Selection::All, tail));
    }
    let Some(which) = chars.next() else {
        return Err("notação inválida: seleção incompleta (use kh, kl, dh ou dl)".into());
    };
    let rest: &str = chars.as_str();
    let digit_len = rest
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(rest.len());
    let (n_digits, after) = rest.split_at(digit_len);
    if n_digits.is_empty() {
        return Err("notação inválida: seleção sem quantidade (ex.: kh1)".into());
    }
    let n = parse_u32(n_digits, "quantidade de seleção inválida")?;
    if n == 0 || n >= count {
        return Err(format!(
            "seleção inválida: deve manter ou descartar entre 1 e {} dados",
            count.saturating_sub(1)
        ));
    }
    let selection = match (kind, which) {
        ('k', 'h') => Selection::KeepHighest(n),
        ('k', 'l') => Selection::KeepLowest(n),
        ('d', 'h') => Selection::DropHighest(n),
        ('d', 'l') => Selection::DropLowest(n),
        _ => return Err("notação inválida: seleção deve ser kh, kl, dh ou dl".into()),
    };
    Ok((selection, after))
}

fn parse_modifier(tail: &str) -> Result<i32, String> {
    if tail.is_empty() {
        return Ok(0);
    }
    let mut chars = tail.chars();
    let sign = match chars.next() {
        Some('+') => 1,
        Some('-') => -1,
        _ => return Err(format!("notação inválida: trecho inesperado \"{tail}\"")),
    };
    let digits = chars.as_str();
    if digits.is_empty() || !digits.chars().all(|c| c.is_ascii_digit()) {
        return Err("notação inválida: modificador precisa de um número inteiro".into());
    }
    let value = parse_u32(digits, "modificador inválido")?;
    if value > MAX_MODIFIER {
        return Err(format!(
            "modificador fora do limite (-{MAX_MODIFIER} a +{MAX_MODIFIER})"
        ));
    }
    Ok(sign * value as i32)
}

fn parse_u32(digits: &str, error: &str) -> Result<u32, String> {
    digits
        .parse::<u32>()
        .map_err(|_| format!("{error}: \"{digits}\""))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_classic_and_advantage_notations() {
        assert_eq!(
            parse("3d6+2").unwrap(),
            RollSpec {
                count: 3,
                sides: 6,
                selection: Selection::All,
                modifier: 2
            }
        );
        assert_eq!(
            parse(" d20 ").unwrap(),
            RollSpec {
                count: 1,
                sides: 20,
                selection: Selection::All,
                modifier: 0
            }
        );
        assert_eq!(
            parse("2D20KH1-3").unwrap(),
            RollSpec {
                count: 2,
                sides: 20,
                selection: Selection::KeepHighest(1),
                modifier: -3
            }
        );
        assert_eq!(parse("4d6dl1").unwrap().selection, Selection::DropLowest(1));
        assert_eq!(
            parse("4d6dh1").unwrap().selection,
            Selection::DropHighest(1)
        );
        assert_eq!(parse("4d6kl2").unwrap().selection, Selection::KeepLowest(2));
    }

    #[test]
    fn rejects_bad_notation_with_named_errors() {
        for (input, needle) in [
            ("", "vazia"),
            ("   ", "vazia"),
            ("2d6 + 1", "espaços"),
            ("1d6+".repeat(20).as_str(), "longa demais"),
            ("2x6", "formato NdS"),
            ("0d6", "quantidade de dados"),
            ("101d6", "quantidade de dados"),
            ("d", "faltam as faces"),
            ("1d1", "faces fora do limite"),
            ("1d1001", "faces fora do limite"),
            ("2d6kh", "seleção sem quantidade"),
            ("2d6kh0", "seleção inválida"),
            ("2d6kh2", "seleção inválida"),
            ("2d6xx1", "trecho inesperado"),
            ("2d6+", "modificador"),
            ("2d6+abc", "modificador"),
            ("2d6+1000001", "modificador fora do limite"),
        ] {
            let err = parse(input).expect_err(input);
            assert!(
                err.contains(needle),
                "{input}: esperado \"{needle}\" em \"{err}\""
            );
        }
    }
}
