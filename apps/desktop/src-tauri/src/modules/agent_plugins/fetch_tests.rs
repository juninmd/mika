use super::super::test_support::Temp;
use super::*;

fn blob(path: &str, mode: &str, text: &str) -> (TreeEntry, Vec<u8>) {
    (TreeEntry { path: path.into(), mode: mode.into(), kind: "blob".into(), size: 0 }, text.into())
}

/// Um pacote do GitHub com links funciona igual no Windows, e um link nunca traz arquivo de fora.
#[test]
fn git_links_become_copies_and_escaping_ones_are_dropped() {
    let temp = Temp::new();
    let target = temp.0.join("staged");
    let files = vec![
        blob("shared/run.sh", GIT_EXECUTABLE, "run"),
        blob("shared/lib/a.txt", "100644", "a"),
        blob("skills/x/run.sh", GIT_SYMLINK, "../../shared/run.sh"),
        blob("skills/x/lib", GIT_SYMLINK, "../../shared/lib"),
        blob("skills/x/passwd", GIT_SYMLINK, "../../../../etc/passwd"),
        blob("skills/x/abs", GIT_SYMLINK, "/etc/passwd"),
    ];
    write_tree(files, &target).unwrap();
    assert_eq!(std::fs::read_to_string(target.join("skills/x/run.sh")).unwrap(), "run");
    assert_eq!(std::fs::read_to_string(target.join("skills/x/lib/a.txt")).unwrap(), "a");
    assert!(!target.join("skills/x/passwd").exists() && !target.join("skills/x/abs").exists());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(target.join("shared/run.sh")).unwrap().permissions().mode() & 0o111, 0o111, "hook precisa continuar executável");
    }
}

#[test]
fn links_cannot_multiply_a_big_file_past_the_limit() {
    let temp = Temp::new();
    let target = temp.0.join("staged");
    let mut files = vec![(blob("big", "100644", "").0, vec![0; 1024 * 1024])];
    files.extend((0..101).map(|i| blob(&format!("link-{i}"), GIT_SYMLINK, "big")));
    assert!(write_tree(files, &target).is_err());
    assert!(!target.exists());
}

#[test]
fn a_local_folder_is_copied_without_git_history_or_outside_links() {
    let temp = Temp::new();
    temp.manifest("1.1.0");
    temp.write(".git/config", "x");
    temp.write("hooks/a.txt", "a");
    #[cfg(unix)]
    {
        std::fs::write(temp.0.join("secret"), "s").unwrap();
        std::os::unix::fs::symlink(temp.0.join("secret"), temp.plugin().join("secret")).unwrap();
    }
    let target = temp.0.join("staged");
    let origin = copy_local(&temp.plugin(), &target).unwrap();
    assert!(target.join("hooks/a.txt").is_file() && target.join("plugin.json").is_file());
    assert!(!target.join(".git").exists() && !target.join("secret").exists());
    assert_eq!(origin.sha, None);
}

#[test]
fn a_folder_that_is_not_a_plugin_is_refused_before_copying() {
    let temp = Temp::new();
    let target = temp.0.join("staged");
    assert!(copy_local(&temp.plugin(), &target).is_err());
    assert!(!target.exists());
}
