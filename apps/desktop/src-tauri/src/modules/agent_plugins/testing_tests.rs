//! Plugins ligados só dentro de uma future: o motor é global, e os outros testes de turno rodam em paralelo.

use super::*;

tokio::task_local! {
    static INSTALLED: Arc<Live>;
}

pub(super) fn installed() -> Option<Arc<Live>> {
    INSTALLED.try_with(Arc::clone).ok()
}

/// Um plugin 1.1.0 "Demo" com um hook por evento, cada um respondendo sempre o mesmo texto.
pub(crate) async fn with_hooks<F: Future>(hooks: &[(&str, &str)], work: F) -> F::Output {
    let temp = test_support::Temp::new();
    temp.manifest("1.1.0");
    let handlers = |event: &str| json!([{ "command": format!("./hooks/{event}") }]);
    let config: serde_json::Map<String, Value> = hooks.iter().map(|(event, _)| (event.to_string(), handlers(event))).collect();
    hooks.iter().for_each(|(event, output)| temp.hook(event, output));
    temp.json("hooks.json", &json!({ "$schema": test_support::schema("1.1.0", "hooks"), "hooks": config }));
    let package = package::load(&temp.plugin(), &temp.data()).unwrap();
    let active = Active { name: "demo".into(), title: "Demo".into(), roots: package.roots, hooks: package.hooks };
    INSTALLED.scope(Arc::new(Live { engine: Engine::new(vec![active]), skills: vec![] }), work).await
}
