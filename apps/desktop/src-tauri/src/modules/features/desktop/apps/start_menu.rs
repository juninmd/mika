//! The part of reading the Start menu that needs no Windows call: names, commands and executables.

use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

/// `IMAGE_SUBSYSTEM_WINDOWS_GUI`; interpreters and other console programs are 3.
const WINDOW_SUBSYSTEM: u16 = 2;
/// Where the PE header offset is, and where the subsystem is from that header on.
const PE_OFFSET_AT: u64 = 0x3c;
const SUBSYSTEM_AT: u64 = 24 + 68;

/// `C:\…\Discord.exe` → `Discord.exe`; `Microsoft.WindowsTerminal_8wekyb3d8bbwe!App` → `WindowsTerminal`.
pub(super) fn program_of(id: &str) -> String {
    if let Some((_, file)) = id.rsplit_once('\\') {
        return file.to_string();
    }
    let family = id.split(['_', '!']).next().unwrap_or(id);
    family.rsplit('.').next().unwrap_or(family).to_string()
}

/// The program is named in English whatever the language of Windows: `WindowsCalculator` is what makes
/// "calculator" find "Calculadora".
fn split_camel_case(text: &str) -> String {
    let mut spaced = String::with_capacity(text.len() + 4);
    let mut after_lower = false;
    for c in text.chars() {
        if c.is_uppercase() && after_lower {
            spaced.push(' ');
        }
        after_lower = c.is_lowercase();
        spaced.push(c);
    }
    spaced
}

/// A program started with arguments names itself, not the app (`explorer.exe <folder>`, `pythonw.exe
/// idle.pyw`), and Windows makes up an id (`{GUID}`) for a shortcut that declares none.
pub(super) fn names(shown: String, program: &str, id: &str, has_arguments: bool) -> Vec<String> {
    let program = Some(program).filter(|_| !has_arguments);
    let others = program.into_iter().chain([id]).filter(|name| !name.starts_with('{')).map(split_camel_case);
    let mut names = vec![shown];
    for name in others {
        if !names.contains(&name) {
            names.push(name);
        }
    }
    names
}

/// One spelling for the same command line: no quotes, one space, lower case.
pub(super) fn plain_command(command: &str) -> String {
    command.replace('"', "").split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// The shortcut points to a program with its own window, not to a console one or a script.
pub(super) fn opens_a_window(target: &Path) -> bool {
    target.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("exe")) && subsystem(target).is_ok_and(|kind| kind == WINDOW_SUBSYSTEM)
}

fn subsystem(program: &Path) -> std::io::Result<u16> {
    let mut file = std::fs::File::open(program)?;
    let mut offset = [0; 4];
    file.seek(SeekFrom::Start(PE_OFFSET_AT))?;
    file.read_exact(&mut offset)?;
    let mut kind = [0; 2];
    file.seek(SeekFrom::Start(u64::from(u32::from_le_bytes(offset)) + SUBSYSTEM_AT))?;
    file.read_exact(&mut kind)?;
    Ok(u16::from_le_bytes(kind))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_english_name_comes_from_the_id() {
        assert_eq!(split_camel_case(&program_of("Microsoft.WindowsCalculator_8wekyb3d8bbwe!App")), "Windows Calculator");
        assert_eq!(program_of(r"{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\notepad.exe"), "notepad.exe");
        assert_eq!(program_of("Chrome"), "Chrome");
        assert_eq!(split_camel_case("VLC media"), "VLC media");
    }

    /// Seen on a real Windows: "explorer" opened the "Windows Software Development Kit" shortcut.
    #[test]
    fn a_program_that_only_carries_the_app_does_not_name_it() {
        let sdk = "Windows Software Development Kit";
        assert_eq!(names(sdk.into(), "explorer.exe", "{3B6E7DF3-19A3-70DB-96F6-86E65A17E61C}", true), [sdk]);
        assert_eq!(names("Paint".into(), "mspaint.exe", "mspaint.exe", false), ["Paint", "mspaint.exe"]);
    }

    #[test]
    fn the_same_command_has_one_spelling() {
        assert_eq!(plain_command(r#""C:\App\unins000.exe"  "#), plain_command(r"c:\app\UNINS000.exe "));
        assert_ne!(plain_command(r"C:\App\Update.exe --uninstall"), plain_command(r"C:\App\Update.exe --processStart App.exe"));
    }

    #[test]
    fn only_a_windowed_executable_counts() {
        let dir = std::env::temp_dir().join(format!("mika-pe-{}-{}", std::process::id(), uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let program = |name: &str, kind: u8| {
            let mut bytes = vec![0; 256];
            bytes[0x3c] = 0x40;
            bytes[0x40 + 92] = kind;
            std::fs::write(dir.join(name), bytes).unwrap();
            dir.join(name)
        };
        assert!(opens_a_window(&program("app.EXE", 2)));
        assert!(!opens_a_window(&program("shell.exe", 3)), "console");
        assert!(!opens_a_window(&program("script.bat", 2)));
        std::fs::write(dir.join("short.exe"), "MZ").unwrap();
        assert!(!opens_a_window(&dir.join("short.exe")));
        assert!(!opens_a_window(&dir.join("missing.exe")));
        let _ = std::fs::remove_dir_all(dir);
    }
}
