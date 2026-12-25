use super::*;
use crate::modules::settings::t;

const LOCALES: [&str; 10] =
    ["pt-BR", "en-US", "es-ES", "fr-FR", "it-IT", "de-DE", "ja-JP", "ko-KR", "ru-RU", "zh-CN"];
const ALL: [VoiceMove; 6] =
    [VoiceMove::Truco, VoiceMove::Seis, VoiceMove::Nove, VoiceMove::Doze, VoiceMove::Accept, VoiceMove::Fold];

/// A dica da mesa manda dizer estas palavras; o que ela sugere tem de funcionar em todo idioma.
#[test]
fn every_word_the_table_suggests_is_understood_in_its_own_language() {
    let suggested = [
        ("callTruco", VoiceMove::Truco),
        ("callSeis", VoiceMove::Seis),
        ("callNove", VoiceMove::Nove),
        ("callDoze", VoiceMove::Doze),
        ("voiceAccept", VoiceMove::Accept),
        ("voiceFold", VoiceMove::Fold),
    ];
    for locale in LOCALES {
        for (key, expected) in suggested {
            let word = t(&format!("settings.gamerCompanion.truco.{key}"), locale);
            assert_eq!(recognize(&word, &ALL), Some(expected), "{locale}: {word}");
        }
    }
}

#[test]
fn a_shouted_or_wrapped_call_still_counts() {
    for spoken in ["TRUUUCO!", "É truco!", "Truco, sua ladra!", "Mika, truco"] {
        assert_eq!(recognize(spoken, &ALL), Some(VoiceMove::Truco), "{spoken}");
    }
    assert_eq!(recognize("Não quero.", &ALL), Some(VoiceMove::Fold), "recusar não pode virar aceitar");
    assert_eq!(recognize("Eu aceito!", &ALL), Some(VoiceMove::Accept));
}

#[test]
fn talking_about_the_game_is_not_a_move() {
    for spoken in ["Truco é um jogo que eu adoro", "você acha que eu aceito?", "seiscentos", "", "!!!"] {
        assert_eq!(recognize(spoken, &ALL), None, "{spoken}");
    }
}

#[test]
fn only_a_move_the_table_allows_right_now_is_taken_from_the_chat() {
    let mut ear = Ear::default();
    assert!(!ear.hear("truco", 1_000), "sem mesa aberta, a fala é conversa");
    assert_eq!(ear.listen(vec![VoiceMove::Accept, VoiceMove::Fold], 1_000), None);
    assert!(!ear.hear("truco", 1_100));
    assert!(ear.hear("aceito", 1_200));
    assert!(!ear.hear("corro", 1_250), "um lance por vez");
    assert_eq!(ear.listen(vec![VoiceMove::Accept, VoiceMove::Fold], 1_300), Some(VoiceMove::Accept));
    assert!(!ear.hear("corro", 1_350), "lance já entregue: a mesa ainda não se armou de novo");
}

#[test]
fn a_closed_table_stops_listening_and_a_stale_move_is_dropped() {
    let mut ear = Ear::default();
    ear.listen(vec![VoiceMove::Truco], 1_000);
    assert!(!ear.hear("truco", 1_001 + LISTEN_MS));
    ear.listen(vec![VoiceMove::Truco], 10_000);
    assert!(ear.hear("truco", 10_100));
    assert_eq!(ear.listen(vec![VoiceMove::Fold], 10_200), None, "a mesa mudou: truco não vale mais");
}
