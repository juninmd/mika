//! Maps with the places players marked on them. The markers come from the wiki, in the units of its own
//! picture; they leave here as a percentage of it, so a smaller copy of the picture does not move them.

use serde_json::Value;

use super::web::Web;
use super::wiki::Wiki;

/// How many maps of a wiki are looked at: a request each fifty, and a few wikis have one for each room.
const MAPS_READ: &str = "50";
const MAX_MARKERS: usize = 60;
const MAX_NAME_CHARS: usize = 60;
const MAX_DETAIL_CHARS: usize = 240;
/// Of all the details of a map: a card has a size, and the names come first.
const MAX_DETAILS_BYTES: usize = 4000;
/// Words of a question that name no place.
const MIN_WORD: usize = 3;

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Marker {
    pub(super) x: f64,
    pub(super) y: f64,
    pub(super) title: String,
    pub(super) detail: String,
    pub(super) kind: String,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Map {
    pub(super) title: String,
    pub(super) picture: String,
    pub(super) url: String,
    pub(super) markers: Vec<Marker>,
}

/// The maps of a wiki that has them.
pub(super) async fn of_wiki(web: &dyn Web, wiki: &Wiki) -> Vec<Map> {
    let Some(space) = wiki.maps.map(|space| space.to_string()) else { return Vec::new() };
    let query = [("action", "query"), ("generator", "allpages"), ("gapnamespace", space.as_str()), ("gaplimit", MAPS_READ), ("prop", "revisions|info"), ("rvprop", "content"), ("rvslots", "main"), ("inprop", "url")];
    let answer = wiki.ask(web, &query).await.unwrap_or_default();
    answer["query"]["pages"].as_array().into_iter().flatten().filter_map(read_map).filter(|map| !is_of_a_trial(&map.title)).collect()
}

/// The wiki keeps the map of the version from before the game was out: the same names in other places, and
/// more marked than on the real one.
fn is_of_a_trial(title: &str) -> bool {
    const TRIALS: [&str; 5] = ["test", "alpha", "beta", "demo", "prototype"];
    words_of(title).iter().any(|word| TRIALS.contains(&word.as_str()))
}

/// The map that answers, and whether it only shows places the page names. Without words it is the one of the game.
pub(super) fn about(maps: &[Map], words: &str, page: &str) -> Option<(Map, bool)> {
    if words.is_empty() {
        return largest(maps.to_vec()).map(|map| (map, false));
    }
    showing(maps.to_vec(), words).map(|map| (map, false)).or_else(|| mentioned(maps.to_vec(), page).map(|map| (map, true)))
}

/// The one with the most places, for who asked for the map of the game.
fn largest(maps: Vec<Map>) -> Option<Map> {
    maps.into_iter().max_by_key(|map| map.markers.len()).map(cut)
}

/// The map with places that a page about the thing names: an item is rarely marked, the church where it
/// lies is. Names of one word are left out, they are in any text, and so are the ones several maps have ("T
/// Spawn"): they are no place in particular. As it is written, or "a short burst" would be the corridor "A Short".
fn mentioned(maps: Vec<Map>, page: &str) -> Option<Map> {
    let maps_with = |name: &str| maps.iter().filter(|map| map.markers.iter().any(|marker| marker.title.trim() == name)).count();
    let is_named = |name: &str| name.contains(' ') && page.contains(name) && maps_with(name) == 1;
    of_markers(&maps, |marker| is_named(marker.title.trim()))
}

/// The map that has what is wanted, or is all about it. Without a match there is none: a map that does not
/// show the thing would be read as if it did.
fn showing(maps: Vec<Map>, wanted: &str) -> Option<Map> {
    let words = words_of(wanted);
    if words.is_empty() {
        return None;
    }
    // Every word somewhere in it: half a name is another place.
    let has_all = |text: &str| {
        let found = words_of(text);
        words.iter().all(|word| found.contains(word))
    };
    if let Some(whole) = largest(maps.iter().filter(|map| has_all(&map.title)).cloned().collect()) {
        return Some(whole);
    }
    // "Palace, Mirage": the place, in the map with that name.
    for map in &maps {
        let of_map = words_of(&map.title);
        let place: Vec<&String> = words.iter().filter(|word| !of_map.contains(word)).collect();
        let is_named = !of_map.is_empty() && !place.is_empty() && of_map.iter().all(|word| words.contains(word));
        let is_there = |marker: &Marker| place.iter().all(|word| words_of(&marker.title).contains(word));
        if let Some(found) = of_markers(std::slice::from_ref(map), is_there).filter(|_| is_named) {
            return Some(found);
        }
    }
    let by_name = |marker: &Marker| has_all(&marker.title);
    let by_what_is_there = |marker: &Marker| has_all(&format!("{} {} {}", marker.title, marker.detail, marker.kind));
    of_markers(&maps, by_name).or_else(|| of_markers(&maps, by_what_is_there))
}

/// Of the maps with a marker that `fits`, the one that shows the most of the world, with those alone.
fn of_markers(maps: &[Map], fits: impl Fn(&Marker) -> bool) -> Option<Map> {
    let map = maps.iter().filter(|map| map.markers.iter().any(&fits)).max_by_key(|map| map.markers.len())?;
    let markers = map.markers.iter().filter(|marker| fits(marker)).cloned().collect();
    Some(cut(Map { markers, ..map.clone() }))
}

fn cut(mut map: Map) -> Map {
    map.markers.truncate(MAX_MARKERS);
    let mut left = MAX_DETAILS_BYTES;
    for marker in &mut map.markers {
        match left.checked_sub(marker.detail.len()) {
            Some(rest) => left = rest,
            None => marker.detail.clear(),
        }
    }
    map
}

pub(super) fn words_of(text: &str) -> Vec<String> {
    const JOINING: [&str; 6] = ["the", "and", "for", "from", "with", "location"];
    text.to_lowercase().replace('\'', "").split(|c: char| !c.is_alphanumeric()).filter(|word| word.len() >= MIN_WORD && !JOINING.contains(word)).map(str::to_string).collect()
}

fn read_map(page: &Value) -> Option<Map> {
    let written = page["revisions"][0]["slots"]["main"]["content"].as_str()?;
    let map: Value = serde_json::from_str(written).ok()?;
    let kind_of = |id: &Value| map["categories"].as_array().into_iter().flatten().find(|one| one["id"] == *id).and_then(|one| one["name"].as_str()).unwrap_or_default().to_string();
    let frame = Frame::of(&map)?;
    let markers = map["markers"].as_array()?.iter().filter_map(|marker| {
        let (x, y) = frame.place(&marker["position"])?;
        let popup = &marker["popup"];
        let short = |text: &str, most: usize| without_markup(text).chars().take(most).collect::<String>();
        let detail = short(popup["description"].as_str().unwrap_or_default(), MAX_DETAIL_CHARS);
        Some(Marker { x, y, title: short(popup["title"].as_str()?, MAX_NAME_CHARS), detail, kind: short(&kind_of(&marker["categoryId"]), MAX_NAME_CHARS) })
    });
    let title = page["title"].as_str()?;
    Some(Map {
        title: title.split_once(':').map_or(title, |(_, name)| name).to_string(),
        picture: map["mapImage"].as_str()?.trim_start_matches("File:").to_string(),
        url: page["fullurl"].as_str()?.to_string(),
        markers: markers.collect(),
    })
}

/// How the numbers of a map lie on its picture.
struct Frame {
    low: (f64, f64),
    high: (f64, f64),
    row_first: bool,
    from_the_top: bool,
}

impl Frame {
    fn of(map: &Value) -> Option<Self> {
        let row_first = map["coordinateOrder"] == "yx";
        let bounds = &map["mapBounds"];
        let (low, high) = (pair(&bounds[0], row_first)?, pair(&bounds[1], row_first)?);
        let fits = high.0 > low.0 && high.1 > low.1;
        fits.then(|| Self { low, high, row_first, from_the_top: map["origin"] == "top-left" })
    }

    fn place(&self, position: &Value) -> Option<(f64, f64)> {
        let (x, y) = pair(position, self.row_first)?;
        let part = |value: f64, low: f64, high: f64| (value - low) / (high - low) * 100.0;
        let (x, y) = (part(x, self.low.0, self.high.0), part(y, self.low.1, self.high.1));
        let y = if self.from_the_top { y } else { 100.0 - y };
        // One outside the picture has nowhere to be drawn.
        [x, y].iter().all(|value| (0.0..=100.0).contains(value)).then(|| ((x * 100.0).round() / 100.0, (y * 100.0).round() / 100.0))
    }
}

fn pair(value: &Value, row_first: bool) -> Option<(f64, f64)> {
    let (first, second) = (value[0].as_f64()?, value[1].as_f64()?);
    Some(if row_first { (second, first) } else { (first, second) })
}

/// `[[Page|words]]` and `''words''` of the wiki as they are read there.
fn without_markup(text: &str) -> String {
    static LINK: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| regex::Regex::new(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]").expect("written here"));
    crate::modules::browser::clean_text(&LINK.replace_all(text, "$1").replace("'''", "").replace("''", ""))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn page(title: &str, map: Value) -> Value {
        json!({ "title": format!("Map:{title}"), "fullurl": "https://game.example/wiki/Map:A", "revisions": [{ "slots": { "main": { "content": map.to_string() } } }] })
    }

    fn map(order: &str, origin: &str) -> Value {
        json!({
            "mapImage": "File:Land.jpg", "coordinateOrder": order, "origin": origin, "mapBounds": if order == "yx" { json!([[0, 0], [100, 400]]) } else { json!([[0, 0], [400, 100]]) },
            "categories": [{ "id": "7", "name": "Merchant" }],
            "markers": [
                { "categoryId": "7", "position": if order == "yx" { json!([25, 100]) } else { json!([100, 25]) }, "popup": { "title": "Church of Elleh", "description": "Sells a ''[[Torch|small torch]]''." } },
                { "categoryId": "1", "position": [9999, 9999], "popup": { "title": "Nowhere" } },
            ],
        })
    }

    #[test]
    fn a_marker_falls_on_the_same_spot_however_the_wiki_counts() {
        for (order, origin, y) in [("xy", "bottom-left", 75.0), ("yx", "bottom-left", 75.0), ("xy", "top-left", 25.0)] {
            let read = read_map(&page("Land", map(order, origin))).unwrap();
            assert_eq!(read.markers, [Marker { x: 25.0, y, title: "Church of Elleh".into(), detail: "Sells a small torch.".into(), kind: "Merchant".into() }], "{order} {origin}");
            assert_eq!((read.title.as_str(), read.picture.as_str()), ("Land", "Land.jpg"));
        }
    }

    fn bigger() -> Value {
        let mut map = map("xy", "top-left");
        map["markers"][1] = json!({ "position": [10, 10], "popup": { "title": "Bandit", "description": "Near the Church of Elleh." } });
        map
    }

    #[test]
    fn only_a_map_that_shows_what_was_asked_is_used() {
        let maps = || vec![read_map(&page("Land", map("xy", "top-left"))).unwrap()];
        assert_eq!(showing(maps(), "small torch").unwrap().markers.len(), 1, "by what is there");
        assert_eq!(showing(maps(), "Church of Repose"), None, "half the name is another place");
        assert_eq!(showing(maps(), "the"), None);
        assert_eq!(showing(maps(), "Church of Elleh land").unwrap().markers.len(), 1, "a place and the name of its map");
        assert_eq!(showing(maps(), "Church of Repose land"), None);
        assert_eq!(showing(maps(), "land").unwrap().title, "Land", "the map is of the place itself");
        let mut small = maps().remove(0);
        small.title = "Tutorial".into();
        let both = [read_map(&page("Land", bigger())).unwrap(), small];
        let found = showing(both.to_vec(), "Church of Elleh").unwrap();
        assert_eq!(about(&both, "", "").unwrap().0.title, "Land", "the map of the game is the one with the most on it");
        assert_eq!((found.title.as_str(), found.markers.len()), ("Land", 1), "not the bandit who mentions the church");
        assert!(mentioned(maps(), "Sold by the merchant at the Church of Elleh.").is_some());
        assert_eq!(mentioned(maps(), "Dropped at the Church of Repose."), None);
        assert_eq!(mentioned(maps(), "Sold at the church of elleh."), None, "common words, not the name");
        let mut twin = maps().remove(0);
        twin.title = "Other".into();
        assert_eq!(mentioned([maps(), vec![twin]].concat(), "Sold at the Church of Elleh."), None, "it is on every map");
    }

    #[test]
    fn the_map_of_a_trial_version_is_told_from_the_one_of_the_game() {
        assert!(is_of_a_trial("Network Test") && is_of_a_trial("Hallownest (Beta)"));
        assert!(!is_of_a_trial("Lands Between") && !is_of_a_trial("Testament Hill"));
    }

    #[test]
    fn a_map_without_a_size_is_left_out() {
        let mut broken = map("xy", "top-left");
        broken["mapBounds"] = json!([[0, 0], [0, 0]]);
        assert_eq!(read_map(&page("Land", broken)), None);
    }
}
