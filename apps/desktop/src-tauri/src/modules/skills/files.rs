//! Arquivos de apoio de uma skill (`scripts/`, `references/`, `assets/`): o padrão Agent Skills manda o
//! `SKILL.md` apontar para eles e o modelo abrir só o que precisar.

use std::path::Path;

use super::parse::MAX_FILE_BYTES;

const MAX_LISTED: usize = 50;
const MAX_DEPTH: usize = 4;

fn walk(root: &Path, dir: &Path, depth: usize, found: &mut Vec<String>) {
    let mut entries: Vec<_> = std::fs::read_dir(dir).into_iter().flatten().flatten().collect();
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        // `file_type` não segue link: o que aponta para fora da skill nem aparece.
        let Ok(kind) = entry.file_type() else { continue };
        let path = entry.path();
        if found.len() >= MAX_LISTED {
            return;
        }
        if kind.is_dir() && depth < MAX_DEPTH {
            walk(root, &path, depth + 1, found);
        } else if kind.is_file() && path != root.join("SKILL.md") {
            let relative = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace('\\', "/");
            found.push(relative);
        }
    }
}

/// Caminhos relativos à pasta da skill, sem o `SKILL.md`.
pub fn list(dir: &Path) -> Vec<String> {
    let mut found = Vec::new();
    walk(dir, dir, 0, &mut found);
    found
}

/// Texto de um arquivo da skill. O caminho vem do modelo: resolvido, tem de continuar dentro dela.
pub fn read(dir: &Path, path: &str) -> Result<String, String> {
    let missing = || format!("the skill has no file '{path}'");
    let root = dunce::canonicalize(dir).map_err(|_| missing())?;
    let file = dunce::canonicalize(root.join(path)).map_err(|_| missing())?;
    if !file.starts_with(&root) || !file.is_file() {
        return Err(missing());
    }
    let size = std::fs::metadata(&file).map_err(|_| missing())?.len();
    if size > MAX_FILE_BYTES {
        return Err(format!("'{path}' is {size} bytes; the limit is {MAX_FILE_BYTES}"));
    }
    std::fs::read_to_string(&file).map_err(|_| format!("'{path}' is not a text file"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn support_files_are_listed_and_read_but_the_path_never_leaves_the_skill() {
        let base = std::env::temp_dir().join(format!("mika-skill-files-{}", uuid::Uuid::new_v4()));
        let dir = base.join("skill");
        std::fs::create_dir_all(dir.join("references")).unwrap();
        std::fs::write(dir.join("SKILL.md"), "x").unwrap();
        std::fs::write(dir.join("references/runbook.md"), "passo 1").unwrap();
        std::fs::write(base.join("secret"), "s").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(base.join("secret"), dir.join("link")).unwrap();

        assert_eq!(list(&dir), ["references/runbook.md"]);
        assert_eq!(read(&dir, "references/runbook.md").unwrap(), "passo 1");
        for bad in ["../secret", "link", "references", "missing", base.join("secret").to_str().unwrap()] {
            assert!(read(&dir, bad).is_err(), "{bad}");
        }
        std::fs::remove_dir_all(&base).unwrap();
    }
}
