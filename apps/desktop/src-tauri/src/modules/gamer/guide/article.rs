//! What a page of a wiki says: its table of facts, its text and its pictures. It is a page from outside, so
//! everything here is bounded and comes out as plain text.

use std::collections::HashSet;

use scraper::{ElementRef, Html, Selector};

use super::names::{plain_words, without_one};
use super::facts::{facts, Fact};
use super::wiki::file_key;
use crate::modules::browser::clean_text;

const MAX_PICTURES: usize = 8;
/// Smaller ones in the text are icons beside a word.
const MIN_PICTURE_WIDTH: u32 = 100;
/// Longer than this for its height is a divider, not a picture.
const MAX_STRETCH: u32 = 5;
/// A page this long is not about one thing, and one this deep was not written by hand: reading each level
/// again for the ones inside it would never end.
const MAX_HTML_BYTES: usize = 3_000_000;
const MAX_DEPTH: usize = 80;
const MAX_TEXT_CHARS: usize = 120_000;
const BLOCKS: &str = "h2, h3, h4, p, li, dd, tr";
/// Menus, notes and what only the editors read.
const NOISE: &str = "style, script, noscript, sup.reference, .references, .navbox, .toc, .mw-editsection, .noprint, .hatnote, .ambox, .article-icons, .gallery, [class*=\"infobox\"], #infoboxtable";
pub(super) const INFOBOX: &str = "[class*=\"infobox\"], #infoboxtable";
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Picture {
    pub(super) address: String,
    pub(super) file: String,
    pub(super) caption: String,
}

#[derive(Debug, Default, PartialEq)]
pub(super) struct Article {
    pub(super) facts: Vec<Fact>,
    pub(super) pictures: Vec<Picture>,
    /// One line for each heading, paragraph, item or row.
    pub(super) lines: Vec<String>,
}

pub(super) fn selector(css: &str) -> Selector {
    Selector::parse(css).expect("written here")
}

pub(super) fn read(html: &str, base: &url::Url, game: &str) -> Article {
    if html.len() > MAX_HTML_BYTES {
        return Article::default();
    }
    let page = Html::parse_fragment(html);
    if page.tree.nodes().any(|node| !node.has_children() && node.ancestors().nth(MAX_DEPTH).is_some()) {
        return Article::default();
    }
    Article { facts: facts(&page, game), pictures: pictures(&page, base), lines: lines(&page) }
}

/// What the page has and does not show: a value for sorting, the types a creature could have.
pub(super) const HIDDEN: &str = "[style*=\"display:none\"], [style*=\"display: none\"]";

/// The text of an element without what is inside `<style>`, which some wikis put in the middle of a cell.
pub(super) fn text_of(element: ElementRef) -> String {
    let hidden: HashSet<_> = element.select(&selector(&format!("style, script, sup.reference, {HIDDEN}"))).flat_map(|found| found.descendants().map(|node| node.id())).collect();
    let words: Vec<&str> = element.descendants().filter(|node| !hidden.contains(&node.id())).filter_map(|node| node.value().as_text().map(|text| &**text)).collect();
    clean_text(&words.join(" ")).replace(" ,", ",").replace(" .", ".").replace("( ", "(").replace(" )", ")")
}

