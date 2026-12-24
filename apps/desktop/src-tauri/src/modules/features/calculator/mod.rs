//! Feature `calculator` em Rust — tool determinística de aritmética, nativa desde o primeiro commit.
//!
//! [`eval`] guarda tokenizador + parser recursivo puro (com tetos de tamanho e aninhamento);
//! [`tool`] expõe a tool `calculator` ao registro de tools do processo, sem config nem `AppHandle`.
//! O catálogo de tools (`mika:tools-list`/`tool_catalog`) já descobre e mostra a tool sozinho.

mod eval;
mod tool;

pub(crate) use eval::format_number;
pub(crate) use tool::register_tools;
