//! The three loops that look, every 20 s, for a routine to run: the clock, the programs and the folders.

use std::sync::Arc;
use std::time::Duration;

use chrono::Local;
use tauri::AppHandle;

use super::super::store::SchedulerStore;
use super::events::{Happened, OpenApps, Watch};
use super::firing::{claim_due, run_routine, Cause};

const TICK: Duration = Duration::from_secs(20);
/// Past this, a look is worth a line in the log.
const SLOW_LOOK: Duration = Duration::from_secs(30);

async fn sweep_events(app: &AppHandle, store: &Arc<SchedulerStore>, kind: &'static str, watch: &mut Watch) {
    if !is_on(app) {
        *watch = Watch::default();
        return;
    }
    for Happened { routine, what } in look_around(store, kind, watch).await {
        run_routine(app, store, &routine, Cause::Event { what }).await;
    }
}

/// Desligada, a rotina vencida continua pendente em vez de ser consumida sem falar.
fn is_on(app: &AppHandle) -> bool {
    crate::state::config_store(app).is_ok_and(|config| super::super::feature::master_enabled(&config))
}

/// Reads the windows and the folders, so it stays off the async threads.
async fn look_around(store: &Arc<SchedulerStore>, kind: &'static str, watch: &mut Watch) -> Vec<Happened> {
    let (store, mut eyes) = (Arc::clone(store), std::mem::take(watch));
    let open_apps: OpenApps = crate::modules::features::desktop::close::which_are_open;
    let mut looking = tokio::task::spawn_blocking(move || {
        let routines = store.event_routines(kind).unwrap_or_else(|error| {
            log::warn!("rotinas por evento: {error}");
            Vec::new()
        });
        let happened = eyes.look(routines, open_apps, Local::now().timestamp_millis());
        (eyes, happened)
    });
    let looked = match tokio::time::timeout(SLOW_LOOK, &mut looking).await {
        Ok(looked) => looked,
        Err(_) => {
            log::warn!("rotinas por evento ({kind}): o sistema não responde; uma pasta de rede fora do ar faz isso");
            looking.await
        }
    };
    let Ok((eyes, happened)) = looked.inspect_err(|error| log::error!("rotinas por evento pararam: {error}")) else { return Vec::new() };
    *watch = eyes;
    happened
}

async fn fire_due(app: &AppHandle, store: &SchedulerStore) {
    if !is_on(app) {
        return;
    }
    let now = Local::now();
    let due = match claim_due(store, &now) {
        Ok(due) => due,
        Err(error) => return log::warn!("varredura de rotinas falhou: {error}"),
    };
    for routine in due {
        let due_at = routine.next_run_at;
        run_routine(app, store, &routine, Cause::Clock { due_at }).await;
    }
}

/// Inicia as varreduras; a primeira é imediata, então rotinas vencidas com o app fechado disparam no boot.
/// Each on its own: a network folder that stopped answering hangs whoever reads it, and must not hold the clock.
pub(super) fn spawn(app: AppHandle, store: Arc<SchedulerStore>) {
    for kind in ["app", "folder"] {
        let (app, store) = (app.clone(), Arc::clone(&store));
        tauri::async_runtime::spawn(async move {
            let (mut ticks, mut watch) = (Ticks::new(), Watch::default());
            while ticks.next().await {
                sweep_events(&app, &store, kind, &mut watch).await;
            }
        });
    }
    tauri::async_runtime::spawn(async move {
        let mut ticks = Ticks::new();
        while ticks.next().await {
            fire_due(&app, &store).await;
        }
    });
}

struct Ticks {
    interval: tokio::time::Interval,
    shutdown: tokio::sync::watch::Receiver<bool>,
}

impl Ticks {
    fn new() -> Self {
        let mut interval = tokio::time::interval(TICK);
        // Ticks missed while she spoke must not come at once: two looks in a row see no file grow.
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        Self { interval, shutdown: crate::shutdown::subscribe() }
    }

    /// `false`: the app is closing.
    async fn next(&mut self) -> bool {
        tokio::select! {
            _ = crate::shutdown::until_triggered(&mut self.shutdown) => false,
            _ = self.interval.tick() => true,
        }
    }
}
