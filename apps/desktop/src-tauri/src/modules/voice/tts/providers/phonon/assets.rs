//! Download/cache dos checkpoints Phonon, sob demanda, em `<cache>/phonon/<modelo>/`.
//!
//! **Nada é embarcado.** O instalador não carrega peso nenhum: os quatro arquivos vêm do Hugging
//! Face na primeira síntese, na revisão fixa do [`catalog`] e com a integridade conferida no
//! streaming (SHA-256 para LFS, SHA-1 do blob git para os JSON pequenos), por [`pinned_file`].
//!
//! **Gate do Hugging Face.** Os modelos 40m são CC BY-NC e vivem atrás do gate do repositório.
//! O token fica em `apiKeys.huggingFace` (namespace de credenciais do store, cifrado como qualquer
//! chave) e vai como `Authorization: Bearer` só quando existe. 401/403 viram erro NOMEADO que manda
//! aceitar os termos na página do modelo e informar um token — nunca silêncio, nunca áudio falso.

use std::path::{Path, PathBuf};

use crate::config::locale::app_locale;
use crate::config::store::ConfigStore;
use crate::modules::settings::tf;
use crate::modules::voice::tts::providers::pinned_file::{self, FetchError, PinnedFile};

use super::catalog::{self, FileSpec, PhononModel};

const CACHE_SUBDIR: &str = "phonon";
/// Caminho da credencial no store. `apiKeys.` é o prefixo cifrado (ver `config/store.rs`).
pub const HF_TOKEN_PATH: &str = "apiKeys.huggingFace";

fn msg(locale: &str, key: &str, vars: &[(&str, &str)]) -> String {
    tf(key, locale, vars)
}

/// Pasta do checkpoint. `cache_dir` chega como `<app_data>/supertonic` (mesmo argumento que
/// Supertonic/Piper recebem de `speak_tool`); a subpasta própria evita dividir diretório com outro
/// provedor.
pub fn model_dir(cache_dir: &Path, model: &PhononModel) -> PathBuf {
    cache_dir.join(CACHE_SUBDIR).join(model.key)
}

/// Token do Hugging Face — só o usuário o fornece; vazio significa "sem token" (modelo público
/// segue, modelo com gate falha no 401 com instrução).
pub fn hf_token(store: &ConfigStore) -> String {
    store.get(HF_TOKEN_PATH).and_then(|value| value.as_str().map(|text| text.trim().to_string())).unwrap_or_default()
}

/// Se o modelo já está completo no disco. NUNCA baixa (usado por status / pré-carregamento).
pub fn installed(cache_dir: &Path, model: &PhononModel) -> bool {
    let dir = model_dir(cache_dir, model);
    model.files.iter().all(|file| dir.join(file.name).is_file())
}

/// Baixa (se ausente) os quatro arquivos e devolve a pasta do checkpoint.
pub async fn ensure_model(model: &PhononModel, cache_dir: &Path, store: &ConfigStore) -> Result<PathBuf, String> {
    let locale = app_locale(store);
    let dir = model_dir(cache_dir, model);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| msg(&locale, "voice.tts.phonon.writeFailed", &[("path", &dir.display().to_string()), ("detail", &e.to_string())]))?;
    if installed(cache_dir, model) {
        return Ok(dir);
    }
    log::info!("Phonon TTS: preparando {} ({})", model.key, model.license.label());
    let token = hf_token(store);
    for file in &model.files {
        let target = dir.join(file.name);
        if !target.is_file() {
            download_to_file(model, file, &token, &target, store, &locale).await?;
        }
    }
    Ok(dir)
}

fn download_error(locale: &str, model: &PhononModel, file: &FileSpec, detail: &str) -> String {
    msg(locale, "voice.tts.phonon.downloadFailed", &[("model", model.key), ("file", file.name), ("detail", detail)])
}

/// 401/403 num modelo com gate: o usuário precisa aceitar os termos e informar um token. A mensagem
/// nomeia os dois passos e a página — nada de "download falhou: HTTP 401".
fn gated_error(locale: &str, model: &PhononModel) -> String {
    msg(locale, "voice.tts.phonon.gated", &[("model", model.key), ("url", &catalog::page(model))])
}

async fn download_to_file(
    model: &PhononModel,
    file: &FileSpec,
    token: &str,
    target: &Path,
    store: &ConfigStore,
    locale: &str,
) -> Result<(), String> {
    let pinned = PinnedFile { url: catalog::url(model, file.name), target, integrity: file.integrity, purpose: "phonon-tts", token };
    pinned_file::ensure(&pinned, store).await.map_err(|error| match error {
        FetchError::Blocked(message) => message,
        FetchError::Status(401 | 403) if model.gated => gated_error(locale, model),
        FetchError::Status(status) => download_error(locale, model, file, &format!("HTTP {status}")),
        FetchError::Transport(detail) => download_error(locale, model, file, &detail),
        FetchError::DigestMismatch => msg(locale, "voice.tts.phonon.digestMismatch", &[("file", file.name)]),
        FetchError::Write { path, detail } => {
            msg(locale, "voice.tts.phonon.writeFailed", &[("path", &path.display().to_string()), ("detail", &detail)])
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installed_needs_every_file_and_never_downloads() {
        let dir = std::env::temp_dir().join(format!("mika-phonon-installed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let model = catalog::model(catalog::DEFAULT_MODEL).unwrap();
        assert!(!installed(&dir, model));
        for file in &model.files[..model.files.len() - 1] {
            let path = model_dir(&dir, model).join(file.name);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, b"x").unwrap();
        }
        assert!(!installed(&dir, model), "falta a voz: nada para carregar");
        std::fs::write(model_dir(&dir, model).join(model.files[3].name), b"x").unwrap();
        assert!(installed(&dir, model));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn gated_error_names_the_model_page_code_and_next_step() {
        let model = catalog::model("phonon-40m-pt").unwrap();
        let text = gated_error("pt-BR", model);
        assert!(text.contains("phonon-40m-pt"), "{text}");
        assert!(text.contains("https://huggingface.co/gradium/phonon-40m-pt"), "{text}");
        assert!(text.to_lowercase().contains("token"), "{text}");
    }
}
