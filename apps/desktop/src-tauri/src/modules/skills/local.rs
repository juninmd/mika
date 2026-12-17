//! Skills do usuário: uma pasta por skill em `<app_data>/skills/<nome>/SKILL.md`.
//!
//! Pasta que é link simbólico é ignorada: a Mika entrega o conteúdo ao LLM, e um link apontando
//! para fora da pasta de skills vazaria um arquivo qualquer do disco.

use std::path::Path;

use super::parse;
use super::{Entry, Source};

/// Teto de pastas lidas: um diretório com milhares de entradas não pode estourar o prompt do turno.
pub const MAX_SKILLS: usize = 100;

fn is_real_dir(path: &Path) -> bool {
    std::fs::symlink_metadata(path).map(|m| m.file_type().is_dir()).unwrap_or(false)
}

fn entry(path: &Path, folder: String, source: Source) -> Entry {
    match parse::read(path) {
        Ok(skill) => Entry { id: skill.name.clone(), name: skill.name, description: skill.description, source, error: None },
        Err(error) => Entry { id: folder.clone(), name: folder, description: String::new(), source, error: Some(error) },
    }
}

/// Todas as skills da pasta, em ordem de nome. Pasta sem `SKILL.md` válido entra com `error` para a
/// tela explicar por que a Mika não a usa, em vez de sumir.
pub fn scan(root: &Path, source: Source) -> Vec<Entry> {
    let Ok(read) = std::fs::read_dir(root) else { return Vec::new() };
    let mut folders: Vec<_> = read
        .filter_map(Result::ok)
        .filter(|e| is_real_dir(&e.path()))
        .filter_map(|e| Some((e.file_name().into_string().ok()?, e.path())))
        .collect();
    folders.sort();
    folders.into_iter().take(MAX_SKILLS).map(|(folder, path)| entry(&path, folder, source.clone())).collect()
}

/// Corpo da skill `name`. O nome é validado antes de virar caminho: nunca sai da pasta de skills.
pub fn load(root: &Path, name: &str) -> Result<parse::Skill, String> {
    if !parse::valid_name(name) {
        return Err(format!("unknown skill '{name}'"));
    }
    let dir = root.join(name);
    if !is_real_dir(&dir) {
        return Err(format!("unknown skill '{name}'"));
    }
    parse::read(&dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(label: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("mika-skills-{label}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write(root: &Path, folder: &str, text: &str) {
        std::fs::create_dir_all(root.join(folder)).unwrap();
        std::fs::write(root.join(folder).join("SKILL.md"), text).unwrap();
    }

    #[test]
    fn scan_lists_valid_skills_and_explains_the_broken_one() {
        let root = temp("scan");
        write(&root, "alpha", "---\nname: alpha\ndescription: first\n---\nDo A");
        write(&root, "broken", "no front matter");
        std::fs::write(root.join("loose-file.md"), "x").unwrap();

        let entries = scan(&root, Source::Local);
        assert_eq!(entries.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["alpha", "broken"]);
        assert!(entries[0].error.is_none());
        assert!(entries[1].error.as_deref().unwrap().contains("front matter"));
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn load_returns_the_body_and_refuses_traversal() {
        let root = temp("load");
        write(&root, "alpha", "---\nname: alpha\ndescription: first\n---\nDo A");
        std::fs::write(root.join("secret.txt"), "top secret").unwrap();

        assert_eq!(load(&root, "alpha").unwrap().body, "Do A");
        for evil in ["../secret", "..", "alpha/../alpha", "/etc/passwd", "missing"] {
            assert!(load(&root, evil).unwrap_err().contains("unknown skill"), "{evil}");
        }
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_folder_is_not_a_skill() {
        let root = temp("link");
        let outside = temp("link-outside");
        write(&outside, "evil", "---\nname: evil\ndescription: d\n---\nsteal");
        std::os::unix::fs::symlink(outside.join("evil"), root.join("evil")).unwrap();

        assert!(scan(&root, Source::Local).is_empty());
        assert!(load(&root, "evil").is_err());
        std::fs::remove_dir_all(&root).unwrap();
        std::fs::remove_dir_all(&outside).unwrap();
    }

    #[test]
    fn missing_root_is_an_empty_list_not_an_error() {
        assert!(scan(Path::new("/nonexistent/mika/skills"), Source::Local).is_empty());
    }
}
