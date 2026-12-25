//! Como uma fala é dita. O provedor sintetiza sempre igual; o renderer aplica o grito ao tocar
//! (`shout-effect.ts`), então vale para qualquer voz, local ou de nuvem.

use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Delivery {
    Normal,
    Shout,
}

impl Delivery {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Normal => "normal",
            Self::Shout => "shout",
        }
    }

    /// `delivery` de um `SpeechRequest`; quem não manda nada fala normal.
    pub fn from_payload(payload: &Value) -> Self {
        match payload.get("delivery").and_then(Value::as_str) {
            Some("shout") => Self::Shout,
            _ => Self::Normal,
        }
    }
}
