//! Pure conversion engine for the `unit_converter` tool.
//!
//! No eval, no network and no floats parsed from text beyond the JSON number supplied by the
//! caller. Every failure is a named error and results must remain finite.

use std::fmt;

use super::table::{find, Dimension, UnitDef};

#[derive(Debug, Clone, PartialEq)]
pub(super) enum ConvertError {
    UnknownUnit(String),
    Incompatible {
        from: &'static str,
        from_dimension: Dimension,
        to: &'static str,
        to_dimension: Dimension,
    },
    NonFinite,
    Overflow,
}

impl fmt::Display for ConvertError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ConvertError::UnknownUnit(raw) => write!(
                f,
                "unidade desconhecida \"{raw}\" (use a ação list para ver as unidades suportadas)"
            ),
            ConvertError::Incompatible {
                from,
                from_dimension,
                to,
                to_dimension,
            } => write!(
                f,
                "não dá para converter {from} ({}) em {to} ({})",
                from_dimension.label(),
                to_dimension.label()
            ),
            ConvertError::NonFinite => write!(f, "o valor precisa ser um número finito"),
            ConvertError::Overflow => write!(f, "resultado fora do intervalo numérico"),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Conversion {
    pub(super) value: f64,
    pub(super) result: f64,
    pub(super) from: &'static str,
    pub(super) to: &'static str,
    pub(super) dimension: Dimension,
}

pub(super) fn convert(
    value: f64,
    from_raw: &str,
    to_raw: &str,
) -> Result<Conversion, ConvertError> {
    if !value.is_finite() {
        return Err(ConvertError::NonFinite);
    }
    let from = resolve(from_raw)?;
    let to = resolve(to_raw)?;
    if from.dimension != to.dimension {
        return Err(ConvertError::Incompatible {
            from: from.id,
            from_dimension: from.dimension,
            to: to.id,
            to_dimension: to.dimension,
        });
    }
    let result = match from.dimension {
        Dimension::Temperature => from_kelvin(to_kelvin(value, from.id), to.id),
        _ => value * from.factor / to.factor,
    };
    if !result.is_finite() {
        return Err(ConvertError::Overflow);
    }
    Ok(Conversion {
        value,
        result,
        from: from.id,
        to: to.id,
        dimension: from.dimension,
    })
}

fn resolve(raw: &str) -> Result<&'static UnitDef, ConvertError> {
    find(raw).ok_or_else(|| ConvertError::UnknownUnit(raw.trim().to_string()))
}

fn to_kelvin(value: f64, id: &str) -> f64 {
    match id {
        "c" => value + 273.15,
        "f" => (value - 32.0) * 5.0 / 9.0 + 273.15,
        _ => value,
    }
}

fn from_kelvin(kelvin: f64, id: &str) -> f64 {
    match id {
        "c" => kelvin - 273.15,
        "f" => (kelvin - 273.15) * 9.0 / 5.0 + 32.0,
        _ => kelvin,
    }
}
