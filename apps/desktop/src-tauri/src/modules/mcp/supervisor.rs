//! Notices an MCP server that died after connecting and brings it back.
//!
//! Without this, a server that crashed or was killed stayed "connected" in Settings with its tools
//! in the catalog, and every call failed with a transport error until the app restarted.
//!
//! Every [`POLL`] the connections whose transport closed leave the list: their tools leave the
//! catalog, the row becomes `error` with the reason, and the server starts again after a growing
//! pause ([`RETRY_DELAYS`]). A server that keeps dying is left alone, with the error on screen; saving
//! it or switching MCP off and on starts it again.

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use super::client::ConnectedServer;
use super::{config, connections, env_secrets, lifecycle, register};

const POLL: Duration = Duration::from_secs(5);
/// One pause per restart inside [`CRASH_WINDOW`]; past the last one the server is left stopped.
const RETRY_DELAYS: [Duration; 3] = [Duration::from_secs(1), Duration::from_secs(10), Duration::from_secs(60)];
const CRASH_WINDOW: Duration = Duration::from_secs(10 * 60);

/// Recent crashes per server. A server that ran fine for [`CRASH_WINDOW`] starts from zero.
#[derive(Default)]
struct Crashes(BTreeMap<String, Vec<Instant>>);

impl Crashes {
    /// Records a crash and answers how long to wait before restarting, or `None` to give up.
    fn next_delay(&mut self, name: &str, now: Instant) -> Option<Duration> {
        let recent = self.0.entry(name.to_string()).or_default();
        recent.retain(|at| now.duration_since(*at) < CRASH_WINDOW);
        recent.push(now);
        RETRY_DELAYS.get(recent.len() - 1).copied()
    }
}

fn take_dead(live: &mut Vec<ConnectedServer>) -> Vec<ConnectedServer> {
    let (dead, alive) = std::mem::take(live).into_iter().partition(|server| server.service.peer().is_transport_closed());
    *live = alive;
    dead
}

pub(super) fn spawn(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut crashes = Crashes::default();
        let mut shutdown = crate::shutdown::subscribe();
        loop {
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown) => break,
                _ = tokio::time::sleep(POLL) => check(&app, &mut crashes),
            }
        }
    });
}

fn check(app: &AppHandle, crashes: &mut Crashes) {
    let dead = take_dead(&mut connections().lock().unwrap_or_else(|e| e.into_inner()));
    if dead.is_empty() {
        return;
    }
    register::unregister_tools(&dead);
    for server in dead {
        let delay = crashes.next_delay(&server.name, Instant::now());
        let error = match delay {
            Some(delay) => format!("the server stopped; starting it again in {}s", delay.as_secs()),
            None => format!("the server stopped {} times in {} minutes; not starting it again", RETRY_DELAYS.len() + 1, CRASH_WINDOW.as_secs() / 60),
        };
        log::warn!("MCP server stopped (server={}): {error}", server.name);
        lifecycle::failures().lock().unwrap_or_else(|e| e.into_inner()).insert(server.name.clone(), error);
        if let Some(delay) = delay {
            restart_later(app.clone(), server.name, delay);
        }
    }
    lifecycle::notify_changed(app);
}

/// An edit, removal or restart by the user during the pause wins over this one.
fn restart_later(app: AppHandle, name: String, delay: Duration) {
    let epochs = super::edit_epochs(std::iter::once(name.as_str()));
    tauri::async_runtime::spawn(async move {
        let mut shutdown = crate::shutdown::subscribe();
        tokio::select! {
            _ = crate::shutdown::until_triggered(&mut shutdown) => return,
            _ = tokio::time::sleep(delay) => {}
        }
        if super::edited_since(&name, &epochs) {
            return;
        }
        if let Err(error) = restart(&app, &name).await {
            log::error!("MCP server not restarted (server={name}): {error}");
        }
        lifecycle::notify_changed(&app);
    });
}

async fn restart(app: &AppHandle, name: &str) -> Result<(), String> {
    let store = crate::state::config_store(app)?;
    let mut servers = config::read_servers(&config::mcp_data_dir(app)?);
    env_secrets::open_specs(&mut servers, &store);
    match servers.get(name) {
        Some(spec) => lifecycle::start_server(app, name, spec).await,
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rmcp::ServiceExt;

    struct Server;
    impl rmcp::ServerHandler for Server {}

    async fn connected(name: &str) -> (ConnectedServer, tokio::task::JoinHandle<()>) {
        let (client_io, server_io) = tokio::io::duplex(64 * 1024);
        let running = tokio::spawn(async move {
            let _ = Server.serve(server_io).await.expect("server handshake").waiting().await;
        });
        let service = crate::modules::mcp::ui::client_config().serve(client_io).await.expect("client handshake");
        (ConnectedServer { name: name.into(), service, tools: Vec::new() }, running)
    }

    #[tokio::test]
    async fn only_the_server_that_died_leaves_the_live_list() {
        let (alive, _running) = connected("alive").await;
        let (crashed, running) = connected("crashed").await;
        let mut live = vec![alive, crashed];
        assert!(take_dead(&mut live).is_empty(), "nobody died yet");

        running.abort();
        let mut dead = Vec::new();
        for _ in 0..200 {
            dead = take_dead(&mut live);
            if !dead.is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        assert_eq!(dead.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["crashed"]);
        assert_eq!(live.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["alive"]);
    }

    #[test]
    fn restarts_wait_longer_each_time_then_stop_and_a_calm_period_resets_the_count() {
        let mut crashes = Crashes::default();
        let start = Instant::now();
        let delays: Vec<_> = (0..4).map(|i| crashes.next_delay("fs", start + Duration::from_secs(i))).collect();
        assert_eq!(delays, [Some(RETRY_DELAYS[0]), Some(RETRY_DELAYS[1]), Some(RETRY_DELAYS[2]), None]);
        assert_eq!(crashes.next_delay("other", start), Some(RETRY_DELAYS[0]), "each server has its own count");
        assert_eq!(crashes.next_delay("fs", start + CRASH_WINDOW * 2), Some(RETRY_DELAYS[0]));
    }
}
