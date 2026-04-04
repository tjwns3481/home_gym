use rusqlite::{Connection, params};

use crate::db;
use crate::models::{PersonalRecord, Session, Set, TodaySummary, WeeklyStats};

// ---------------------------------------------------------------------------
// Internal helpers – accept a plain &Connection so unit tests can use
// an in-memory database without going through Tauri AppHandle.
// ---------------------------------------------------------------------------

/// Row-to-Session mapping (columns 0-6).
fn row_to_session(row: &rusqlite::Row<'_>) -> rusqlite::Result<Session> {
    Ok(Session {
        id: row.get(0)?,
        date: row.get(1)?,
        total_volume_kg: row.get(2)?,
        duration_minutes: row.get(3)?,
        memo: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

/// Row-to-Set mapping (columns 0-9).
fn row_to_set(row: &rusqlite::Row<'_>) -> rusqlite::Result<Set> {
    Ok(Set {
        id: row.get(0)?,
        session_id: row.get(1)?,
        exercise_id: row.get(2)?,
        set_number: row.get(3)?,
        reps: row.get(4)?,
        weight_kg: row.get(5)?,
        volume_kg: row.get(6)?,
        estimated_at: row.get(7)?,
        notes: row.get(8)?,
        created_at: row.get(9)?,
    })
}

/// Core derived-query implementation.
///
/// Looks up the most-recent session whose `date` equals today (UTC date from
/// SQLite's `date('now')`).  When found it fetches all sets for that session
/// and sums their `volume_kg` to produce `total_volume_kg`.
///
/// Returns `Ok(TodaySummary { session: None, sets: [], total_volume_kg: 0.0 })`
/// when there is no session today.
pub fn db_get_today_summary(conn: &Connection) -> Result<TodaySummary, String> {
    // Fetch the most-recent session for today (there could be more than one).
    // We pick the latest by `created_at` so the result is deterministic.
    let session_result: rusqlite::Result<Session> = conn.query_row(
        "SELECT id, date, total_volume_kg, duration_minutes, memo, created_at, updated_at
         FROM sessions
         WHERE date = date('now')
         ORDER BY created_at DESC
         LIMIT 1",
        [],
        row_to_session,
    );

    let session = match session_result {
        Ok(s) => s,
        Err(rusqlite::Error::QueryReturnedNoRows) => {
            // No workout today — return the empty summary.
            return Ok(TodaySummary {
                session: None,
                sets: Vec::new(),
                total_volume_kg: 0.0,
            });
        }
        Err(e) => return Err(e.to_string()),
    };

    // Fetch all sets for this session ordered by set_number.
    let mut stmt = conn
        .prepare(
            "SELECT id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg,
                    estimated_at, notes, created_at
             FROM sets
             WHERE session_id = ?1
             ORDER BY set_number ASC",
        )
        .map_err(|e| e.to_string())?;

    let sets: Vec<Set> = stmt
        .query_map(params![session.id], row_to_set)
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    // Sum volume_kg across all sets.
    let total_volume_kg: f64 = sets.iter().map(|s| s.volume_kg).sum();

    Ok(TodaySummary {
        session: Some(session),
        sets,
        total_volume_kg,
    })
}

// ---------------------------------------------------------------------------
// Tauri command
// ---------------------------------------------------------------------------

/// Return today's workout summary.
///
/// Exposed to the frontend via `invoke('get_today_summary')`.
/// Returns a `TodaySummary` whose `session` field is `null` when there is no
/// workout logged for today.
#[tauri::command]
pub async fn get_today_summary(app: tauri::AppHandle) -> Result<TodaySummary, String> {
    use tauri::Manager;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    let conn = db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))?;

    db_get_today_summary(&conn)
}

// ---------------------------------------------------------------------------
// get_weekly_stats – public helper + Tauri command
// ---------------------------------------------------------------------------

/// Return aggregate statistics for sessions that fall within the last 7 days
/// (inclusive of today, going back 6 days: `date('now', '-6 days')` through
/// `date('now')`).
///
/// Aggregates are computed in a single SQL query joining `sessions` and `sets`
/// so that the derived values are always consistent with stored data.
///
/// Returns `WeeklyStats { session_count: 0, total_volume_kg: 0.0, exercise_count: 0 }`
/// when there is no data for the period.
pub fn db_get_weekly_stats(conn: &Connection) -> Result<WeeklyStats, String> {
    let stats: WeeklyStats = conn
        .query_row(
            "SELECT
                 COUNT(DISTINCT s.id)          AS session_count,
                 COALESCE(SUM(st.volume_kg), 0.0) AS total_volume_kg,
                 COUNT(DISTINCT st.exercise_id) AS exercise_count
             FROM sessions s
             LEFT JOIN sets st ON st.session_id = s.id
             WHERE s.date >= date('now', '-6 days')
               AND s.date <= date('now')",
            [],
            |row| {
                Ok(WeeklyStats {
                    session_count: row.get(0)?,
                    total_volume_kg: row.get(1)?,
                    exercise_count: row.get(2)?,
                })
            },
        )
        .map_err(|e| e.to_string())?;

    Ok(stats)
}

/// Return weekly workout statistics.
///
/// Exposed to the frontend via `invoke('get_weekly_stats')`.
#[tauri::command]
pub async fn get_weekly_stats(app: tauri::AppHandle) -> Result<WeeklyStats, String> {
    use tauri::Manager;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    let conn = db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))?;

    db_get_weekly_stats(&conn)
}

