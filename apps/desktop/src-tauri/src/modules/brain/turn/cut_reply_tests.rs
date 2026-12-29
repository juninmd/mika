use super::*;

#[test]
fn the_last_words_are_the_text_itself() {
    assert_eq!(last_words("um dois três quatro cinco seis sete oito nove, dez "), "três quatro cinco seis sete oito nove, dez");
    assert_eq!(last_words("só isto"), "só isto");
    assert_eq!(last_words("おすすめのゲームは三つあります。最初に紹介したいのは今日発売されたばかりの作品で").chars().count(), 20);
}
