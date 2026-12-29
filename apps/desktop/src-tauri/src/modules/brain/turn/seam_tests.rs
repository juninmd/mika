use super::*;

/// The rest in the pieces it arrives in, as it is shown.
fn joined(said: &str, rest: &[&str]) -> String {
    let mut seam = Seam::after(said);
    let mut whole: String = said.into();
    rest.iter().for_each(|piece| whole.push_str(&seam.push(piece)));
    whole + &seam.finish()
}

#[test]
fn the_repeated_words_are_not_said_twice() {
    assert_eq!(joined("Tem três jogos de", &["três", " jogos", " de terror", " na lista."]), "Tem três jogos de terror na lista.");
}

/// The limit counts tokens, and a token is often half a word: only the repetition shows how it goes on.
#[test]
fn a_word_cut_in_half_is_put_together() {
    assert_eq!(joined("Tem três jogos de ter", &["\"três jogos de", " terror na lista."]), "Tem três jogos de terror na lista.");
}

#[test]
fn a_rest_that_repeats_nothing_gets_its_space() {
    assert_eq!(joined("Tem três jogos de", &["terror", " na lista."]), "Tem três jogos de terror na lista.");
    assert_eq!(joined("Tem três jogos", &[", todos de terror."]), "Tem três jogos, todos de terror.");
}

#[test]
fn the_same_letters_by_chance_are_not_a_repetition() {
    assert_eq!(joined("Hoje sai o", &["os dois patches."]), "Hoje sai o os dois patches.");
}

#[test]
fn a_reply_started_all_over_again_goes_on_where_it_was() {
    assert_eq!(joined("<|HAPPY|> São dois: Celeste e", &["São dois: ", "Celeste e Hades."]), "<|HAPPY|> São dois: Celeste e Hades.");
}

#[test]
fn the_emotion_tag_of_a_new_reply_does_not_land_in_the_middle_of_a_sentence() {
    assert_eq!(joined("São dois: Celeste e", &["<|HA", "PPY|> dois: Celeste", " e Hades."]), "São dois: Celeste e Hades.");
}

#[test]
fn a_rest_that_brings_nothing_new_adds_nothing() {
    assert_eq!(joined("São dois: Celeste e", &["Celeste e"]), "São dois: Celeste e");
    assert_eq!(joined("São dois", &[]), "São dois");
}

/// The words are the same; what is around them is what a model does not copy.
#[test]
fn a_line_break_or_a_tag_does_not_hide_the_repetition() {
    assert_eq!(joined("Tem dois jogos na lista.\n\n", &["jogos na lista.\nO primeiro é Hades."]), "Tem dois jogos na lista.\n\nO primeiro é Hades.");
    assert_eq!(joined("Olha só <|SMUG|> esse jogo é", &["só esse", " jogo é ótimo"]), "Olha só <|SMUG|> esse jogo é ótimo");
    assert_eq!(joined("Olha só esse jogo é", &["só <|SM", "UG|> esse jogo é ótimo"]), "Olha só esse jogo é ótimo");
    assert_eq!(joined("<|HAPPY|> Oi", &["Oi, tudo bem?"]), "<|HAPPY|> Oi, tudo bem?");
}

#[test]
fn languages_without_spaces_join_too() {
    assert_eq!(joined("<|HAPPY|> 今日は二つ", &["今日は", "二つのゲーム"]), "<|HAPPY|> 今日は二つのゲーム");
    assert_eq!(joined("おすすめは三つあって、今日は二つ", &["今日は二つのゲーム"]), "おすすめは三つあって、今日は二つのゲーム");
    assert_eq!(joined("今日は", &["二つ"]), "今日は二つ");
}

#[test]
fn an_opening_mark_keeps_its_space() {
    assert_eq!(joined("Jogos: Celeste e", &["**Hades**."]), "Jogos: Celeste e **Hades**.");
    assert_eq!(joined("Jogos: Celeste", &["(de 2018)"]), "Jogos: Celeste (de 2018)");
}
