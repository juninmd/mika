use super::super::test_support::Temp;
use super::*;

fn roots(temp: &Temp) -> Roots {
    Roots::prepare(&temp.plugin(), &temp.data()).unwrap()
}

#[test]
fn placeholders_expand_once_and_everything_else_stays_literal() {
    let roots = Roots { root: "/r/${PLUGIN_DATA}".into(), data: "/d".into() };
    assert_eq!(roots.expand("a=${PLUGIN_ROOT}/x:${PLUGIN_DATA}"), "a=/r/${PLUGIN_DATA}/x:/d", "o texto trocado não é relido");
    assert_eq!(roots.expand("${HOME} $PLUGIN_ROOT ${PLUGIN_OTHER} ${plugin_root}"), "${HOME} $PLUGIN_ROOT ${PLUGIN_OTHER} ${plugin_root}");
}

#[test]
fn a_command_is_one_token_from_the_path_or_from_the_package() {
    let temp = Temp::new();
    temp.hook("check", "");
    let roots = roots(&temp);
    assert_eq!(command("node", &roots).unwrap(), "node");
    assert!(PathBuf::from(command("./hooks/check", &roots).unwrap()).starts_with(&roots.root));
    std::fs::write(temp.0.join("outside"), "x").unwrap();
    for bad in ["", "node server.js", "/bin/sh", "bin/x", "../outside", "./../outside", "./missing", "C:\\x.exe", "${PLUGIN_ROOT}/hooks/check"] {
        assert!(command(bad, &roots).is_err(), "{bad}");
    }
}

#[test]
fn cwd_accepts_only_the_three_forms_and_never_leaves_its_folder() {
    let temp = Temp::new();
    temp.write("srv/a.txt", "x");
    let roots = roots(&temp);
    assert_eq!(cwd(None, &roots).unwrap(), roots.root);
    assert_eq!(cwd(Some("${PLUGIN_ROOT}"), &roots).unwrap(), roots.root);
    assert_eq!(cwd(Some("./srv"), &roots).unwrap(), roots.root.join("srv"));
    assert_eq!(cwd(Some("${PLUGIN_DATA}/db"), &roots).unwrap(), roots.data.join("db"));
    for bad in ["srv", "/tmp", "./..", "${PLUGIN_ROOT}/../data", "${PLUGIN_DATA}/../plugin", "${PLUGIN_ROOT}x", "./srv/a.txt", "${PLUGIN_DATA}//etc"] {
        assert!(cwd(Some(bad), &roots).is_err(), "{bad}");
    }
}

#[cfg(unix)]
#[test]
fn links_may_point_inside_the_package_but_never_outside() {
    let temp = Temp::new();
    temp.hook("check", "");
    std::fs::write(temp.0.join("outside"), "x").unwrap();
    let hooks = temp.plugin().join("hooks");
    std::os::unix::fs::symlink(hooks.join("check"), hooks.join("alias")).unwrap();
    std::os::unix::fs::symlink(temp.0.join("outside"), hooks.join("escape")).unwrap();
    let roots = roots(&temp);
    assert!(command("./hooks/alias", &roots).is_ok());
    assert!(command("./hooks/escape", &roots).unwrap_err().contains("fora do plugin"));
}
