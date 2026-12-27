//! `SKILL.md`: front matter mínimo (`name`, `description`) + corpo em markdown. Sem crate de YAML
//! de propósito: só duas chaves escalares contam, e um parser completo aceitaria o que a Mika
//! não vai usar (âncoras, tags, blocos aninhados).

use std::path::Path;

pub const MAX_FILE_BYTES: u64 = 64 * 1024;
pub const MAX_NAME_CHARS: usize = 64;
pub const MAX_DESCRIPTION_CHARS: usize = 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Skill {
    pub name: String,
    pub description: String,
    pub body: String,
}

/// Nome de skill = nome da pasta: `[a-z0-9-]`, 1..=64, sem hífen nas pontas. Vale também para o
/// nome pedido pelo modelo, então nunca contém separador de caminho.
pub fn valid_name(name: &str) -> bool {
    let len = name.chars().count();
    (1..=MAX_NAME_CHARS).contains(&len)
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !name.starts_with('-')
        && !name.ends_with('-')
}

fn unquote(value: &str) -> &str {
    let value = value.trim();
    for quote in ['"', '\''] {
        if let Some(inner) = value.strip_prefix(quote).and_then(|v| v.strip_suffix(quote)) {
            return inner;
        }
    }
    value
}

/// Separa o front matter do corpo. `None` se o arquivo não abre com `---`.
fn split_front_matter(text: &str) -> Option<(&str, &str)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let rest = text.strip_prefix("---")?.strip_prefix(['\n', '\r'])?;
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return Some((&rest[..offset], &rest[offset + line.len()..]));
        }
        offset += line.len();
    }
    None
}

/// Valor escalar de uma chave do TOPO (sem recuo): numa linha, em bloco (`>`, `|`) ou continuado nas
/// linhas recuadas seguintes. É como as skills publicadas escrevem descrições longas.
fn field(front: &str, key: &str) -> Option<String> {
    let mut lines = front.lines();
    let value = lines.find_map(|line| line.strip_prefix(key)?.trim_start().strip_prefix(':').map(str::trim))?;
    let more: Vec<&str> = lines.take_while(|line| line.trim().is_empty() || line.starts_with([' ', '\t'])).map(str::trim).collect();
    let block = value.starts_with(['>', '|']);
    let first = if block { "" } else { value };
    let separator = if value.starts_with('|') { "\n" } else { " " };
    let joined = std::iter::once(first).chain(more).filter(|part| !part.is_empty()).collect::<Vec<_>>().join(separator);
    Some(if block { joined } else { unquote(&joined).to_string() })
}

/// Lê um `SKILL.md`. `folder` é o nome da pasta: o `name` do arquivo tem de bater com ela, senão a
/// skill apareceria sob um nome que `load` não acha.
pub fn parse(folder: &str, text: &str) -> Result<Skill, String> {
    let (front, body) = split_front_matter(text).ok_or("SKILL.md must start with a --- front matter block")?;
    let name = field(front, "name").ok_or("front matter needs `name`")?;
    if !valid_name(&name) {
        return Err(format!("invalid name '{name}': use a-z, 0-9 and hyphens, up to {MAX_NAME_CHARS} characters"));
    }
    if name != folder {
        return Err(format!("name '{name}' must match the folder '{folder}'"));
    }
    let description = field(front, "description").filter(|d| !d.is_empty()).ok_or("front matter needs `description`")?;
    if description.chars().count() > MAX_DESCRIPTION_CHARS {
        return Err(format!("description is longer than {MAX_DESCRIPTION_CHARS} characters"));
    }
    let body = body.trim();
    if body.is_empty() {
        return Err("SKILL.md has no instructions after the front matter".into());
    }
    Ok(Skill { name, description, body: body.into() })
}

/// Lê e valida `<dir>/SKILL.md` respeitando o teto de tamanho.
pub fn read(dir: &Path) -> Result<Skill, String> {
    read_as(dir.file_name().and_then(|n| n.to_str()).unwrap_or_default(), dir)
}

/// [`read`] quando a pasta foi alcançada por um link: `folder` é o nome que o pacote mostra.
pub fn read_as(folder: &str, dir: &Path) -> Result<Skill, String> {
    let file = dir.join("SKILL.md");
    let size = std::fs::metadata(&file).map_err(|e| format!("cannot read SKILL.md: {e}"))?.len();
    if size > MAX_FILE_BYTES {
        return Err(format!("SKILL.md is {size} bytes; the limit is {MAX_FILE_BYTES}"));
    }
    let text = std::fs::read_to_string(&file).map_err(|e| format!("cannot read SKILL.md: {e}"))?;
    parse(folder, &text)
}

#[cfg(test)]
mod tests {
    use super::*;

    const OK: &str = "---\nname: git-helper\ndescription: \"Explains git flows\"\n---\n\n# Steps\nDo it.\n";

    #[test]
    fn parses_name_description_and_body() {
        let skill = parse("git-helper", OK).unwrap();
        assert_eq!(skill.description, "Explains git flows");
        assert_eq!(skill.body, "# Steps\nDo it.");
    }

    #[test]
    fn accepts_crlf_and_bom() {
        let text = format!("\u{feff}{}", OK.replace('\n', "\r\n"));
        assert_eq!(parse("git-helper", &text).unwrap().name, "git-helper");
    }

    /// Skills publicadas usam bloco YAML; antes a descrição virava só ">" e o modelo não sabia quando usar.
    #[test]
    fn reads_block_and_continued_descriptions_and_ignores_nested_keys() {
        for (written, expected) in [
            (">-\n  Uma linha\n  e outra.", "Uma linha e outra."),
            ("|\n  Uma\n  Duas", "Uma\nDuas"),
            ("\"começa aqui\n  e termina: aqui\"", "começa aqui e termina: aqui"),
        ] {
            let text = format!("---\nmetadata:\n  description: errada\nname: a\ndescription: {written}\nlicense: MIT\n---\ncorpo");
            assert_eq!(parse("a", &text).unwrap().description, expected);
        }
    }

    /// Nome diferente da pasta faria `load` não achar a skill que a lista mostrou.
    #[test]
    fn rejects_name_that_differs_from_folder() {
        assert!(parse("other", OK).unwrap_err().contains("must match the folder"));
    }

    #[test]
    fn rejects_missing_or_unterminated_front_matter_and_empty_body() {
        assert!(parse("a", "no front matter").is_err());
        assert!(parse("a", "---\nname: a\ndescription: d\nbody").is_err());
        assert!(parse("a", "---\nname: a\ndescription: d\n---\n  \n").unwrap_err().contains("no instructions"));
        assert!(parse("a", "---\nname: a\n---\nbody").unwrap_err().contains("description"));
    }

    #[test]
    fn name_never_allows_path_separators_or_uppercase() {
        for bad in ["", "../x", "a/b", "a\\b", "A", "-a", "a-", "a b", &"x".repeat(65)] {
            assert!(!valid_name(bad), "{bad:?}");
        }
        assert!(valid_name("rust-2024"));
    }

    #[test]
    fn rejects_overlong_description() {
        let text = format!("---\nname: a\ndescription: {}\n---\nbody", "d".repeat(MAX_DESCRIPTION_CHARS + 1));
        assert!(parse("a", &text).is_err());
    }
}
