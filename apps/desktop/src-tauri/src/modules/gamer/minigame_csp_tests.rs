//! Os minijogos rodam em `<iframe srcdoc>`, que herda a CSP do app (`script-src 'self'`): script
//! inline só executa se o hash dele estiver na política. Sem isso os botões ficam mortos em
//! produção (o E2E usa a CSP de dev, com `unsafe-inline`, e não enxerga o defeito).

use base64::Engine;
use sha2::{Digest, Sha256};

const TAURI_CONF: &str = include_str!("../../../tauri.conf.json");

fn inline_scripts(html: &str) -> Vec<&str> {
    html.split("<script>").skip(1).filter_map(|chunk| chunk.split("</script>").next()).collect()
}

fn csp_hash(script: &str) -> String {
    let digest = Sha256::digest(script.as_bytes());
    format!("'sha256-{}'", base64::engine::general_purpose::STANDARD.encode(digest))
}

#[test]
fn every_inline_game_script_is_allowed_by_the_app_csp() {
    let games = [
        ("jokenpo", super::minigame_jokenpo::jokenpo_html()),
        ("tictactoe", super::minigame_tictactoe::tictactoe_html()),
        ("pong", super::minigame_pong::pong_html()),
    ];
    let mut missing = Vec::new();
    for (name, html) in &games {
        let scripts = inline_scripts(html);
        assert_eq!(scripts.len(), 1, "{name}: um único <script> inline");
        let hash = csp_hash(scripts[0]);
        if !TAURI_CONF.contains(&hash) {
            missing.push(format!("{name} {hash}"));
        }
    }
    assert!(missing.is_empty(), "script-src de tauri.conf.json e csp-policy.ts sem: {missing:?}");
}

#[test]
fn games_use_no_inline_event_handlers_which_the_csp_would_block() {
    for html in [
        super::minigame_jokenpo::jokenpo_html(),
        super::minigame_tictactoe::tictactoe_html(),
        super::minigame_pong::pong_html(),
    ] {
        assert!(!html.contains("onclick="));
    }
}
