//! Persistência das rotinas e do histórico de execuções — mesmo `scheduler.db` dos lembretes
//! (migração 3 de [`super::super::store`]), portanto já coberta pelo backup de atualização.

use rusqlite::{params, Connection, OptionalExtension};

use super::super::store::SchedulerStore;
use super::model::{Routine, RoutineRun, Trigger};

/// Execuções guardadas por rotina; as mais antigas saem a cada nova.
const KEEP_RUNS: i64 = 30;
const COLUMNS: &str = "id, name, prompt, kind, interval_minutes, at_minutes, enabled, next_run_at, last_run_at, last_status, run_count, created_at, weekdays, target";

pub const MIGRATION: &str = "
    CREATE TABLE IF NOT EXISTS routines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prompt TEXT NOT NULL,
        kind TEXT NOT NULL,
        interval_minutes INTEGER,
        at_minutes INTEGER,
        enabled INTEGER NOT NULL DEFAULT 1,
        next_run_at INTEGER,
        last_run_at INTEGER,
        last_status TEXT,
        run_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_routines_next ON routines(next_run_at);
    CREATE TABLE IF NOT EXISTS routine_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
        ran_at INTEGER NOT NULL,
        origin TEXT NOT NULL,
        status TEXT NOT NULL,
        detail TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_routine_runs_routine ON routine_runs(routine_id, ran_at)
";

/// What sets off a routine besides the clock, and the days of a daily one.
pub const MIGRATION_EVENTS: &str = "ALTER TABLE routines ADD COLUMN weekdays INTEGER; ALTER TABLE routines ADD COLUMN target TEXT";

fn row_to_routine(row: &rusqlite::Row<'_>) -> rusqlite::Result<Routine> {
    Ok(Routine {
        id: row.get(0)?,
        name: row.get(1)?,
        prompt: row.get(2)?,
        kind: row.get(3)?,
        interval_minutes: row.get(4)?,
        at_minutes: row.get(5)?,
        enabled: row.get::<_, i64>(6)? != 0,
        next_run_at: row.get(7)?,
        last_run_at: row.get(8)?,
        last_status: row.get(9)?,
        run_count: row.get(10)?,
        created_at: row.get(11)?,
        weekdays: row.get(12)?,
        target: row.get(13)?,
    })
}

