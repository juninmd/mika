//! O que Pocket TTS e Kokoro validam igual antes de baixar ou carregar qualquer coisa: os dois são
//! vozes locais que aqui só falam português.

mod calendar;
mod digits;

use ptts::preprocess::{Lang, Normalize};

use crate::config::store::ConfigStore;
use crate::modules::settings::tf;

/// Texto pronto para fonemas ou tokens: moeda, hora, números e símbolos por extenso.
///
/// Fora do português falha com o motivo, como o Supertonic: ler inglês com fonemas de português é o
/// defeito que isto impede.
pub(super) fn portuguese_text(text: &str, language: &str, engine: &str, locale: &str) -> Result<String, String> {
    let trimmed = text.trim();
    if !trimmed.chars().any(char::is_alphanumeric) {
        return Err(tf("voice.tts.localModel.emptyText", locale, &[("engine", engine)]));
    }
    if language != "pt" {
        return Err(tf("voice.tts.localModel.portugueseOnly", locale, &[("engine", engine)]));
    }
    Ok(digits::spell_out(&Normalize::for_lang(Lang::Pt).apply(&calendar::spell_out(trimmed))))
}

pub(super) fn load_error(engine: &str, locale: &str, detail: impl std::fmt::Display) -> String {
    tf("voice.tts.localModel.loadFailed", locale, &[("engine", engine), ("detail", &detail.to_string())])
}

pub(super) fn synthesis_error(engine: &str, locale: &str, detail: impl std::fmt::Display) -> String {
    tf("voice.tts.localModel.synthesisFailed", locale, &[("engine", engine), ("detail", &detail.to_string())])
}

/// WAV do resultado. Áudio vazio ou com valor não finito é falha da síntese, nunca silêncio ou chiado.
pub(super) fn wav(samples: &[f32], sample_rate: u32, engine: &str, locale: &str) -> Result<Vec<u8>, String> {
    if samples.is_empty() || samples.iter().any(|sample| !sample.is_finite()) {
        return Err(tf("voice.tts.localModel.emptyAudio", locale, &[("engine", engine)]));
    }
    super::supertonic::encode_wav_pcm16(samples, sample_rate)
}

pub(super) fn ui_locale(store: &ConfigStore) -> String {
    crate::config::locale::app_locale(store)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_money_and_symbols_reach_the_engine_as_words() {
        let spoken = |text: &str| {
            let text = portuguese_text(text, "pt", "Kokoro", "pt-BR").unwrap();
            text.split_whitespace().collect::<Vec<_>>().join(" ")
        };
        assert_eq!(spoken("O volume baixou para 30%."), "O volume baixou para trinta por cento.");
        assert_eq!(spoken("Custa R$ 1.200"), "Custa mil duzentos reais");
        assert_eq!(spoken("2,5 gigas"), "dois vírgula cinco gigas");
        assert_eq!(spoken("me manda @ loja"), "me manda arroba loja");
        assert_eq!(spoken("Às 14:30, das 9h às 14h30, em 2h"), "Às catorze e trinta, das nove horas às catorze e trinta, em duas horas");
        assert_eq!(spoken("Dia 27/12/2026"), "Dia vinte e sete de dezembro de dois mil e vinte e seis");
        assert_eq!(spoken("Ganhei de 3x2 no dia 1/13/2026"), "Ganhei de três x dois no dia um/treze/dois mil e vinte e seis");
    }

    #[test]
    fn another_language_or_nothing_to_say_is_a_named_error() {
        assert!(portuguese_text("Hello", "en", "Kokoro", "pt-BR").unwrap_err().contains("português"));
        assert!(portuguese_text(" ... ", "pt", "Pocket TTS", "pt-BR").unwrap_err().contains("Pocket TTS"));
    }

    #[test]
    fn a_broken_waveform_is_an_error_not_noise() {
        assert!(wav(&[0.1, f32::NAN], 24_000, "Kokoro", "pt-BR").is_err());
        assert!(wav(&[], 24_000, "Kokoro", "pt-BR").is_err());
        assert!(wav(&[0.0, 0.5], 24_000, "Kokoro", "pt-BR").unwrap().starts_with(b"RIFF"));
    }
}
