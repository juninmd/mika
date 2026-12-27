//! Pacotes de verdade em disco para os testes, com scripts que rodam no SO de quem testa.

use std::path::{Path, PathBuf};

use serde_json::{json, Value};

pub struct Temp(pub PathBuf);

impl Temp {
    pub fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("mika-agent-plugins-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join("plugin")).unwrap();
        Self(dir)
    }

    pub fn plugin(&self) -> PathBuf {
        self.0.join("plugin")
    }

    pub fn data(&self) -> PathBuf {
        self.0.join("data")
    }

    pub fn write(&self, path: &str, text: &str) {
        let file = self.plugin().join(path);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(file, text).unwrap();
    }

    pub fn json(&self, path: &str, value: &Value) {
        self.write(path, &value.to_string());
    }

    pub fn manifest(&self, version: &str) {
        self.json("plugin.json", &json!({ "$schema": schema(version, "plugin"), "name": "demo" }));
    }

    /// `./hooks/<name>`: guarda o stdin em `${PLUGIN_DATA}/<name>.json` e imprime `stdout`.
    pub fn hook(&self, name: &str, stdout: &str) {
        self.script(name, &save_stdin(name), stdout);
    }

    pub fn script(&self, name: &str, body: &str, stdout: &str) {
        if cfg!(windows) {
            let print = if stdout.is_empty() { String::new() } else { format!("echo {stdout}\r\n") };
            self.write(&format!("hooks/{name}.cmd"), &format!("@echo off\r\n{body}\r\n{print}"));
            return;
        }
        self.write(&format!("hooks/{name}"), &format!("#!/bin/sh\n{body}\ncat <<'MIKA_EOF'\n{stdout}\nMIKA_EOF\n"));
        make_executable(&self.plugin().join("hooks").join(name));
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn save_stdin(name: &str) -> String {
    if cfg!(windows) { format!("findstr \"^\" > \"%PLUGIN_DATA%\\{name}.json\"") } else { format!("cat > \"$PLUGIN_DATA/{name}.json\"") }
}

fn make_executable(_path: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(_path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
}

pub fn schema(version: &str, file: &str) -> String {
    format!("https://agent-plugins.org/schemas/{version}/{file}.schema.json")
}
