use super::super::installed;
use super::*;

fn found(name: &str) -> Option<String> {
    match find(&installed(), name) {
        Found::One(app) => Some(app.label().to_string()),
        _ => None,
    }
}

#[test]
fn an_app_is_found_by_any_of_its_names_whole_or_in_part() {
    for name in ["Calculadora", "calculator", "CALC", "calc.exe", "gnome-calculator"] {
        assert_eq!(found(name).as_deref(), Some("Calculadora"), "{name}");
    }
    assert_eq!(found("notepad").as_deref(), Some("Bloco de Notas"));
    assert_eq!(found("chrome").as_deref(), Some("Google Chrome"), "the shorter name wins over the remote desktop");
}

#[test]
fn what_is_not_an_installed_app_is_not_found() {
    for name in ["", "  ", "photoshop", "ca", "cmd", "prompt de comando", "git bash", "powershell", "calc.exe & del *", "../../etc/passwd", "C:\\Windows\\notepad.exe", "https://calculator.example", "mailto:spotify"] {
        assert_eq!(found(name), None, "{name}");
    }
}

#[test]
fn equally_good_names_are_all_offered() {
    let mut apps = installed().to_vec();
    apps.push(InstalledApp { names: vec!["Google Earth".into()], ..apps[0].clone() });
    assert!(matches!(find(&apps, "google"), Found::Many(options) if options.len() == 2));
}

/// Seen on a real menu: "calc" opened the spreadsheet for whoever asked for the calculator.
#[test]
fn a_short_form_that_fits_two_apps_is_not_guessed() {
    let mut apps = installed().to_vec();
    apps.push(InstalledApp { names: vec!["LibreOffice Calc".into()], ..apps[0].clone() });
    assert!(matches!(find(&apps, "calc"), Found::Many(options) if options.len() == 2));
    assert!(matches!(find(&apps, "calculadora"), Found::One(app) if app.label() == "Calculadora"));
}

#[test]
fn the_request_names_an_app_only_with_its_own_words() {
    let apps = installed();
    let named = |target: &str, request: &str| match find(&apps, target) {
        Found::One(app) => is_named_in(&apps, app, request),
        _ => panic!("{target}"),
    };
    assert!(named("calc", "Mika, abre a calculadora?"));
    assert!(named("notepad", "abre o bloco de notas"));
    assert!(!named("spotify", "o que tem na tela?"));
    assert!(!named("desinstalar hollow knight", "abre o hollow knight"), "the uninstaller is another app");
    assert!(named("hollow knight", "abre o hollow knight"));
}