fn lines(page: &Html) -> Vec<String> {
    // A table that links to a template is one: "this article needs a clean-up", or the menu of the wiki.
    let (table, template) = (selector("table"), selector("a[href*=\"Template:\"]"));
    let of_editors = page.select(&table).filter(|table| table.select(&template).next().is_some());
    let noise: HashSet<_> = page.select(&selector(NOISE)).chain(of_editors).map(|element| element.id()).collect();
    let frames: HashSet<_> = page.select(&selector("tr")).filter(holds_one_framed_row).map(|row| row.id()).collect();
    let mut left = MAX_TEXT_CHARS;
    page.select(&selector(BLOCKS))
        .filter(|element| !element.ancestors().any(|node| noise.contains(&node.id())) && !noise.contains(&element.id()))
        .filter_map(|element| {
            let name = element.value().name();
            let is_frame = frames.contains(&element.id());
            // What is inside another block is a line of its own.
            let is_told_elsewhere = element.select(&selector(BLOCKS)).next().is_some() && !is_frame;
            if is_told_elsewhere || element.ancestors().any(|node| frames.contains(&node.id())) {
                return None;
            }
            let text = match name {
                "tr" if is_frame => element.child_elements().map(text_of).filter(|cell| !cell.is_empty()).collect::<Vec<_>>().join(" | "),
                "tr" => element.select(&selector("th, td")).map(text_of).filter(|cell| !cell.is_empty()).collect::<Vec<_>>().join(" | "),
                _ => text_of(element),
            };
            let text = text.trim();
            (!text.is_empty()).then(|| match name {
                "h2" | "h3" | "h4" => format!("## {text}"),
                "li" => format!("- {text}"),
                _ => text.to_string(),
            })
        })
        .take_while(|line| {
            let size = line.chars().count();
            let fits = size <= left;
            left = left.saturating_sub(size);
            fits
        })
        .collect()
}

/// "Emerald" beside a table that is there only to draw a border around "Route 119": one row, not two.
fn holds_one_framed_row(row: &ElementRef) -> bool {
    let blocks = selector(BLOCKS);
    let mut inside = row.select(&blocks);
    row.child_elements().any(|cell| cell.value().name() == "th") && inside.next().is_some_and(|only| only.value().name() == "tr") && inside.next().is_none()
}

/// A page cut to `limit` characters: its beginning and the lines with the whole name of what was asked, then the
/// parts that touch on it. In a list of every achievement, the part alone would fill the space before its line.
pub(super) fn excerpt(lines: &[String], game: &str, words: &[String], limit: usize) -> String {
    const OPENING: usize = 4;
    let is_wanted = |line: &str| {
        let line = line.to_lowercase();
        words.iter().any(|word| line.contains(word))
    };
    // A part is wanted by its heading as much as by its text: "Acquisition" may never repeat the name.
    const FIRST: u8 = 0;
    const SECOND: u8 = 1;
    const LAST: u8 = 2;
    let has_the_name = |line: &str| !words.is_empty() && words.iter().all(|word| line.to_lowercase().contains(word));
    let mut turn: Vec<u8> = lines.iter().map(|line| if has_the_name(line) { FIRST } else { LAST }).collect();
    let starts: Vec<usize> = (0..lines.len()).filter(|index| lines[*index].starts_with("## ")).chain([lines.len()]).collect();
    turn.iter_mut().take(OPENING).for_each(|line| *line = FIRST);
    for part in starts.windows(2) {
        if lines[part[0]..part[1]].iter().any(|line| is_wanted(line)) {
            turn[part[0]..part[1]].iter_mut().for_each(|line| *line = SECOND.min(*line));
        }
    }
    // "Emerald | Route 119" in the table of a whole series, under the heading that says what it is a table of.
    for at in (0..lines.len()).filter(|at| is_row_of(&lines[*at], game)) {
        turn[at] = FIRST;
        if let Some(heading) = starts.iter().rev().find(|start| **start < at) {
            turn[*heading] = FIRST;
        }
    }
    let mut left = limit;
    let mut kept = Vec::new();
    // Then the rest, while it fits: nothing says the wiki used the owner's words.
    for pass in [FIRST, SECOND, LAST] {
        for (index, line) in lines.iter().enumerate().filter(|(index, _)| turn[*index] == pass) {
            let size = line.chars().count() + 1;
            if size > left {
                continue;
            }
            left -= size;
            kept.push(index);
        }
    }
    kept.sort_unstable();
    kept.into_iter().map(|index| lines[index].as_str()).collect::<Vec<_>>().join("\n")
}

