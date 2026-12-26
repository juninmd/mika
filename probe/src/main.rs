#![allow(dead_code, unused_imports)]
//! Temporary: drives the real `computer_use` sources on a Windows runner.
macro_rules! overlay { () => {
    pub mod cursor_overlay { #[derive(PartialEq)] pub enum CursorAction { Move, Click } pub fn show(_: i32, _: i32, _: CursorAction) {} }
} }
mod modules {
    pub mod tools { pub mod untrusted_instructions {
        use unicode_normalization::UnicodeNormalization;
        pub fn normalize(text: &str) -> String {
            let f: String = text.nfd().filter(|c| !('\u{0300}'..='\u{036F}').contains(c)).collect::<String>().to_lowercase();
            f.split_whitespace().collect::<Vec<_>>().join(" ")
        }
    } }
    pub mod features {
        pub mod person_catalog { pub mod pii { pub fn redact_pii(t: &str) -> String { t.to_string() } } }
        pub mod after {
            overlay!();
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/click_sequence.rs"] pub mod click_sequence;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/element_match.rs"] pub mod element_match;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/foreground_guard.rs"] pub mod foreground_guard;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/input_backend.rs"] pub mod input_backend;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/key_combo.rs"] pub mod key_combo;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/ui_automation.rs"] pub mod ui_automation;
            #[path = "../../../../../apps/desktop/src-tauri/src/modules/features/computer_use/window_focus.rs"] pub mod window_focus;
        }
        pub mod before {
            #[path = "../../../before/foreground_guard.rs"] pub mod foreground_guard;
            #[path = "../../../before/input_backend.rs"] pub mod input_backend;
            #[path = "../../../before/key_combo.rs"] pub mod key_combo;
            #[path = "../../../before/ui_automation.rs"] pub mod ui_automation;
        }
    }
}
#[cfg(windows)]
fn main() {
    use modules::features::{after, before};
    use serde_json::{json, Value};
    use std::{process::Command, thread::sleep, time::{Duration, Instant}};
    use windows::core::w;
    use windows::Win32::UI::HiDpi::*;
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe { let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); }
    let mut failed = 0;
    let mut check = |what: &str, ok: bool, detail: &Value| {
        println!("{} {what}\n      {detail}", if ok { "PASS" } else { "FAIL" });
        if !ok { failed += 1 }
    };
    let shot = |name: &str| { let _ = Command::new("powershell").args(["-NoProfile", "-File", "shot.ps1", name]).status(); };
    let display = |window: &str| {
        let v = after::ui_automation::find(Some("exibição é"), None, Some(window));
        v["elements"][0]["name"].as_str().unwrap_or("?").to_string()
    };
    let _calc = Command::new("powershell").args(["-NoProfile", "-STA", "-File", "calc.ps1"]).spawn().unwrap();
    let ready = after::window_focus::focus("Calculadora");
    sleep(Duration::from_secs(4));
    println!("ready {ready}");
    // Mika's chat in front: a window of THIS process.
    std::thread::spawn(|| unsafe { MessageBoxW(None, w!("clica no 7"), w!("Mika (chat)"), MB_OK | MB_SETFOREGROUND | MB_TOPMOST); });
    sleep(Duration::from_secs(1));
    let old = before::input_backend::EnigoBackend;
    let new = after::input_backend::EnigoBackend;

    println!("== BEFORE (main) ==");
    println!("7, no window      {}", before::ui_automation::click_element("7", None, None, &old));
    for name in ["7", "+", "8", "="] {
        println!("{name}, Calculadora   {} | {}", before::ui_automation::click_element(name, None, Some("Calculadora"), &old), display("Calculadora"));
    }
    let click = |names: Value, window: Option<&str>| {
        let started = Instant::now();
        let v = after::click_sequence::run(&json!({ "names": names }), |n| after::ui_automation::click_element(n, None, window, &new), || true);
        println!("      ({} ms)", started.elapsed().as_millis());
        v
    };
    shot("antes");
    println!("== AFTER ==");
    click(json!(["Limpar"]), Some("Calculadora"));
    unsafe { if let Ok(m) = FindWindowW(None, w!("Mika (chat)")) { let _ = SetForegroundWindow(m); } }
    sleep(Duration::from_millis(400));
    check("Mika is in front", after::foreground_guard::foreground_is_own_window() == Some(true), &json!(null));
    let v = click(json!(["7"]), None);
    check("7 with Mika in front, no window given", display("Calculadora").ends_with(" 7") && v["role"] == json!("button"), &v);
    shot("d1");
    let v = click(json!(["Mais", "Oito", "Igual a"]), None);
    let d = display("Calculadora");
    check("7 + 8 = 15", d.ends_with(" 15"), &json!([v, d]));
    let v = click(json!(["C", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]), Some("Calculadora"));
    let d = display("Calculadora");
    check("all ten digits", d.ends_with(" 1234567890"), &json!([v, d]));
    let v = click(json!(["limpar", "seis", "multiplicar por", "sete", "igual a"]), Some("calculadora"));
    let d = display("Calculadora");
    check("names from the window: seis x sete", d.ends_with(" 42"), &json!([v, d]));
    for (i, name) in ["Limpar", "Sete", "Multiplicar por", "Seis", "Igual a"].iter().enumerate() { click(json!([name]), Some("Calculadora")); shot(&format!("g{i}")); }
    let v = click(json!(["Anotações"]), Some("Calculadora"));
    check("text box takes a real mouse click", v["success"] == json!(true), &v);
    if after::window_focus::focus_for_keyboard("Calculadora").is_ok() { use after::input_backend::InputBackend; let _ = new.type_text("oi"); }
    sleep(Duration::from_millis(500));
    shot("typed");
    let v = click(json!(["Raiz cúbica"]), Some("Calculadora"));
    check("a missing button lists the ones that exist", v["errorCode"] == json!("not_found") && v["available"].as_array().is_some_and(|a| a.contains(&json!({ "name": "Sete", "automationId": "num7Button" }))), &v);
    let before_text = display("Calculadora");
    let v = click(json!([before_text]), Some("Calculadora"));
    check("the display is text: not clicked, not reported as done", v["errorCode"] == json!("not_found"), &v);
    let v = after::ui_automation::click_element("7", None, Some("Planilha"), &new);
    check("a missing window lists the open ones", v["openWindows"].as_array().is_some_and(|a| a.contains(&json!("Calculadora"))), &v);
    let v = after::ui_automation::find(None, Some("button"), Some("Calculadora"));
    check("find gives positions", v["elements"][0]["x"].is_number(), &v);

    // The positions find returns land a coordinate click on the key.
    let seven = after::ui_automation::find(Some("7"), None, Some("Calculadora"));
    click(json!(["Limpar"]), Some("Calculadora"));
    { use after::input_backend::{InputBackend, MouseButton};
      let (x, y) = (seven["elements"][0]["x"].as_i64().unwrap() as i32, seven["elements"][0]["y"].as_i64().unwrap() as i32);
      let _ = new.move_to(x, y); let mut at = windows::Win32::Foundation::POINT::default(); unsafe { let _ = GetCursorPos(&mut at); }
      println!("asked ({x},{y}) pointer ({},{})", at.x, at.y);
      let _ = new.click(MouseButton::Left); }
    sleep(Duration::from_millis(400));
    let d = display("Calculadora");
    check("coordinate click at find's x/y", d.ends_with(" 7"), &json!([seven, d]));

    println!("== WINDOWS' OWN calc.exe ==");
    let _ = Command::new("calc.exe").spawn();
    let v = click(json!(["7", "Multiply", "6", "Equals"]), Some("Calculator"));
    let all = after::ui_automation::find(None, Some("text"), Some("Calculator"));
    check("calc.exe right after opening: 7 * 6 =", v["success"] == json!(true) && all.to_string().contains("\"42\""), &json!([v, all]));
    shot("calc-exe");
    std::process::exit(if failed > 0 { 1 } else { 0 });
}
#[cfg(not(windows))]
fn main() {}
