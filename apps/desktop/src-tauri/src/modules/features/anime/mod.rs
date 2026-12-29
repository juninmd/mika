//! Tool `anime`: when the next episode of something airs and what airs on a day, read from AniList (no key;
//! free for non-commercial use, hence the name of the source on the card). Only the title asked for leaves the
//! computer. The card is drawn by `live_cards` from what this answers.
//!
//! [`feed`] is the only one that knows the shape of the source, [`tool`] picks what was asked for.

mod feed;
mod tool;

pub(crate) use tool::register;
