//! Tool `weather`: the forecast of a place, read from Open-Meteo (no key; free for non-commercial use, data
//! under CC BY 4.0, hence the name of the source on the card). The card is drawn by `live_cards` from what
//! this answers.
//!
//! [`feed`] is the only one that knows the shape of the source, [`tool`] picks what was asked for.

mod feed;
mod states;
mod tool;

pub(crate) use tool::register;