// ---------------------------------------------------------------------------
// Personal Records
// ---------------------------------------------------------------------------

/// Core derived-query: per-exercise maximum weight lifted across all recorded sets.
///
/// JOINs `sets` with `exercises`, groups by `exercise_id`, and returns the
/// maximum `weight_kg` for each exercise.  Results are sorted descending by
/// `max_weight_kg` so the heaviest lift appears first.
///
/// Returns `Ok(vec![])` when no sets have been recorded yet.
pub fn db_get_personal_records(conn: &Connection) -> Result<Vec<PersonalRecord>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT s.exercise_id,
                    e.name          AS exercise_name,
                    MAX(s.weight_kg) AS max_weight_kg
             FROM sets s
             JOIN exercises e ON e.id = s.exercise_id
             GROUP BY s.exercise_id
             ORDER BY max_weight_kg DESC",
        )
        .map_err(|e| e.to_string())?;

    let records: Vec<PersonalRecord> = stmt
        .query_map([], |row| {
            Ok(PersonalRecord {
                exercise_id: row.get(0)?,
                exercise_name: row.get(1)?,
                max_weight_kg: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    Ok(records)
}

/// Tauri command: return the personal record (max weight) for every exercise
/// that has at least one set recorded.
///
/// Exposed to the frontend via `invoke('get_personal_records')`.
/// Returns a JSON array sorted by `max_weight_kg` descending.
#[tauri::command]
pub async fn get_personal_records(app: tauri::AppHandle) -> Result<Vec<PersonalRecord>, String> {
    use tauri::Manager;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    let conn = db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))?;

    db_get_personal_records(&conn)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::models::CreateSet;
    use crate::commands::sets::create_set_conn;

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    /// Insert a session with an explicit date directly (bypasses Tauri state).
    fn insert_session(conn: &Connection, id: &str, date: &str) {
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES (?1, ?2, 0, 0)",
            params![id, date],
        )
        .expect("failed to insert test session");
    }

    /// Insert a set for the given session/exercise (uses the existing helper).
    fn insert_set(
        conn: &Connection,
        session_id: &str,
        exercise_id: &str,
        set_number: i64,
        reps: i64,
        weight_kg: f64,
    ) {
        create_set_conn(
            conn,
            CreateSet {
                session_id: session_id.to_string(),
                exercise_id: exercise_id.to_string(),
                set_number,
                reps,
                weight_kg,
                estimated_at: None,
                notes: None,
            },
        )
        .expect("failed to insert test set");
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: no workout today
    // -----------------------------------------------------------------------

    /// When no session exists at all the summary must report None + zero volume.
    #[test]
    fn test_no_session_returns_empty_summary() {
        let conn = open_in_memory().expect("in-memory db");

        let summary = db_get_today_summary(&conn).expect("query should not error");

        assert!(
            summary.session.is_none(),
            "session should be None when no workout today"
        );
        assert!(summary.sets.is_empty(), "sets should be empty");
        assert_eq!(
            summary.total_volume_kg, 0.0,
            "total_volume_kg should be 0.0"
        );
    }

    /// When a session exists but for a past date the summary should be empty.
    #[test]
    fn test_past_session_not_returned_as_today() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_past", "2000-01-01");

        let summary = db_get_today_summary(&conn).expect("query should not error");

        assert!(
            summary.session.is_none(),
            "a past session must not appear in today's summary"
        );
        assert!(summary.sets.is_empty());
        assert_eq!(summary.total_volume_kg, 0.0);
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: workout exists today
    // -----------------------------------------------------------------------

    /// A session dated today must be returned with its sets and total volume.
    #[test]
    fn test_today_session_returns_summary() {
        let conn = open_in_memory().expect("in-memory db");

        // Insert a session dated today using SQLite's date('now').
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_today', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        // 3 sets: 5 × 100 kg, 5 × 100 kg, 3 × 100 kg  → 500 + 500 + 300 = 1300 kg
        insert_set(&conn, "sess_today", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_today", "ex_bench_press", 2, 5, 100.0);
        insert_set(&conn, "sess_today", "ex_bench_press", 3, 3, 100.0);

        let summary = db_get_today_summary(&conn).expect("query should not error");

        assert!(summary.session.is_some(), "today's session should be present");
        let session = summary.session.unwrap();
        assert_eq!(session.id, "sess_today");

        assert_eq!(summary.sets.len(), 3, "should return all 3 sets");
        assert_eq!(
            summary.total_volume_kg, 1300.0,
            "total_volume_kg = 500 + 500 + 300"
        );
    }

    /// Sets must come back ordered by set_number ascending.
    #[test]
    fn test_sets_ordered_by_set_number() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_order', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        // Insert in reverse order to verify sorting.
        insert_set(&conn, "sess_order", "ex_bench_press", 3, 5, 80.0);
        insert_set(&conn, "sess_order", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_order", "ex_bench_press", 2, 5, 80.0);

        let summary = db_get_today_summary(&conn).expect("query ok");

        assert_eq!(summary.sets[0].set_number, 1);
        assert_eq!(summary.sets[1].set_number, 2);
        assert_eq!(summary.sets[2].set_number, 3);
    }

    /// When today's session has no sets the summary still reports the session
    /// but with an empty set list and zero volume.
    #[test]
    fn test_today_session_no_sets() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_empty', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        let summary = db_get_today_summary(&conn).expect("query ok");

        assert!(summary.session.is_some());
        assert!(summary.sets.is_empty(), "no sets yet");
        assert_eq!(summary.total_volume_kg, 0.0);
    }

    /// Multiple sessions today — only the most-recent (by created_at) is used.
    #[test]
    fn test_multiple_today_sessions_returns_most_recent() {
        let conn = open_in_memory().expect("in-memory db");

        // Insert two sessions for today; second one is newer (higher created_at).
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes, created_at)
             VALUES ('sess_first', date('now'), 0, 0, '2026-04-04T08:00:00Z')",
            [],
        )
        .expect("insert sess_first");
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes, created_at)
             VALUES ('sess_second', date('now'), 0, 0, '2026-04-04T10:00:00Z')",
            [],
        )
        .expect("insert sess_second");

        // Add a set to the second (most-recent) session.
        insert_set(&conn, "sess_second", "ex_squat", 1, 5, 120.0);

        let summary = db_get_today_summary(&conn).expect("query ok");

        let session = summary.session.expect("session should exist");
        assert_eq!(
            session.id, "sess_second",
            "should return the most-recent session"
        );
        assert_eq!(summary.sets.len(), 1);
        assert_eq!(summary.total_volume_kg, 600.0);
    }

    /// Verify that total_volume_kg is the sum of all set volumes, not a stored value.
    #[test]
    fn test_total_volume_kg_is_derived_from_sets() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_vol', date('now'), 9999.0, 0)",
            [],
        )
        .expect("insert session with stale stored volume");

        // 2 × 10 × 50 kg = 1000 kg
        insert_set(&conn, "sess_vol", "ex_deadlift", 1, 10, 50.0);
        insert_set(&conn, "sess_vol", "ex_deadlift", 2, 10, 50.0);

        let summary = db_get_today_summary(&conn).expect("query ok");

        // The derived total must reflect actual sets, not the stored 9999.0.
        assert_eq!(
            summary.total_volume_kg, 1000.0,
            "total_volume_kg is derived from sets, not the sessions column"
        );
    }

    // -----------------------------------------------------------------------
    // Personal Records tests
    // -----------------------------------------------------------------------

    /// RED: When no sets exist at all, personal records must return an empty list.
    #[test]
    fn test_personal_records_empty_when_no_sets() {
        let conn = open_in_memory().expect("in-memory db");

        let records = db_get_personal_records(&conn).expect("query should not error");

        assert!(
            records.is_empty(),
            "personal records should be empty when no sets recorded"
        );
    }

    /// GREEN: Single exercise with multiple sets — only the maximum weight is returned.
    #[test]
    fn test_personal_record_returns_max_weight_per_exercise() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_pr', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        // Three sets for bench press: 80, 100, 90 kg — max must be 100.
        insert_set(&conn, "sess_pr", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_pr", "ex_bench_press", 2, 5, 100.0);
        insert_set(&conn, "sess_pr", "ex_bench_press", 3, 3, 90.0);

        let records = db_get_personal_records(&conn).expect("query should not error");

        assert_eq!(records.len(), 1, "one exercise -> one record");
        assert_eq!(records[0].exercise_id, "ex_bench_press");
        assert_eq!(records[0].exercise_name, "Bench Press");
        assert_eq!(records[0].max_weight_kg, 100.0);
    }

    /// GREEN: Multiple exercises — one record per exercise, each with its own max.
    #[test]
    fn test_personal_records_one_entry_per_exercise() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_multi', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        insert_set(&conn, "sess_multi", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_multi", "ex_squat", 2, 5, 140.0);
        insert_set(&conn, "sess_multi", "ex_deadlift", 3, 3, 180.0);

        let records = db_get_personal_records(&conn).expect("query ok");

        assert_eq!(records.len(), 3, "three exercises -> three records");

        // Exercise names must all be present.
        let names: Vec<&str> = records.iter().map(|r| r.exercise_name.as_str()).collect();
        assert!(names.contains(&"Bench Press"));
        assert!(names.contains(&"Squat"));
        assert!(names.contains(&"Deadlift"));
    }

    /// REFACTOR: Results must be sorted by max_weight_kg descending.
    #[test]
    fn test_personal_records_sorted_by_weight_descending() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_sort', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        // Bench Press 100 kg, Squat 140 kg, Deadlift 180 kg.
        insert_set(&conn, "sess_sort", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_sort", "ex_squat", 2, 5, 140.0);
        insert_set(&conn, "sess_sort", "ex_deadlift", 3, 3, 180.0);

        let records = db_get_personal_records(&conn).expect("query ok");

        assert_eq!(records.len(), 3);
        // First must be the heaviest.
        assert_eq!(
            records[0].max_weight_kg, 180.0,
            "heaviest exercise should be first"
        );
        assert_eq!(records[1].max_weight_kg, 140.0);
        assert_eq!(records[2].max_weight_kg, 100.0);
    }

    /// REFACTOR: exercise_name is properly joined from the exercises table.
    #[test]
    fn test_personal_records_exercise_name_is_joined() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('sess_name', date('now'), 0, 0)",
            [],
        )
        .expect("insert session");

        insert_set(&conn, "sess_name", "ex_overhead_press", 1, 5, 60.0);

        let records = db_get_personal_records(&conn).expect("query ok");

        assert_eq!(records.len(), 1);
        assert_eq!(records[0].exercise_id, "ex_overhead_press");
        assert_eq!(records[0].exercise_name, "Overhead Press");
        assert_eq!(records[0].max_weight_kg, 60.0);
    }

    // -----------------------------------------------------------------------
    // get_weekly_stats tests
    // -----------------------------------------------------------------------

    /// RED: no data at all – all fields should be zero.
    #[test]
    fn test_weekly_stats_no_data_returns_zeros() {
        let conn = open_in_memory().expect("in-memory db");

        let stats = db_get_weekly_stats(&conn).expect("query should not error");

        assert_eq!(stats.session_count, 0, "session_count should be 0 with no data");
        assert_eq!(
            stats.total_volume_kg, 0.0,
            "total_volume_kg should be 0.0 with no data"
        );
        assert_eq!(stats.exercise_count, 0, "exercise_count should be 0 with no data");
    }

    /// Sessions older than 7 days (i.e. more than 6 days before today) must not
    /// be included.
    #[test]
    fn test_weekly_stats_excludes_old_sessions() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_old', date('now', '-8 days'), 0, 0)",
            [],
        )
        .expect("insert old session");
        insert_set(&conn, "ws_old", "ex_bench_press", 1, 5, 100.0);

        let stats = db_get_weekly_stats(&conn).expect("query ok");

        assert_eq!(stats.session_count, 0, "sessions 8 days ago should be excluded");
        assert_eq!(stats.total_volume_kg, 0.0);
        assert_eq!(stats.exercise_count, 0);
    }

    /// Sessions within the last 7 days (inclusive of today and -6 days) are counted.
    /// A session exactly 7 days ago is outside the window.
    #[test]
    fn test_weekly_stats_counts_sessions_within_window() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_today', date('now'), 0, 0)",
            [],
        )
        .expect("insert today session");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_6d', date('now', '-6 days'), 0, 0)",
            [],
        )
        .expect("insert 6-day-ago session");

        // This one is outside the window.
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_7d', date('now', '-7 days'), 0, 0)",
            [],
        )
        .expect("insert 7-day-ago session");

        let stats = db_get_weekly_stats(&conn).expect("query ok");

        assert_eq!(
            stats.session_count, 2,
            "today and 6-days-ago should be counted; 7-days-ago excluded"
        );
    }

    /// total_volume_kg aggregates set volumes from all in-window sessions.
    #[test]
    fn test_weekly_stats_aggregates_volume_across_sessions() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_a', date('now'), 0, 0)",
            [],
        )
        .expect("insert ws_a");
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_b', date('now', '-3 days'), 0, 0)",
            [],
        )
        .expect("insert ws_b");

        // ws_a: 5 x 100 kg = 500 kg
        insert_set(&conn, "ws_a", "ex_bench_press", 1, 5, 100.0);
        // ws_b: 3 x 60 kg = 180 kg
        insert_set(&conn, "ws_b", "ex_squat", 1, 3, 60.0);

        let stats = db_get_weekly_stats(&conn).expect("query ok");

        assert_eq!(stats.session_count, 2);
        assert_eq!(stats.total_volume_kg, 680.0, "500 + 180 = 680");
    }

    /// exercise_count counts distinct exercise IDs across all in-window sessions.
    #[test]
    fn test_weekly_stats_counts_distinct_exercises() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_ex', date('now'), 0, 0)",
            [],
        )
        .expect("insert ws_ex");

        // Two sets for bench press and one set for squat => 2 distinct exercises.
        insert_set(&conn, "ws_ex", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "ws_ex", "ex_bench_press", 2, 5, 100.0);
        insert_set(&conn, "ws_ex", "ex_squat", 3, 5, 80.0);

        let stats = db_get_weekly_stats(&conn).expect("query ok");

        assert_eq!(stats.exercise_count, 2, "should count 2 distinct exercises");
    }

    /// A session within the window that has no sets: session_count = 1,
    /// volume = 0, exercises = 0.
    #[test]
    fn test_weekly_stats_session_with_no_sets() {
        let conn = open_in_memory().expect("in-memory db");

        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES ('ws_nosets', date('now'), 0, 0)",
            [],
        )
        .expect("insert ws_nosets");

        let stats = db_get_weekly_stats(&conn).expect("query ok");

        assert_eq!(stats.session_count, 1, "session exists even with no sets");
        assert_eq!(stats.total_volume_kg, 0.0, "no sets means zero volume");
        assert_eq!(stats.exercise_count, 0, "no sets means zero distinct exercises");
    }
}
