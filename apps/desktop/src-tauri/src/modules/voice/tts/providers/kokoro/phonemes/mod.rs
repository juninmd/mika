//! Texto em português do Brasil → fonemas que o Kokoro conhece (IPA, o alfabeto do `tokenizer.json`).
//!
//! O caminho usual do Kokoro é o eSpeak NG, que é GPL: nem o binário, nem os dados, nem um porte dele
//! entram num app distribuído com outra licença. A ortografia do português quase determina a
//! pronúncia, então as regras são próprias: [`syllable`] acha a sílaba tônica, [`letters`] converte as
//! letras e [`lexicon`] resolve o que a escrita não mostra (e/o aberto, os sons do `x`).
//!
//! A entrada já vem com números e símbolos por extenso (`local_speech::portuguese_text`).

mod letters;
mod lexicon;
mod syllable;

/// Pontuação que o Kokoro usa para pausa e entonação; o resto vira espaço.
fn pause(c: char) -> Option<char> {
    match c {
        '.' | ',' | '!' | '?' | ';' | ':' | '…' => Some(c),
        '\n' => Some('.'),
        '–' | '—' => Some(','),
        _ => None,
    }
}

enum Piece {
    Word(String),
    Pause(char),
}

fn pieces(text: &str) -> Vec<Piece> {
    let mut out = Vec::new();
    let mut word = String::new();
    for c in text.chars().chain([' ']) {
        if c.is_alphabetic() {
            word.extend(c.to_lowercase());
            continue;
        }
        if !word.is_empty() {
            out.push(Piece::Word(std::mem::take(&mut word)));
        }
        let repeated = matches!(out.last(), Some(Piece::Pause(_)) | None);
        if let Some(mark) = pause(c).filter(|_| !repeated) {
            out.push(Piece::Pause(mark));
        }
    }
    out
}

/// `s`/`z` final soa `z` quando a palavra seguinte começa por vogal ou consoante sonora ("os amigos").
fn link(current: &mut String, next: &str) {
    let voiced = next.chars().find(|c| !matches!(c, 'ˈ' | 'ˌ')).is_some_and(|c| "aæɐeɛiɪoɔuʊbdɡvzʒmnlɾ".contains(c));
    if voiced && current.ends_with('s') {
        current.pop();
        current.push('z');
    }
}

pub fn phonemize(text: &str) -> String {
    let mut out = String::new();
    let mut previous: Option<String> = None;
    for piece in pieces(text) {
        match piece {
            Piece::Word(word) => {
                let sound = letters::pronounce(&word);
                if let Some(mut before) = previous.replace(sound) {
                    link(&mut before, previous.as_deref().unwrap_or_default());
                    out.push_str(&before);
                    out.push(' ');
                }
            }
            Piece::Pause(mark) => {
                out.push_str(&previous.take().unwrap_or_default());
                out.push(mark);
                out.push(' ');
            }
        }
    }
    out.push_str(&previous.unwrap_or_default());
    out.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::phonemize;

    /// Uma linha por regra da ortografia; o valor é a pronúncia brasileira padrão, não a saída do código.
    #[test]
    fn spelling_rules_give_the_brazilian_pronunciation() {
        for (word, sound) in [
            ("casa", "kˈazæ"),
            ("carro", "kˈaxʊ"),
            ("honra", "ˈoŋxæ"),
            ("cidade", "sidˈadʒy"),
            ("tia", "tʃˈiæ"),
            ("quente", "kˈeɪŋtʃy"),
            ("quando", "kwˈɐ̃ŋdʊ"),
            ("linguiça", "liŋɡwˈisæ"),
            ("água", "ˈaɡwæ"),
            ("coração", "kˌoɾasˈɐ̃ʊ̃"),
            ("corações", "kˌoɾasˈõjs"),
            ("órgão", "ˈɔɾəɡɐ̃ʊ̃"),
            ("amanhã", "ˌamɐ̃ɲˈɐ̃"),
            ("homem", "ˈomeɪŋ"),
            ("falam", "fˈalɐ̃ʊ̃"),
            ("trabalho", "trabˈaljʊ"),
            ("vinho", "vˈiɲʊ"),
            ("nascer", "nasˈer"),
            ("exceção", "ˌesesˈɐ̃ʊ̃"),
            ("mesmo", "mˈezmʊ"),
            ("luz", "lˈus"),
            ("alto", "ˈaʊtʊ"),
            ("ouro", "ˈowɾʊ"),
            ("saída", "saˈidæ"),
            ("rainha", "xaˈiɲæ"),
            ("país", "paˈis"),
            ("pais", "pˈaɪs"),
            ("raiz", "xaˈis"),
            ("história", "istˈɔɾjæ"),
            ("saiu", "saˈiʊ"),
        ] {
            assert_eq!(phonemize(word), sound, "{word}");
        }
    }

    /// O que a escrita não mostra: vem do léxico.
    #[test]
    fn the_lexicon_opens_vowels_and_picks_the_sound_of_x() {
        for (word, sound) in [
            ("ela", "ˈɛlæ"),
            ("guerra", "ɡˈɛxæ"),
            ("hora", "ˈɔɾæ"),
            ("agora", "aɡˈɔɾæ"),
            ("você", "vosˈe"),
            ("cabelo", "kabˈelʊ"),
            ("exemplo", "ezˈeɪmplʊ"),
            ("táxi", "tˈaksi"),
            ("próximo", "prˈɔsimʊ"),
            ("caixa", "kˈaɪʃæ"),
            ("xícara", "ʃˈikaɾæ"),
        ] {
            assert_eq!(phonemize(word), sound, "{word}");
        }
    }

    #[test]
    fn words_join_and_punctuation_keeps_the_pauses() {
        assert_eq!(phonemize("Os amigos, as casas... e \"nós\"!"), "ʊz amˈiɡʊs, as kˈazæs. i nˈɔs!");
        assert_eq!(phonemize("  ?!  "), "");
        assert_eq!(phonemize("HTTP 日本"), "aɡˈa tˈe tˈe pˈe");
    }

    /// Fonema fora do vocabulário do modelo some calado na fala: a palavra sai com um buraco.
    #[test]
    fn every_symbol_exists_in_the_kokoro_vocabulary() {
        let words = "psicologia pneu wi-fi karaokê saguão põem mãe Müller über naïve façade São Tomé hífen quota sequência \
                     tranquilo advogado ruim juiz ainda WhatsApp xadrez fax táxi queijo gelo jeito zoológico lh nh ñandu";
        for symbol in super::super::vocab::split_tilde(&phonemize(words)).chars().filter(|c| *c != ' ') {
            assert!(super::super::vocab::id(symbol).is_some(), "'{symbol}' em {:?}", phonemize(words));
        }
    }
}
