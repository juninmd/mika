use super::*;

// Fixture FABRICADA — nunca uma página real capturada — só pra exercitar o strip de
// script/style/noscript e o colapso de espaço em branco.
const FIXTURE: &str = r#"<html>
  <head><title>  My   Page  </title></head>
  <body>
    <script>var secret = "do not leak this";</script>
    <style>body { color: red; }</style>
    <p>Hello   world</p>
    <noscript>Enable JS to see the real content</noscript>
  </body>
</html>"#;

#[test]
fn extract_page_strips_script_style_and_noscript() {
    let page = extract_page(FIXTURE);

    assert_eq!(page.title, "My Page");
    assert!(page.text.contains("Hello world"));
    assert!(!page.text.contains("secret"), "script vazou pro texto");
    assert!(!page.text.contains("color: red"), "style vazou pro texto");
    assert!(!page.text.contains("Enable JS"), "noscript vazou pro texto");
}

/// Regressão: o rótulo de origem não pode ser gravado aqui. Se fosse, ele entraria no orçamento
/// de `maxLength` (`tools/web.rs`) e o corte contaria texto que não é da página.
#[test]
fn extract_page_returns_raw_text_so_the_caller_can_budget_before_labeling() {
    let page = extract_page("<html><body><p>oi</p></body></html>");
    assert_eq!(page.text, "oi");
}

#[test]
fn extract_page_collapses_whitespace_across_inline_elements() {
    let html = "<html><body><p>Hello<br>there,   <b>world</b></p></body></html>";
    let page = extract_page(html);
    assert_eq!(page.text, "Hello there, world");
}

#[test]
fn extract_page_handles_a_missing_title_and_empty_body_without_panicking() {
    let page = extract_page("<html><body></body></html>");
    assert_eq!(page.title, "");
    assert_eq!(page.text, "");
}

#[test]
fn extract_page_truncates_at_max_text_chars() {
    let long_paragraph = "a".repeat(MAX_TEXT_CHARS + 500);
    let html = format!("<html><body><p>{long_paragraph}</p></body></html>");

    let page = extract_page(&html);

    assert_eq!(page.text.chars().count(), MAX_TEXT_CHARS);
}

/// Pin: `browser.service.ts` foi removido (backend Node deletado na migração para Tauri) — o
/// mesmo teto (20.000 chars) que ele fixava vira literal Rust aqui.
#[test]
fn max_text_chars_is_pinned_against_the_expected_limit() {
    assert_eq!(MAX_TEXT_CHARS, 20_000);
}
