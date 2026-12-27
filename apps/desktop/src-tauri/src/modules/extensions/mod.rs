//! Extensões da comunidade (`mika-extension.json` v1): ler o manifesto de um repositório do GitHub,
//! mostrar o que ele pede e instalar as contribuições suportadas, fixadas no commit que o usuário viu.

mod channels;
mod manifest;
pub(crate) mod source;
mod store;

pub use channels::modules;