/// One of its cells is the name of the game, or the end of it, as people of the series call it.
fn is_row_of(line: &str, game: &str) -> bool {
    let game = plain_words(without_one(game));
    let is_name = |words: Vec<String>| words.concat().chars().any(char::is_alphabetic) && game.ends_with(&words);
    line.contains(" | ") && line.split(" | ").any(|cell| is_name(plain_words(cell)))
}

fn pictures(page: &Html, base: &url::Url) -> Vec<Picture> {
    let boxes: HashSet<_> = page.select(&selector(INFOBOX)).map(|element| element.id()).collect();
    let mut seen = HashSet::new();
    let mut first = Vec::new();
    let mut others = Vec::new();
    for image in page.select(&selector("img")) {
        let inside = image.ancestors().any(|node| boxes.contains(&node.id()));
        // In the table of facts only the first is the thing itself; the others are icons of its numbers.
        let is_the_thing = inside && first.is_empty();
        if !is_the_thing && !is_large(image) {
            continue;
        }
        let Some(picture) = picture_of(image, base) else { continue };
        if !is_the_thing && is_icon(&picture.file) {
            continue;
        }
        if seen.insert(file_key(&picture.file)) {
            if is_the_thing { first.push(picture) } else { others.push(picture) }
        }
    }
    first.into_iter().chain(others).take(MAX_PICTURES).collect()
}

/// "Bone icon.png": drawn large beside what a creature drops, it is still not a picture of the creature.
fn is_icon(file: &str) -> bool {
    plain_words(file).iter().any(|word| word == "icon")
}

fn size(image: ElementRef) -> (Option<u32>, Option<u32>) {
    let read = |name: &str| image.attr(name).and_then(|value| value.parse().ok());
    (read("width"), read("height"))
}

fn is_large(image: ElementRef) -> bool {
    let (Some(width), Some(height)) = size(image) else { return false };
    width >= MIN_PICTURE_WIDTH && height > 0 && width <= height.saturating_mul(MAX_STRETCH)
}

fn picture_of(image: ElementRef, base: &url::Url) -> Option<Picture> {
    // Pages load pictures late: `src` is then a dot and the address is in `data-src`.
    let source = image.attr("data-src").or_else(|| image.attr("src")).filter(|source| !source.starts_with("data:"))?;
    let address = base.join(source).ok()?;
    let file = image.attr("data-image-name").map(str::to_string).or_else(|| file_of(&address))?;
    let drawn = [".svg", ".gif"].iter().any(|kind| file.to_lowercase().ends_with(kind));
    (!drawn).then(|| Picture { caption: caption_of(image, &file), address: address.into(), file })
}

/// `.../images/thumb/a/ab/Name.png/300px-Name.png` and `.../images/a/ab/Name.png/revision/latest` are `Name.png`.
fn file_of(address: &url::Url) -> Option<String> {
    let name = address.path_segments()?.find(|part| [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].iter().any(|kind| part.to_lowercase().ends_with(kind)))?;
    Some(crate::modules::browser::percent_decode(name))
}

