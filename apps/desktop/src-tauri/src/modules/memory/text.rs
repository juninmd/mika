//! `stripDiacritics` compartilhado — porte de `packages/sdk/src/utils/text-normalize.ts`
//! (`text.normalize('NFD').replace(/\p{Diacritic}/gu, '')`). Fonte única do backend: busca de
//! memória, regras sociais, guardas de repetição, catálogo de pessoas, jogos, atalhos e transcrição
//! usam esta função em vez de cada um manter uma tabela de acentos própria.

use unicode_normalization::UnicodeNormalization;

/// NFD sem as marcas combinantes latinas (U+0300–U+036F), recomposto em NFC: cobre acento de
/// qualquer script latino ("Hà Nội"), e kana/hangul voltam intactos (o dakuten U+3099 fica fora
/// da faixa de propósito: "が" não é "か" acentuado).
pub(crate) fn strip_diacritics(text: &str) -> String {
    text.nfd().filter(|c| !matches!(c, '\u{0300}'..='\u{036F}')).nfc().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_common_pt_br_accents() {
        assert_eq!(strip_diacritics("São Paulo é ótimo"), "Sao Paulo e otimo");
    }

    #[test]
    fn strips_accents_outside_the_old_pt_br_table() {
        assert_eq!(strip_diacritics("Hà Nội, Kraków, Ångström"), "Ha Noi, Krakow, Angstrom");
    }

    #[test]
    fn keeps_kana_and_hangul_composed() {
        assert_eq!(strip_diacritics("がっこう 한국"), "がっこう 한국");
    }

    #[test]
    fn leaves_non_accented_and_non_latin_untouched() {
        assert_eq!(strip_diacritics("hello 世界"), "hello 世界");
    }
}
