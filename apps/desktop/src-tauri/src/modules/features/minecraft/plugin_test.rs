//! "Testar" of the Minecraft tab: is there a Node, and does something answer at the address?

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};
use tokio::net::TcpStream;

use super::player_process::node;
use super::world::World;
use crate::modules::settings::plugin_test::{registry, switched_off, TestConnection};

const KNOCK_LIMIT: Duration = Duration::from_secs(5);

struct MinecraftTest(Arc<World>);

impl MinecraftTest {
    async fn try_all(&self) -> Result<String, String> {
        let settings = self.0.settings();
        settings.check().map_err(|failure| failure.message)?;
        self.0.script().map_err(|failure| failure.message)?;
        crate::modules::privacy::assert_network_allowed(self.0.store(), &settings.url(), "minecraft")?;
        let (_, version) = node().await.map_err(|_| "Falta o Node.js 22 ou mais novo neste computador. Instale em nodejs.org e teste de novo.".to_string())?;
        let address = format!("{}:{}", settings.host, settings.port);
        match tokio::time::timeout(KNOCK_LIMIT, TcpStream::connect((settings.host.as_str(), settings.port as u16))).await {
            Ok(Ok(_)) => Ok(format!("Tudo pronto: Node {version} e um servidor respondendo em {address}.")),
            _ => Err(format!("Node {version} ok, mas nada responde em {address}. Abra o servidor e confira a porta.")),
        }
    }
}

#[async_trait]
impl TestConnection for MinecraftTest {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        if !self.0.enabled() {
            return switched_off("Minecraft desligado: ligue nesta aba para a Mika entrar no seu mundo.");
        }
        let (ok, message) = match self.try_all().await {
            Ok(message) => (true, message),
            Err(message) => (false, message),
        };
        json!({ "ok": ok, "message": message })
    }
}

/// Called by `super::settings`, the only production caller.
pub(super) fn register(world: Arc<World>) {
    registry().register("mika.minecraft", Arc::new(MinecraftTest(world)));
}
