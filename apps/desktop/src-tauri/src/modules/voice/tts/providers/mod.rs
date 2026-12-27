//! Um submódulo por provedor de TTS com gerador Rust real: `supertonic`, `piper` (subprocesso),
//! `phonon`, `pocket` e `kokoro` são locais; `remote` tem os quatro de nuvem (ElevenLabs/OpenAI/Azure/
//! Google). `pinned_file` e `local_speech` são o que mais de um provedor local usa.

pub mod kokoro;
mod local_speech;
pub mod phonon;
mod pinned_file;
pub mod piper;
pub mod pocket;
mod ptts_threads;
pub mod remote;
pub mod supertonic;
#[cfg(test)]
mod test_support;
