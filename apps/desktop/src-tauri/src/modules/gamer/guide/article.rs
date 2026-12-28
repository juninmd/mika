//! What a page of a wiki says: its table of facts, its text and its pictures. It is a page from outside, so
//! everything here is bounded and comes out as plain text.

use std::collections::HashSet;

use scraper::{ElementRef, Html, Selector};

use super::wiki::file_key;
use crate::modules::browser::clean_text;

const MAX_FACTS: usize = 14;
const MAX_FACT_CHARS: usize = 80;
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
const NOISE: &str = "style, script, noscript, sup.reference, .references, .navbox, .toc, .mw-editsection, .noprint, .hatnote, .ambox, .gallery, [class*=\"infobox\"], #infoboxtable";
const INFOBOX: &str = "[class*=\"infobox\"], #infoboxtable";
const INFOBOX_ROWS: &str = ".pi-data, [class*=\"infobox\"] tr, #infoboxtable tr";

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Fact {
    pub(super) label: String,
    pub(super) value: String,
}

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

fn selector(css: &str) -> Selector {
    Selector::parse(css).expect("written here")
}

pub(super) fn read(html: &str, base: &url::Url) -> Article {
    if html.len() > MAX_HTML_BYTES {
        return Article::default();
    }
    let page = Html::parse_fragment(html);
    if page.tree.nodes().any(|node| !node.has_children() && node.ancestors().nth(MAX_DEPTH).is_some()) {
        return Article::default();
    }
    Article { facts: facts(&page), pictures: pictures(&page, base), lines: lines(&page) }
}

/// The text of an element without what is inside `<style>`, which some wikis put in the middle of a cell.
fn text_of(element: ElementRef) -> String {
    let hidden: HashSet<_> = element.select(&selector("style, script, sup.reference")).flat_map(|found| found.descendants().map(|node| node.id())).collect();
    let words: Vec<&str> = element.descendants().filter(|node| !hidden.contains(&node.id())).filter_map(|node| node.value().as_text().map(|text| &**text)).collect();
    clean_text(&words.join(" ")).replace(" ,", ",").replace(" .", ".").replace("( ", "(").replace(" )", ")")
}

fn facts(page: &Html) -> Vec<Fact> {
    let (label, value, cell) = (selector(".pi-data-label"), selector(".pi-data-value"), selector("th, td"));
    // The first table is of the thing itself; the ones after it are of what the page goes on to mention.
    let table = page.select(&selector(INFOBOX)).next().map(|element| element.id());
    let mut seen = HashSet::new();
    page.select(&selector(INFOBOX_ROWS))
        .filter(|row| row.ancestors().any(|node| Some(node.id()) == table))
        .filter_map(|row| {
            let (label, value) = match (row.select(&label).next(), row.select(&value).next()) {
                (Some(label), Some(value)) => (label, value),
                _ => {
                    let cells: Vec<ElementRef> = row.select(&cell).collect();
                    // Two names side by side are the titles of the columns below them.
                    let [label, value] = cells[..] else { return None };
                    if value.value().name() == "th" {
                        return None;
                    }
                    (label, value)
                }
            };
            Some(Fact { label: text_of(label).trim_end_matches(':').to_string(), value: text_of(value) })
        })
        .filter(|fact| [&fact.label, &fact.value].iter().all(|text| !text.is_empty() && text.chars().count() <= MAX_FACT_CHARS))
        // A table inside another gives the same row twice.
        .filter(|fact| seen.insert(fact.label.to_lowercase()))
        .take(MAX_FACTS)
        .collect()
}

