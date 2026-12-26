use super::*;

const CALCULATOR: &str = "# comment\n[Desktop Entry]\nName=Calculator\nName[pt_BR]=Calculadora\nGenericName=Scientific\nExec=gnome-calculator %U\nType=Application\n[Desktop Action new]\nName=New window\nExec=rm\n";

#[test]
fn an_entry_becomes_an_app_with_every_name_and_no_field_code() {
    let app = parse_entry(CALCULATOR, "org.gnome.Calculator", "pt_BR").unwrap();
    assert_eq!(app.names, ["Calculadora", "Calculator", "Scientific", "gnome-calculator", "org.gnome.Calculator"]);
    assert_eq!(app.open, OpenWith::Command(vec!["gnome-calculator".into()]));
    assert_eq!(parse_entry(CALCULATOR, "x", "en_US").unwrap().label(), "Calculator");
}

/// By what the entry declares, not by the name of the program.
#[test]
fn terminals_and_hidden_entries_are_left_out() {
    let entry = |extra: &str| parse_entry(&format!("[Desktop Entry]\nType=Application\nName=X\nExec=x\n{extra}\n"), "x", "");
    assert!(entry("").is_some());
    for extra in ["Terminal=true", "Categories=System;TerminalEmulator;", "NoDisplay=true", "Hidden=true"] {
        assert!(entry(extra).is_none(), "{extra}");
    }
    assert!(parse_entry("[Desktop Entry]\nType=Link\nName=X\nURL=https://x.example\n", "x", "").is_none());
}

#[test]
fn exec_keeps_the_arguments_the_entry_declares() {
    assert_eq!(parse_exec(r#""/opt/My App/run" --flag "a \"b\"" 100%% @@u %U @@"#), ["/opt/My App/run", "--flag", "a \"b\"", "100%", "@@u", "@@"]);
    let program = |exec: &str| program_of(&parse_exec(exec));
    assert_eq!(program("env BAMF=1 /snap/bin/spotify %U").as_deref(), Some("spotify"));
    assert_eq!(program(""), None);
}

#[test]
fn the_user_folder_wins_over_the_system_one_even_to_hide_an_app() {
    let root = std::env::temp_dir().join(format!("mika-apps-{}-{}", std::process::id(), uuid::Uuid::new_v4()));
    let write = |dir: &str, name: &str, text: &str| {
        let dir = root.join(dir).join("applications");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(name), text).unwrap();
    };
    write("own", "hidden.desktop", "[Desktop Entry]\nType=Application\nHidden=true\n");
    write("system", "hidden.desktop", CALCULATOR);
    write("system", "calc.desktop", CALCULATOR);
    write("system", "mimeinfo.cache", "x");
    let apps = read_menu(&[root.join("own"), root.join("system"), root.join("missing")], "pt_BR");
    assert_eq!(apps.iter().map(|app| app.names.last().unwrap().as_str()).collect::<Vec<_>>(), ["calc"]);
    let _ = std::fs::remove_dir_all(root);
}
