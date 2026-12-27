//! Download de arquivo de modelo com URL de revisão fixa e hash medido: o que Phonon, Pocket TTS e
//! Kokoro têm em comum. Escreve num `.part` único e só faz o `rename` com o hash conferido, então um
//! download interrompido ou adulterado nunca vira um cache que parece pronto. As mensagens são de
//! quem chama: aqui o erro só diz o que aconteceu.

use std::path::{Path, PathBuf};

use sha1::{Digest, Sha1};
use sha2::Sha256;

use crate::config::store::ConfigStore;
use crate::modules::privacy::assert_network_allowed;
use crate::modules::settings::tf;

/// Teto do download inteiro: o maior arquivo (672 MB) cabe numa conexão de 4 Mbps. Quem corta uma
/// conexão parada é o `read_timeout` do `fixed_endpoint_client`.
const DOWNLOAD_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(1800);

/// Como o arquivo baixado prova que é o arquivo medido.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Integrity {
    /// Arquivo LFS do Hugging Face.
    Sha256(&'static str),
    /// Arquivo pequeno fora do LFS: a API só publica o `blobId`, o SHA-1 do blob git.
    GitBlobSha1(&'static str),
}

impl Integrity {
    pub fn digest(self) -> &'static str {
        match self {
            Self::Sha256(value) | Self::GitBlobSha1(value) => value,
        }
    }
}

#[derive(Debug)]
pub enum FetchError {
    /// Recusado pela política de rede; a mensagem já é a do usuário.
    Blocked(String),
    Write { path: PathBuf, detail: String },
    Status(u16),
    Transport(String),
    DigestMismatch,
}

impl FetchError {
    /// Texto dos provedores sem gate, com o nome do motor e do arquivo.
    pub fn message(&self, engine: &str, file: &str, locale: &str) -> String {
        let failed = |detail: &str| tf("voice.tts.localModel.downloadFailed", locale, &[("engine", engine), ("file", file), ("detail", detail)]);
        match self {
            Self::Blocked(message) => message.clone(),
            Self::Status(status) => failed(&format!("HTTP {status}")),
            Self::Transport(detail) => failed(detail),
            Self::DigestMismatch => tf("voice.tts.localModel.digestMismatch", locale, &[("engine", engine), ("file", file)]),
            Self::Write { path, detail } => tf(
                "voice.tts.localModel.writeFailed",
                locale,
                &[("engine", engine), ("path", &path.display().to_string()), ("detail", detail)],
            ),
        }
    }
}

pub struct PinnedFile<'a> {
    pub url: String,
    pub target: &'a Path,
    pub integrity: Integrity,
    /// Rótulo do chamador na política de rede.
    pub purpose: &'a str,
    /// Token do Hugging Face; vazio = sem cabeçalho.
    pub token: &'a str,
}

/// SHA-1 do blob git: `sha1("blob {len}\0" + bytes)`.
pub fn git_blob_sha1(bytes: &[u8]) -> String {
    let mut hasher = Sha1::new();
    hasher.update(format!("blob {}\0", bytes.len()).as_bytes());
    hasher.update(bytes);
    hex::encode(hasher.finalize())
}

fn write_error(path: &Path, error: std::io::Error) -> FetchError {
    FetchError::Write { path: path.to_path_buf(), detail: error.to_string() }
}

fn part_path(target: &Path) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let mut name = target.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{}-{}.part", std::process::id(), COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    target.with_file_name(name)
}

/// Baixa o arquivo se ele ainda não está no disco.
pub async fn ensure(file: &PinnedFile<'_>, store: &ConfigStore) -> Result<(), FetchError> {
    if file.target.is_file() {
        return Ok(());
    }
    assert_network_allowed(store, &file.url, file.purpose).map_err(FetchError::Blocked)?;
    if let Some(parent) = file.target.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| write_error(parent, e))?;
    }
    let part = part_path(file.target);
    let result = match stream_and_verify(file, &part).await {
        Ok(()) => tokio::fs::rename(&part, file.target).await.map_err(|e| write_error(file.target, e)),
        Err(error) => Err(error),
    };
    if result.is_err() {
        let _ = tokio::fs::remove_file(&part).await;
    }
    result
}

async fn stream_and_verify(file: &PinnedFile<'_>, part: &Path) -> Result<(), FetchError> {
    let mut request = crate::modules::privacy::fixed_endpoint_client().get(&file.url).timeout(DOWNLOAD_TIMEOUT);
    if !file.token.is_empty() {
        request = request.bearer_auth(file.token);
    }
    let response = request.send().await.map_err(|e| FetchError::Transport(e.to_string()))?;
    if !response.status().is_success() {
        return Err(FetchError::Status(response.status().as_u16()));
    }
    if write_stream(response, part, file.integrity).await? != file.integrity.digest() {
        return Err(FetchError::DigestMismatch);
    }
    Ok(())
}

/// Escreve o corpo em `part` e devolve o hash do que foi escrito.
async fn write_stream(response: reqwest::Response, part: &Path, integrity: Integrity) -> Result<String, FetchError> {
    use futures::StreamExt;
    use tokio::io::AsyncWriteExt;
    let mut file = tokio::fs::File::create(part).await.map_err(|e| write_error(part, e))?;
    let mut hasher = Sha256::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| FetchError::Transport(e.to_string()))?;
        hasher.update(&chunk);
        file.write_all(&chunk).await.map_err(|e| write_error(part, e))?;
    }
    file.flush().await.map_err(|e| write_error(part, e))?;
    drop(file);
    match integrity {
        Integrity::Sha256(_) => Ok(hex::encode(hasher.finalize())),
        // O prefixo do blob git leva o TAMANHO, então o SHA-1 só fecha depois do arquivo completo.
        Integrity::GitBlobSha1(_) => Ok(git_blob_sha1(&tokio::fs::read(part).await.map_err(|e| write_error(part, e))?)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Vetor conhecido do git: `git hash-object` de `"hello\n"` é este blob. Sem um valor externo
    /// medido, um SHA-1 "quase certo" passaria nos próprios testes.
    #[test]
    fn git_blob_sha1_matches_the_known_hash_object_vector() {
        assert_eq!(git_blob_sha1(b"hello\n"), "ce013625030ba8dba906f756967f9e9ca394464a");
        assert_eq!(git_blob_sha1(b""), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
    }
}