fn lines(page: &Html) -> Vec<String> {
    let noise: HashSet<_> = page.select(&selector(NOISE)).map(|element| element.id()).collect();
    let mut left = MAX_TEXT_CHARS;
    page.select(&selector(BLOCKS))
        .filter(|element| !element.ancestors().any(|node| noise.contains(&node.id())) && !noise.contains(&element.id()))
        .filter_map(|element| {
            let name = element.value().name();
            // What is inside another block is a line of its own.
            if element.select(&selector(BLOCKS)).next().is_some() {
                return None;
            }
            let text = match name {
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

/// A page cut to `limit` characters: its beginning, then the parts that name what was asked.
pub(super) fn excerpt(lines: &[String], words: &[String], limit: usize) -> String {
    const OPENING: usize = 4;
    let is_wanted = |line: &str| {
        let line = line.to_lowercase();
        words.iter().any(|word| line.contains(word))
    };
    // A part is wanted by its heading as much as by its text: "Acquisition" may never repeat the name.
    let mut wanted = vec![false; lines.len()];
    let starts: Vec<usize> = (0..lines.len()).filter(|index| lines[*index].starts_with("## ")).chain([lines.len()]).collect();
    wanted.iter_mut().take(OPENING).for_each(|line| *line = true);
    for part in starts.windows(2) {
        if lines[part[0]..part[1]].iter().any(|line| is_wanted(line)) {
            wanted[part[0]..part[1]].fill(true);
        }
    }
    let mut left = limit;
    let mut kept = Vec::new();
    // Then the rest, while it fits: nothing says the wiki used the owner's words.
    for pass in [true, false] {
        for (index, line) in lines.iter().enumerate().filter(|(index, _)| wanted[*index] == pass) {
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
        if seen.insert(file_key(&picture.file)) {
            if is_the_thing { first.push(picture) } else { others.push(picture) }
        }
    }
    first.into_iter().chain(others).take(MAX_PICTURES).collect()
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

    fn fact(label: &str, value: &str) -> Fact {
        Fact { label: label.into(), value: value.into() }
    }

    #[test]
    fn a_page_made_to_take_for_ever_is_not_read() {
        let deep = format!("{}{}", "<dl><dd>".repeat(2000), "a ".repeat(200_000));
        assert_eq!(read(&deep, &"https://a.example".parse().unwrap()), Article::default());
        let long = format!("<p>{}</p>", "word ".repeat(200)).repeat(500);
        assert!(read(&long, &"https://a.example".parse().unwrap()).lines.iter().map(String::len).sum::<usize>() <= MAX_TEXT_CHARS);
    }

    #[test]
    fn facts_are_read_from_the_tables_of_the_wikis_there_are() {
        let portable = r#"<aside class="portable-infobox"><div class="pi-item pi-data"><h3 class="pi-data-label">Weight:</h3><div class="pi-data-value">6.5</div></div></aside>"#;
        let table = r#"<div class="infobox item"><table class="stat"><tr><th>Damage</th><td>85 <small>(Melee)</small></td></tr><tr><td colspan="2">Statistics</td></tr><tr><th>Attack Power</th><th>Damage Negation</th></tr></table></div>"#;
        let by_id = r#"<table id="infoboxtable"><tr><td id="infoboxsection">Season</td><td><style>.a{color:red}</style>Spring</td></tr></table>"#;
        let read = |html: &str| read(html, &base()).facts;
        assert_eq!(read(portable), [fact("Weight", "6.5")]);
        let another = r#"<aside class="portable-infobox"><div class="pi-data"><h3 class="pi-data-label">Source</h3><div class="pi-data-value">Elsewhere</div></div></aside>"#;
        assert_eq!(read(&format!("{portable}{another}")), [fact("Weight", "6.5")], "of another thing");
        assert_eq!(read(table), [fact("Damage", "85 (Melee)")]);
        assert_eq!(read(by_id), [fact("Season", "Spring")]);
    }

    #[test]
    fn the_thing_itself_comes_first_and_icons_stay_out() {
        let html = r#"<figure class="thumb"><img src="/images/thumb/a/ab/Old_Ruins.jpg/300px-Old_Ruins.jpg" width="300" height="200"><figcaption>Where it lies</figcaption></figure>
            <p>costs <img src="/images/Coin.png" width="14" height="14"></p>
            <aside class="portable-infobox"><img src="/images/Blade.png" alt="Blade"><img src="/images/Fire.png" width="18" height="18"></aside>
            <img src="/images/Line.png" width="600" height="20"><img src="/images/Old_Ruins.jpg" width="640" height="400">"#;
        let pictures = read(html, &base()).pictures;
        let found: Vec<(&str, &str)> = pictures.iter().map(|one| (one.file.as_str(), one.caption.as_str())).collect();
        assert_eq!(found, [("Blade.png", "Blade"), ("Old_Ruins.jpg", "Where it lies")]);
        assert_eq!(pictures[0].address, "https://game.example/images/Blade.png");
    }

    #[test]
    fn the_part_that_was_asked_survives_the_cut() {
        let html = format!("<p>A katana.</p><h2>Lore</h2><p>{}</p><h2>Location</h2><ul><li>Dropped by <b>Okina</b>, at the church.</li></ul><table class=\"navbox\"><tr><td>Swords</td></tr></table>", "long tale ".repeat(40));
        let lines = read(&html, &base()).lines;
        let text = excerpt(&lines, &["location".into()], 120);
        assert_eq!(text, "A katana.\n## Lore\n## Location\n- Dropped by Okina, at the church.");
    }
}
