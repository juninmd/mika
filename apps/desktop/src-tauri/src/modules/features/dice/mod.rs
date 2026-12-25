//! Feature `dice` em Rust — rolagens de dados justas, reproduzíveis por seed e sem efeitos colaterais.
//!
//! [`notation`] parseia notação clássica (`3d6+2`, `2d20kh1`, `4d6dl1`) com tetos de tamanho,
//! quantidade e faces; [`roll`] sorteia com o gerador do `rand` (CSPRNG do SO por padrão ou
//! `StdRng` determinístico quando há seed); [`tool`] expõe a tool `dice` ao registro do processo.
//! O catálogo de tools (`mika:tools-list`) já descobre e mostra a tool sozinho.

mod notation;
mod roll;
mod tool;

pub(crate) use tool::register_tools;