fn caption_of(image: ElementRef, file: &str) -> String {
    const MAX_CHARS: usize = 120;
    let around = image.ancestors().take(6).filter_map(ElementRef::wrap).find(|element| matches!(element.value().name(), "figure" | "li") || element.value().classes().any(|class| class == "thumb"));
    let written = around.and_then(|element| element.select(&selector("figcaption, .thumbcaption, .gallerytext")).next()).map(text_of);
    let of_file = || file.rsplit_once('.').map_or(file, |(name, _)| name).replace('_', " ");
    let caption = written.filter(|text| !text.is_empty()).or_else(|| image.attr("alt").map(clean_text).filter(|text| !text.is_empty())).unwrap_or_else(of_file);
    let caption = [".png", ".jpg", ".webp"].iter().fold(caption, |text, kind| text.trim_end_matches(kind).to_string());
    caption.chars().take(MAX_CHARS).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> url::Url {
        url::Url::parse("https://game.example/api.php").unwrap()
    }

    #[test]
    fn a_page_made_to_take_for_ever_is_not_read() {
        let deep = format!("{}{}", "<dl><dd>".repeat(2000), "a ".repeat(200_000));
        assert_eq!(read(&deep, &"https://a.example".parse().unwrap(), ""), Article::default());
        let long = format!("<p>{}</p>", "word ".repeat(200)).repeat(500);
        assert!(read(&long, &"https://a.example".parse().unwrap(), "").lines.iter().map(String::len).sum::<usize>() <= MAX_TEXT_CHARS);
    }

    #[test]
    fn what_the_wiki_says_to_its_editors_is_not_of_the_game() {
        let html = r#"<table><tr><td>This article needs a clean-up. <a href="/wiki/Template:Cleanup">x</a></td></tr></table><p>A boss.</p>"#;
        assert_eq!(read(html, &base(), "").lines, ["A boss."]);
    }

    #[test]
    fn the_thing_itself_comes_first_and_icons_stay_out() {
        let html = r#"<figure class="thumb"><img src="/images/thumb/a/ab/Old_Ruins.jpg/300px-Old_Ruins.jpg" width="300" height="200"><figcaption>Where it lies</figcaption></figure>
            <p>costs <img src="/images/Coin.png" width="14" height="14"></p>
            <aside class="portable-infobox"><img src="/images/Blade.png" alt="Blade"><img src="/images/Fire.png" width="18" height="18"></aside>
            <img src="/images/Bone_icon.png" width="128" height="128">
            <img src="/images/Line.png" width="600" height="20"><img src="/images/Old_Ruins.jpg" width="640" height="400">"#;
        let pictures = read(html, &base(), "").pictures;
        let found: Vec<(&str, &str)> = pictures.iter().map(|one| (one.file.as_str(), one.caption.as_str())).collect();
        assert_eq!(found, [("Blade.png", "Blade"), ("Old_Ruins.jpg", "Where it lies")]);
        assert_eq!(pictures[0].address, "https://game.example/images/Blade.png");
    }

    #[test]
    fn the_part_that_was_asked_survives_the_cut() {
        let html = format!("<p>A katana.</p><h2>Lore</h2><p>{}</p><h2>Location</h2><ul><li>Dropped by <b>Okina</b>, at the church.</li></ul><table class=\"navbox\"><tr><td>Swords</td></tr></table>", "long tale ".repeat(40));
        let lines = read(&html, &base(), "").lines;
        let text = excerpt(&lines, "", &["location".into()], 120);
        assert_eq!(text, "A katana.\n## Lore\n## Location\n- Dropped by Okina, at the church.");
        let list: Vec<String> = (0..50).map(|n| format!("- Lambda number {n} of the wall")).chain(["- Lambda Locator: find every cache".into()]).collect();
        assert!(excerpt(&list, "", &["lambda".into(), "locator".into()], 300).ends_with("- Lambda Locator: find every cache"), "at the end of a long list");
    }

    #[test]
    fn of_the_table_of_a_series_the_row_of_this_game_is_kept_first() {
        let framed = "<table><tr><th>Emerald</th><td><table><tr><td>Route 119</td></tr></table></td></tr></table>";
        assert_eq!(lines(&Html::parse_fragment(framed)), ["Emerald | Route 119"]);
        let row = |text: &str| text.to_string();
        let page = [row("a"), row("b"), row("c"), row("d"), row("## Diary"), "x".repeat(60), row("## Game locations"), row("Ruby | Sapphire | Route 118"), row("Emerald | Route 119"), row("Red | Trade")];
        assert_eq!(excerpt(&page, "Pokémon Emerald", &["feebas".into()], 46), "a\nb\nc\nd\n## Game locations\nEmerald | Route 119");
        assert!(is_row_of("Ruby | Sapphire | Route 118", "Pokémon Sapphire") && !is_row_of("3 | Sword", "Dark Souls 3"));
    }
}
