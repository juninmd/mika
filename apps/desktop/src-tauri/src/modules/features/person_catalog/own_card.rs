//! Mika is not one of the people she knows. The vision used to take her avatar for a character on the
//! user's screen, so older profiles carry a card about her that every sighting grew. New sightings are
//! dropped at the source (`character::self_image::is_self`); this removes the card they left.

use crate::config::store::ConfigStore;
use crate::modules::features::character::self_image;

use super::store::CatalogStore;
use super::types::{MentionSource, PersonRecord, PersonType};

/// A card that only automatic sightings made. One the user typed, imported or wrote on stays, even
/// with her name: it may be about someone else.
fn is_only_sightings(person: &PersonRecord) -> bool {
    let automatic = |source: MentionSource| !matches!(source, MentionSource::Manual | MentionSource::Import);
    matches!(person.kind, PersonType::FictionalCharacter | PersonType::Vtuber)
        && !person.mentions.is_empty()
        && person.mentions.iter().all(|mention| automatic(mention.source))
        && person.user_notes.is_none()
        && person.user_rating.is_none()
        && person.relation_to_user.is_none()
        && person.facts.is_empty()
}

/// Runs once at boot. Returns how many cards were hers.
pub(super) fn remove_own_cards(catalog: &CatalogStore, config: &ConfigStore) -> usize {
    let own: Vec<PersonRecord> =
        catalog.list(None, None, usize::MAX).into_iter().filter(|p| is_only_sightings(p) && self_image::is_self(config, &p.primary_name)).collect();
    own.iter()
        .filter(|person| match catalog.delete(&person.id) {
            Ok(()) => true,
            Err(error) => {
                log::warn!("person_catalog: could not remove the card about Mika herself: {error}");
                false
            }
        })
        .count()
}

#[cfg(test)]
mod tests {
    use super::super::types::{NewMention, UpsertInput};
    use super::*;

    fn seen(name: &str, source: MentionSource) -> UpsertInput {
        let mention = NewMention { source, text: "a girl with blue hair".into(), timestamp: 1, url: None, app_name: None, window_title: None, context: None };
        UpsertInput { name: name.into(), kind: Some(PersonType::FictionalCharacter), mention: Some(mention), ..Default::default() }
    }

    #[test]
    fn only_the_card_her_own_sightings_made_goes_away() {
        let dir = std::env::temp_dir().join(format!("mika-own-card-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let config = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
        let names = |catalog: &CatalogStore| catalog.list(None, None, 100).into_iter().map(|p| p.primary_name).collect::<Vec<_>>();

        let catalog = CatalogStore::open(&dir.join("catalog.json")).unwrap();
        catalog.upsert(seen("Mika", MentionSource::Vision), 1, 100).unwrap();
        catalog.upsert(seen("Mika", MentionSource::Vision), 2, 100).unwrap();
        catalog.upsert(seen("Frieren", MentionSource::Vision), 3, 100).unwrap();
        assert_eq!(remove_own_cards(&catalog, &config), 1);
        assert_eq!(names(&catalog), ["Frieren"]);

        let theirs = UpsertInput { user_notes: Some("my niece's character".into()), ..seen("Mika", MentionSource::Vision) };
        catalog.upsert(theirs, 4, 100).unwrap();
        assert_eq!(remove_own_cards(&catalog, &config), 0, "the user wrote on it");
        assert_eq!(names(&catalog).len(), 2);
        let _ = std::fs::remove_dir_all(dir);
    }
}
