//! Tool `market_quote`: exchange rates, indices, stocks and crypto, read from Yahoo Finance and put on
//! the desktop as an A2UI card. The model names the symbols and speaks the figures; everything on the
//! card is what the source answered, never what the model wrote.
//!
//! [`feed`] is the only one that knows the shape of the source, [`card`] draws, [`tool`] joins them.
//! [`watch`] keeps an eye on the ones the owner follows.

mod card;
mod feed;
mod tool;
mod watch;
mod watch_card;

pub(crate) use tool::register;
pub(crate) use watch::clear_all;
