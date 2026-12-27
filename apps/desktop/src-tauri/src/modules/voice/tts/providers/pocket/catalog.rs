//! Catálogo FECHADO do Pocket TTS (Kyutai) em português: dois tamanhos do modelo e as vozes que a
//! Mika oferece. Repositório, revisão (commit) e hash de cada arquivo são fixos.
//!
//! Pesos e vozes são CC BY 4.0 (atribuição em `LICENSE-ASSETS.md`). O repositório usado é o público,
//! sem o codificador que clona voz: o app só fala com as vozes deste arquivo. As três são de
//! gravações do VCTK (CC BY 4.0), de falantes que cederam a voz para isso.

use crate::modules::voice::tts::providers::pinned_file::Integrity;

pub const DEFAULT_MODEL: &str = "portuguese";
pub const DEFAULT_VOICE: &str = "vera";

const REPO: &str = "kyutai/pocket-tts-without-voice-cloning";
const REVISION: &str = "0fc18535ef60b43603130f82832a2b6dbbe6b04b";
const TOKENIZER: Integrity = Integrity::Sha256("b33e269f7f042a763080d71ba087d74d2f6759674b238a723c028e436b1a25ab");

#[derive(Clone, Copy, Debug)]
pub struct PocketVoice {
    /// Chave de config (`voice.pocketVoice`) e nome do arquivo.
    pub key: &'static str,
    pub sha256: &'static str,
}

#[derive(Clone, Copy, Debug)]
pub struct PocketModel {
    /// Chave de config (`voice.pocketModel`) e pasta em `languages/` no repositório.
    pub key: &'static str,
    /// O que muda na rede entre os dois tamanhos.
    pub layers: usize,
    pub weights_sha256: &'static str,
    /// A voz é o estado interno DESTE modelo: o arquivo de um tamanho não serve no outro.
    pub voices: [PocketVoice; 3],
}

pub const MODELS: [PocketModel; 2] = [
    PocketModel {
        key: DEFAULT_MODEL,
        layers: 6,
        weights_sha256: "28e20f32515ba8bd0eaec69671f11f8921414fcdc375aa072fa09f46cc1057c5",
        voices: [
            PocketVoice { key: "vera", sha256: "8f802122e2970eb3ae7f193ba3b6604f8da3cc4d59f932e5b30a6fae995dfdeb" },
            PocketVoice { key: "anna", sha256: "6933387edee7aee630834fe2e8bd40a4bf73b5e364da997388fd5de1cb8f5b5d" },
            PocketVoice { key: "eve", sha256: "86840ca3163b6050212ff37e9048575581aff75b74fb40d74ae2f52e6366fc7a" },
        ],
    },
    PocketModel {
        key: "portuguese_24l",
        layers: 24,
        weights_sha256: "ce7911fe914d055e55dcb8dcc973f735d9f51d09fe6fec4fe35d80ac2c9d9670",
        voices: [
            PocketVoice { key: "vera", sha256: "bf72dd5a85de2a23d51ef2b0541c4ff0ed09f87708ea92d7068ce5c84ac6aed5" },
            PocketVoice { key: "anna", sha256: "ca4ca4a9f77b4b74315a4ea584792b03aed138af456d1b7dddcbd5d2c4cc4243" },
            PocketVoice { key: "eve", sha256: "7a48ddb121acae875cd2d12f525b5ed7e0b2244adc6bb5b1bd78fec9c401d73b" },
        ],
    },
];

/// Um arquivo do checkpoint: nome dentro da pasta do modelo e hash medido.
pub struct FileSpec {
    pub name: String,
    pub integrity: Integrity,
}

impl PocketModel {
    pub fn voice(&self, key: &str) -> Option<&PocketVoice> {
        self.voices.iter().find(|voice| voice.key == key)
    }

    pub fn weights(&self) -> FileSpec {
        FileSpec { name: "model.safetensors".into(), integrity: Integrity::Sha256(self.weights_sha256) }
    }

    pub fn tokenizer(&self) -> FileSpec {
        FileSpec { name: "tokenizer.json".into(), integrity: TOKENIZER }
    }

    pub fn url(&self, file: &FileSpec) -> String {
        format!("https://huggingface.co/{REPO}/resolve/{REVISION}/languages/{}/{}", self.key, file.name)
    }
}

impl PocketVoice {
    pub fn file(&self) -> FileSpec {
        FileSpec { name: format!("embeddings/{}.safetensors", self.key), integrity: Integrity::Sha256(self.sha256) }
    }
}

/// `None` para chave fora do catálogo: o chamador devolve erro nomeado, nunca troca de voz calado.
pub fn model(key: &str) -> Option<&'static PocketModel> {
    MODELS.iter().find(|model| model.key == key)
}