fn query(conn: &Connection, sql: &str, params: impl rusqlite::Params) -> Result<Vec<Routine>, String> {
    let mut statement = conn.prepare(sql).map_err(|e| format!("preparar consulta de rotinas: {e}"))?;
    let rows = statement.query_map(params, row_to_routine).map_err(|e| format!("consultar rotinas: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("ler rotinas: {e}"))
}

impl SchedulerStore {
    pub fn add_routine(&self, id: &str, name: &str, prompt: &str, trigger: &Trigger, now: i64) -> Result<Routine, String> {
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO routines (id, name, prompt, kind, interval_minutes, at_minutes, enabled, next_run_at, created_at, weekdays, target) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, ?9, ?10)",
            params![id, name, prompt, trigger.kind, trigger.interval_minutes, trigger.at_minutes, trigger.next_run_at, now, trigger.weekdays, trigger.target],
        )
        .map_err(|e| format!("inserir rotina: {e}"))?;
        drop(conn);
        self.get_routine(id)?.ok_or_else(|| "rotina sumiu logo após ser criada".to_string())
    }

    pub fn get_routine(&self, id: &str) -> Result<Option<Routine>, String> {
        let conn = self.lock()?;
        let found = query(&conn, &format!("SELECT {COLUMNS} FROM routines WHERE id = ?1"), params![id])?;
        Ok(found.into_iter().next())
    }

    /// Ativas primeiro, depois por próxima execução; as já concluídas por último.
    pub fn list_routines(&self) -> Result<Vec<Routine>, String> {
        let conn = self.lock()?;
        let order = "ORDER BY enabled DESC, next_run_at IS NULL, next_run_at ASC, created_at ASC";
        query(&conn, &format!("SELECT {COLUMNS} FROM routines {order}"), [])
    }

    pub fn due_routines(&self, now: i64) -> Result<Vec<Routine>, String> {
        let conn = self.lock()?;
        query(&conn, &format!("SELECT {COLUMNS} FROM routines WHERE enabled = 1 AND next_run_at <= ?1 ORDER BY next_run_at ASC"), params![now])
    }

    /// The routines that wait for something to happen on the computer.
    pub fn event_routines(&self, kind: &str) -> Result<Vec<Routine>, String> {
        let conn = self.lock()?;
        query(&conn, &format!("SELECT {COLUMNS} FROM routines WHERE enabled = 1 AND kind = ?1 ORDER BY created_at ASC"), params![kind])
    }

    /// Troca texto e gatilho; `enabled` só muda por [`Self::set_routine_enabled`].
    pub fn update_routine(&self, id: &str, name: &str, prompt: &str, trigger: Option<&Trigger>) -> Result<bool, String> {
        let conn = self.lock()?;
        let mut affected = conn
            .execute("UPDATE routines SET name = ?1, prompt = ?2 WHERE id = ?3", params![name, prompt, id])
            .map_err(|e| format!("atualizar rotina: {e}"))?;
        if let Some(t) = trigger {
            conn.execute(
                "UPDATE routines SET kind = ?1, interval_minutes = ?2, at_minutes = ?3, next_run_at = ?4, weekdays = ?5, target = ?6 WHERE id = ?7",
                params![t.kind, t.interval_minutes, t.at_minutes, t.next_run_at, t.weekdays, t.target, id],
            )
            .map_err(|e| format!("atualizar gatilho da rotina: {e}"))?;
            affected = affected.max(1);
        }
        Ok(affected > 0)
    }

    pub fn set_routine_enabled(&self, id: &str, enabled: bool, next_run_at: Option<i64>) -> Result<bool, String> {
        let conn = self.lock()?;
        let affected = conn
            .execute("UPDATE routines SET enabled = ?1, next_run_at = ?2 WHERE id = ?3", params![enabled, next_run_at, id])
            .map_err(|e| format!("pausar/retomar rotina: {e}"))?;
        Ok(affected > 0)
    }

    /// Reivindica uma rotina vencida movendo-a para a próxima execução ANTES de rodar: um turno
    /// lento ou uma queda do LLM não a dispara de novo na varredura seguinte. Rotina única que
    /// terminou fica na lista, desativada, com o histórico.
    pub fn advance_routine(&self, id: &str, next_run_at: Option<i64>) -> Result<bool, String> {
        let conn = self.lock()?;
        let affected = conn
            .execute("UPDATE routines SET next_run_at = ?1, enabled = ?2 WHERE id = ?3 AND enabled = 1", params![next_run_at, next_run_at.is_some(), id])
            .map_err(|e| format!("avançar rotina: {e}"))?;
        Ok(affected > 0)
    }

    pub fn delete_routine(&self, id: &str) -> Result<bool, String> {
        let conn = self.lock()?;
        let affected = conn.execute("DELETE FROM routines WHERE id = ?1", params![id]).map_err(|e| format!("remover rotina: {e}"))?;
        Ok(affected > 0)
    }

    pub fn record_run(&self, id: &str, at: i64, origin: &str, status: &str, detail: Option<&str>) -> Result<(), String> {
        let conn = self.lock()?;
        let exists = conn.query_row("SELECT 1 FROM routines WHERE id = ?1", params![id], |_| Ok(())).optional().map_err(|e| format!("rotina da execução: {e}"))?;
        if exists.is_none() {
            return Ok(());
        }
        conn.execute("INSERT INTO routine_runs (routine_id, ran_at, origin, status, detail) VALUES (?1, ?2, ?3, ?4, ?5)", params![id, at, origin, status, detail])
            .map_err(|e| format!("gravar execução: {e}"))?;
        conn.execute(
            "DELETE FROM routine_runs WHERE routine_id = ?1 AND id NOT IN (SELECT id FROM routine_runs WHERE routine_id = ?1 ORDER BY id DESC LIMIT ?2)",
            params![id, KEEP_RUNS],
        )
        .map_err(|e| format!("podar histórico: {e}"))?;
        conn.execute("UPDATE routines SET last_run_at = ?1, last_status = ?2, run_count = run_count + 1 WHERE id = ?3", params![at, status, id])
            .map_err(|e| format!("atualizar última execução: {e}"))?;
        Ok(())
    }

    /// Mais recentes primeiro.
    pub fn routine_runs(&self, id: &str, limit: i64) -> Result<Vec<RoutineRun>, String> {
        let conn = self.lock()?;
        let mut statement = conn
            .prepare("SELECT id, routine_id, ran_at, origin, status, detail FROM routine_runs WHERE routine_id = ?1 ORDER BY id DESC LIMIT ?2")
            .map_err(|e| format!("preparar histórico: {e}"))?;
        let rows = statement
            .query_map(params![id, limit], |r| {
                Ok(RoutineRun { id: r.get(0)?, routine_id: r.get(1)?, ran_at: r.get(2)?, origin: r.get(3)?, status: r.get(4)?, detail: r.get(5)? })
            })
            .map_err(|e| format!("consultar histórico: {e}"))?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("ler histórico: {e}"))
    }

    /// Apaga todas as rotinas (e o histórico, por cascata) — usado por `clear_history`.
    pub fn clear_routines(&self) -> Result<usize, String> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM routines", []).map_err(|e| format!("limpar rotinas: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn trigger(kind: &'static str, next: i64) -> Trigger {
        Trigger { kind, interval_minutes: (kind == "interval").then_some(30), next_run_at: Some(next), ..Trigger::default() }
    }

    fn store() -> SchedulerStore {
        SchedulerStore::open_in_memory().unwrap()
    }

    #[test]
    fn add_then_get_round_trips_every_field() {
        let s = store();
        let r = s.add_routine("a", "água", "lembra de beber", &trigger("interval", 500), 7).unwrap();
        assert_eq!((r.kind.as_str(), r.interval_minutes, r.next_run_at, r.enabled, r.run_count, r.created_at), ("interval", Some(30), Some(500), true, 0, 7));
    }

    #[test]
    fn due_returns_only_enabled_expired_routines() {
        let s = store();
        s.add_routine("due", "a", "p", &trigger("once", 100), 0).unwrap();
        s.add_routine("later", "b", "p", &trigger("once", 900), 0).unwrap();
        s.add_routine("paused", "c", "p", &trigger("once", 100), 0).unwrap();
        s.set_routine_enabled("paused", false, Some(100)).unwrap();
        assert_eq!(s.due_routines(500).unwrap().iter().map(|r| r.id.as_str()).collect::<Vec<_>>(), ["due"]);
    }

    /// A rotina única vence uma vez só: depois de reivindicada sai da fila, mas continua na lista.
    #[test]
    fn a_finished_once_routine_is_claimed_once_and_stays_listed_as_done() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("once", 100), 0).unwrap();
        assert!(s.advance_routine("a", None).unwrap());
        assert!(!s.advance_routine("a", None).unwrap(), "segunda reivindicação precisa falhar");
        assert!(s.due_routines(1_000).unwrap().is_empty());
        let r = s.get_routine("a").unwrap().unwrap();
        assert_eq!((r.enabled, r.next_run_at), (false, None));
    }

    #[test]
    fn a_paused_routine_cannot_be_claimed() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("interval", 100), 0).unwrap();
        s.set_routine_enabled("a", false, Some(100)).unwrap();
        assert!(!s.advance_routine("a", Some(999)).unwrap());
    }

    #[test]
    fn record_run_keeps_only_the_latest_runs_and_counts_all() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("interval", 100), 0).unwrap();
        for i in 0..(KEEP_RUNS + 5) {
            s.record_run("a", i, "schedule", "ok", Some("fala")).unwrap();
        }
        let runs = s.routine_runs("a", 100).unwrap();
        assert_eq!(runs.len() as i64, KEEP_RUNS);
        assert_eq!(runs[0].ran_at, KEEP_RUNS + 4, "mais recente primeiro");
        let r = s.get_routine("a").unwrap().unwrap();
        assert_eq!((r.run_count as i64, r.last_status.as_deref()), (KEEP_RUNS + 5, Some("ok")));
    }

    #[test]
    fn record_run_for_a_deleted_routine_is_a_no_op() {
        let s = store();
        s.record_run("ghost", 1, "schedule", "ok", None).unwrap();
        assert!(s.routine_runs("ghost", 10).unwrap().is_empty());
    }

    #[test]
    fn deleting_a_routine_removes_its_history() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("interval", 100), 0).unwrap();
        s.record_run("a", 1, "manual", "ok", None).unwrap();
        assert!(s.delete_routine("a").unwrap());
        assert!(s.routine_runs("a", 10).unwrap().is_empty());
        assert!(!s.delete_routine("a").unwrap());
    }

    #[test]
    fn update_changes_text_and_optionally_the_trigger() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("interval", 100), 0).unwrap();
        s.update_routine("a", "novo", "outro", None).unwrap();
        assert_eq!(s.get_routine("a").unwrap().unwrap().next_run_at, Some(100));
        s.update_routine("a", "novo", "outro", Some(&trigger("once", 777))).unwrap();
        let r = s.get_routine("a").unwrap().unwrap();
        assert_eq!((r.name.as_str(), r.kind.as_str(), r.next_run_at, r.interval_minutes), ("novo", "once", Some(777), None));
    }

    #[test]
    fn clear_routines_reports_how_many_went() {
        let s = store();
        s.add_routine("a", "x", "p", &trigger("once", 1), 0).unwrap();
        assert_eq!(s.clear_routines().unwrap(), 1);
        assert_eq!(s.clear_routines().unwrap(), 0);
    }

    #[test]
    fn an_event_routine_is_not_due_by_the_clock_and_can_be_paused() {
        let s = store();
        let steam = Trigger { kind: "app", target: Some("Steam".into()), ..Trigger::default() };
        s.add_routine("a", "x", "p", &steam, 0).unwrap();
        assert!(s.due_routines(i64::MAX).unwrap().is_empty());
        assert_eq!(s.event_routines("app").unwrap()[0].target.as_deref(), Some("Steam"));
        s.set_routine_enabled("a", false, None).unwrap();
        assert!(s.event_routines("app").unwrap().is_empty());
    }
}
