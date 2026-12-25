//! Feature `unit_converter` — deterministic unit conversion tool, native from the first commit.
//!
//! [`table`] holds canonical units and aliases for nine dimensions; [`units`] performs pure
//! conversions with named errors; [`tool`] exposes `unit_converter` to the process tool registry
//! without config or `AppHandle`. The tool catalog discovers and lists it automatically.

mod table;
mod tool;
mod units;

#[cfg(test)]
mod tests;

pub(crate) use tool::register_tools;
