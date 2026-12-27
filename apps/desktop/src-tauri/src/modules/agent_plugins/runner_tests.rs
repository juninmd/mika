use serde_json::json;

use super::super::paths;
use super::super::test_support::Temp;
use super::*;

async fn call(temp: &Temp, name: &str, limit: Duration) -> Result<Option<Value>, String> {
    let roots = Roots::prepare(&temp.plugin(), &temp.data()).unwrap();
    let handler = Handler { command: paths::command(&format!("./hooks/{name}"), &roots).unwrap(), args: vec![] };
    run(&handler, &roots, br#"{"hook_event_name":"Stop"}"#, limit).await
}

#[tokio::test]
async fn a_hook_receives_the_event_on_stdin_and_answers_with_one_object() {
    let temp = Temp::new();
    temp.hook("ok", r#"{"additional_context":"oi"}"#);
    assert_eq!(call(&temp, "ok", TIMEOUT).await.unwrap(), Some(json!({ "additional_context": "oi" })));
    let received: Value = serde_json::from_str(&std::fs::read_to_string(temp.data().join("ok.json")).unwrap()).unwrap();
    assert_eq!(received, json!({ "hook_event_name": "Stop" }));
}

#[tokio::test]
async fn silence_is_no_opinion_and_anything_else_is_a_failure() {
    let temp = Temp::new();
    temp.hook("silent", "");
    temp.hook("chatty", "tudo certo!");
    temp.script("failing", if cfg!(windows) { "echo {}\r\nexit /b 2" } else { "echo '{}'\nexit 2" }, "");
    assert_eq!(call(&temp, "silent", TIMEOUT).await, Ok(None));
    assert!(call(&temp, "chatty", TIMEOUT).await.unwrap_err().contains("JSON"));
    assert!(call(&temp, "failing", TIMEOUT).await.is_err(), "saída com status de erro nunca vale como decisão");
}

/// O segredo que decifra o config (e o resto do ambiente do app) nunca chega ao código do plugin.
#[tokio::test]
async fn a_hook_sees_the_plugin_folders_but_not_the_apps_environment() {
    std::env::set_var("MIKA_TEST_PLUGIN_SECRET", "vazou");
    let temp = Temp::new();
    let dump = if cfg!(windows) { "set > \"%PLUGIN_DATA%\\env.txt\"" } else { "env > \"$PLUGIN_DATA/env.txt\"; pwd >> \"$PLUGIN_DATA/env.txt\"" };
    temp.script("env", dump, "");
    call(&temp, "env", TIMEOUT).await.unwrap();
    let seen = std::fs::read_to_string(temp.data().join("env.txt")).unwrap();
    assert!(seen.contains("PLUGIN_ROOT=") && !seen.contains("vazou"));
}

/// Um hook que imprime a decisão, deixa um ajudante segurando a saída e termina: a decisão vale.
#[cfg(unix)]
#[tokio::test]
async fn a_helper_left_behind_does_not_lose_the_decision() {
    let temp = Temp::new();
    let deny = r#"{"decision":"deny","reason":"não"}"#;
    temp.script("helper", "sleep 5 &", deny);
    assert_eq!(call(&temp, "helper", Duration::from_secs(3)).await, Ok(Some(serde_json::from_str(deny).unwrap())));
}

/// O `sleep` que o hook `stuck` abriu morreu? O kernel pode levar um instante para tirá-lo da lista.
#[cfg(target_os = "linux")]
async fn grandchild_dies(temp: &Temp) -> bool {
    let pid = std::fs::read_to_string(temp.data().join("pid")).unwrap();
    for _ in 0..100 {
        let stat = std::fs::read_to_string(format!("/proc/{}/stat", pid.trim())).unwrap_or_default();
        if stat.is_empty() || stat.contains(") Z ") {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    false
}

#[cfg(target_os = "linux")]
#[tokio::test]
async fn a_stuck_hook_is_killed_together_with_what_it_started() {
    let temp = Temp::new();
    temp.script("stuck", "sleep 41.5 & echo $! > \"$PLUGIN_DATA/pid\"; wait", "");
    let error = call(&temp, "stuck", Duration::from_millis(500)).await.unwrap_err();
    assert!(error.contains("encerrado"), "{error}");
    assert!(grandchild_dies(&temp).await);
}

/// Parar o turno só larga a future: nada do hook pode continuar rodando depois disso.
#[cfg(target_os = "linux")]
#[tokio::test]
async fn stopping_the_turn_kills_the_hook_together_with_what_it_started() {
    let temp = Temp::new();
    temp.script("stuck", "sleep 42.5 & echo $! > \"$PLUGIN_DATA/pid\"; wait", "");
    let stopped = tokio::time::timeout(Duration::from_millis(500), call(&temp, "stuck", TIMEOUT)).await;
    assert!(stopped.is_err());
    assert!(grandchild_dies(&temp).await);
}
