use rusqlite::{Connection, params};

use crate::db;
use crate::models::{ExerciseStats, GrowthTrend};

// ---------------------------------------------------------------------------
// Internal helper – accepts a plain &Connection so unit tests can use an
// in-memory database without going through Tauri AppHandle.
// ---------------------------------------------------------------------------

/// Aggregate exercise statistics across all recorded sets.
///
/// For each exercise that has at least one set recorded the function returns:
/// - `max_weight_kg` – the heaviest single-set weight across all time.
/// - `total_volume_30d` – sum of `volume_kg` for sets whose session falls
///   within the last 30 days (inclusive: `date('now', '-29 days')` through
///   `date('now')`).
/// - `session_count` – number of distinct sessions that contain at least one
///   set for the exercise (all time, not limited to 30 days).
///
/// When `exercise_id` is `Some(id)` only the matching exercise is returned;
/// when it is `None` all exercises are returned, sorted by `exercise_name`
/// ascending.
///
/// Returns `Ok(vec![])` when there is no matching data.
pub fn db_get_exercise_stats(
    conn: &Connection,
    exercise_id: Option<&str>,
) -> Result<Vec<ExerciseStats>, String> {
    // We build a single query that:
    //   1. JOINs sets → sessions (for the date) and sets → exercises (for the name).
    //   2. Groups by exercise_id.
    //   3. Computes MAX(weight_kg) over all time, SUM of volume_kg within 30 days
    //      via CASE expression, and COUNT(DISTINCT session_id) over all time.
    //
    // Using an optional WHERE clause that is either a literal `1=1` (all
    // exercises) or a prepared-statement parameter for the specific exercise.
    // This avoids any string interpolation in the SQL.

    // Two variants to keep the prepared-statement parameter count predictable.
    if let Some(id) = exercise_id {
        let mut stmt = conn
            .prepare(
                "SELECT
                     s.exercise_id,
                     e.name                                          AS exercise_name,
                     MAX(s.weight_kg)                               AS max_weight_kg,
                     COALESCE(SUM(
                         CASE
                             WHEN sess.date >= date('now', '-29 days')
                              AND sess.date <= date('now')
                             THEN s.volume_kg
                             ELSE 0.0
                         END
                     ), 0.0)                                        AS total_volume_30d,
                     COUNT(DISTINCT s.session_id)                   AS session_count
                 FROM sets s
                 JOIN sessions sess ON sess.id = s.session_id
                 JOIN exercises e   ON e.id    = s.exercise_id
                 WHERE s.exercise_id = ?1
                 GROUP BY s.exercise_id
                 ORDER BY e.name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![id], |row| {
                Ok(ExerciseStats {
                    exercise_id: row.get(0)?,
                    exercise_name: row.get(1)?,
                    max_weight_kg: row.get(2)?,
                    total_volume_30d: row.get(3)?,
                    session_count: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?;

        Ok(rows)
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT
                     s.exercise_id,
                     e.name                                          AS exercise_name,
                     MAX(s.weight_kg)                               AS max_weight_kg,
                     COALESCE(SUM(
                         CASE
                             WHEN sess.date >= date('now', '-29 days')
                              AND sess.date <= date('now')
                             THEN s.volume_kg
                             ELSE 0.0
                         END
                     ), 0.0)                                        AS total_volume_30d,
                     COUNT(DISTINCT s.session_id)                   AS session_count
                 FROM sets s
                 JOIN sessions sess ON sess.id = s.session_id
                 JOIN exercises e   ON e.id    = s.exercise_id
                 GROUP BY s.exercise_id
                 ORDER BY e.name ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(ExerciseStats {
                    exercise_id: row.get(0)?,
                    exercise_name: row.get(1)?,
                    max_weight_kg: row.get(2)?,
                    total_volume_30d: row.get(3)?,
                    session_count: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?;

        Ok(rows)
    }
}

// ---------------------------------------------------------------------------
// Tauri command
// ---------------------------------------------------------------------------

/// Return aggregate statistics for every exercise (or a single exercise when
/// `exercise_id` is supplied).
///
/// Exposed to the frontend via `invoke('get_exercise_stats')`.
/// Returns a JSON array sorted by `exercise_name` ascending.
#[tauri::command]
pub async fn get_exercise_stats(
    app: tauri::AppHandle,
    exercise_id: Option<String>,
) -> Result<Vec<ExerciseStats>, String> {
    use tauri::Manager;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    let conn = db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))?;

    db_get_exercise_stats(&conn, exercise_id.as_deref())
}

// ---------------------------------------------------------------------------
// Growth Trend: internal helper
// ---------------------------------------------------------------------------

/// Return a time-series of the maximum weight lifted per day for one or all
/// exercises.
///
/// Each row in the result represents one `(date, exercise_id)` pair and
/// contains the highest `weight_kg` recorded in any set on that date for that
/// exercise.
///
/// Parameters:
/// - `exercise_id`: when `Some(id)` only the matching exercise is returned;
///   when `None` all exercises are included.
/// - `start_date`: ISO-8601 date (`YYYY-MM-DD`); rows before this date are
///   excluded.  `None` means no lower bound.
/// - `end_date`: ISO-8601 date (`YYYY-MM-DD`); rows after this date are
///   excluded.  `None` means no upper bound.
///
/// Results are ordered by `date` ASC, then `exercise_id` ASC.
pub fn db_get_growth_trend(
    conn: &Connection,
    exercise_id: Option<&str>,
    start_date: Option<&str>,
    end_date: Option<&str>,
) -> Result<Vec<GrowthTrend>, String> {
    // Build WHERE clause predicates as booleans that are safe to embed because
    // they only ever compare against prepared-statement parameters, never
    // against raw user input.
    //
    // SQLite evaluates `?N` as NULL when the parameter slot is bound to a NULL
    // value.  We use the idiom `(?N IS NULL OR col = ?N)` so that passing NULL
    // disables that filter.
    //
    // We need deterministic slot indices for all four optional parameters:
    //   ?1 = exercise_id  (NULL ⟹ all exercises)
    //   ?2 = start_date   (NULL ⟹ no lower bound)
    //   ?3 = end_date     (NULL ⟹ no upper bound)

    let sql = "
        SELECT
            sess.date              AS date,
            s.exercise_id          AS exercise_id,
            MAX(s.weight_kg)       AS weight_kg
        FROM sets s
        JOIN sessions sess ON sess.id = s.session_id
        WHERE (?1 IS NULL OR s.exercise_id = ?1)
          AND (?2 IS NULL OR sess.date >= ?2)
          AND (?3 IS NULL OR sess.date <= ?3)
        GROUP BY sess.date, s.exercise_id
        ORDER BY sess.date ASC, s.exercise_id ASC
    ";

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(
            params![exercise_id, start_date, end_date],
            |row| {
                Ok(GrowthTrend {
                    date: row.get(0)?,
                    exercise_id: row.get(1)?,
                    weight_kg: row.get(2)?,
                })
            },
        )
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    Ok(rows)
}

// ---------------------------------------------------------------------------
// Tauri command – growth trend
// ---------------------------------------------------------------------------

/// Return the maximum-weight-per-day time series for one or all exercises.
///
/// Exposed to the frontend via `invoke('get_growth_trend')`.
///
/// Optional parameters:
/// - `exercise_id` – restrict to a single exercise.
/// - `start_date`  – ISO-8601 lower bound (inclusive).
/// - `end_date`    – ISO-8601 upper bound (inclusive).
#[tauri::command]
pub async fn get_growth_trend(
    app: tauri::AppHandle,
    exercise_id: Option<String>,
    start_date: Option<String>,
    end_date: Option<String>,
) -> Result<Vec<GrowthTrend>, String> {
    use tauri::Manager;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    let conn = db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))?;

    db_get_growth_trend(
        &conn,
        exercise_id.as_deref(),
        start_date.as_deref(),
        end_date.as_deref(),
    )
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

    fn insert_session(conn: &Connection, id: &str, date: &str) {
        conn.execute(
            "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes)
             VALUES (?1, ?2, 0, 0)",
            params![id, date],
        )
        .expect("failed to insert test session");
    }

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
    // RED: empty database
    // -----------------------------------------------------------------------

    /// When no sets exist the result must be an empty vector.
    #[test]
    fn test_exercise_stats_empty_when_no_data() {
        let conn = open_in_memory().expect("in-memory db");

        let stats = db_get_exercise_stats(&conn, None).expect("query should not error");

        assert!(
            stats.is_empty(),
            "should return empty vec when no sets have been recorded"
        );
    }

    /// Filtering by a specific exercise that has no data also returns empty.
    #[test]
    fn test_exercise_stats_empty_for_unknown_exercise() {
        let conn = open_in_memory().expect("in-memory db");

        let stats =
            db_get_exercise_stats(&conn, Some("ex_nonexistent")).expect("query should not error");

        assert!(
            stats.is_empty(),
            "unknown exercise_id should yield empty result"
        );
    }

    // -----------------------------------------------------------------------
    // GREEN: basic aggregation
    // -----------------------------------------------------------------------

    /// Single exercise with multiple sets – max_weight_kg, total_volume_30d
    /// and session_count must be computed correctly.
    #[test]
    fn test_exercise_stats_single_exercise() {
        let conn = open_in_memory().expect("in-memory db");

        // Session dated today (within 30-day window).
        insert_session(&conn, "sess_a", &today_offset(0));

        // 3 sets for bench press: 80 kg × 5, 100 kg × 5, 90 kg × 3
        // volume: 400 + 500 + 270 = 1170 kg
        insert_set(&conn, "sess_a", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_a", "ex_bench_press", 2, 5, 100.0);
        insert_set(&conn, "sess_a", "ex_bench_press", 3, 3, 90.0);

        let stats =
            db_get_exercise_stats(&conn, None).expect("query should not error");

        assert_eq!(stats.len(), 1, "one exercise -> one row");
        let row = &stats[0];
        assert_eq!(row.exercise_id, "ex_bench_press");
        assert_eq!(row.exercise_name, "Bench Press");
        assert_eq!(row.max_weight_kg, 100.0, "max weight must be 100 kg");
        assert_eq!(
            row.total_volume_30d, 1170.0,
            "total volume within 30d: 400+500+270=1170"
        );
        assert_eq!(row.session_count, 1, "one distinct session");
    }

    /// Multiple exercises – one row per exercise, sorted by name ascending.
    #[test]
    fn test_exercise_stats_multiple_exercises() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_multi", &today_offset(0));

        insert_set(&conn, "sess_multi", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_multi", "ex_squat", 2, 5, 140.0);
        insert_set(&conn, "sess_multi", "ex_deadlift", 3, 3, 180.0);

        let stats = db_get_exercise_stats(&conn, None).expect("query ok");

        assert_eq!(stats.len(), 3, "three exercises -> three rows");

        // Names sorted ascending: Bench Press, Deadlift, Squat
        assert_eq!(stats[0].exercise_name, "Bench Press");
        assert_eq!(stats[1].exercise_name, "Deadlift");
        assert_eq!(stats[2].exercise_name, "Squat");
    }

    // -----------------------------------------------------------------------
    // GREEN: exercise_id filter
    // -----------------------------------------------------------------------

    /// Filtering by exercise_id returns only the matching exercise.
    #[test]
    fn test_exercise_stats_filtered_by_exercise_id() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_filter", &today_offset(0));

        insert_set(&conn, "sess_filter", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_filter", "ex_squat", 2, 5, 140.0);

        let stats = db_get_exercise_stats(&conn, Some("ex_squat")).expect("query ok");

        assert_eq!(stats.len(), 1, "only the filtered exercise should be returned");
        assert_eq!(stats[0].exercise_id, "ex_squat");
        assert_eq!(stats[0].exercise_name, "Squat");
        assert_eq!(stats[0].max_weight_kg, 140.0);
    }

    // -----------------------------------------------------------------------
    // GREEN: 30-day volume window
    // -----------------------------------------------------------------------

    /// Sets from a session older than 30 days must NOT be included in
    /// total_volume_30d, but the session must still be counted in session_count
    /// (which is all-time) and max_weight_kg must still reflect the old lift.
    #[test]
    fn test_volume_30d_excludes_old_sessions() {
        let conn = open_in_memory().expect("in-memory db");

        // Session exactly 31 days ago (outside window).
        insert_session(&conn, "sess_old", &today_offset(-31));
        // Session today (inside window).
        insert_session(&conn, "sess_new", &today_offset(0));

        // Old session: 5 × 200 kg = 1000 kg (outside 30d window)
        insert_set(&conn, "sess_old", "ex_deadlift", 1, 5, 200.0);
        // New session: 3 × 150 kg = 450 kg (inside 30d window)
        insert_set(&conn, "sess_new", "ex_deadlift", 1, 3, 150.0);

        let stats = db_get_exercise_stats(&conn, Some("ex_deadlift")).expect("query ok");

        assert_eq!(stats.len(), 1);
        let row = &stats[0];

        // max_weight_kg is all-time: 200 kg
        assert_eq!(
            row.max_weight_kg, 200.0,
            "max_weight_kg should reflect the old (heavier) lift"
        );
        // total_volume_30d only includes the new session: 450 kg
        assert_eq!(
            row.total_volume_30d, 450.0,
            "total_volume_30d must exclude sets older than 30 days"
        );
        // session_count is all-time: 2 sessions
        assert_eq!(row.session_count, 2, "session_count is all-time");
    }

    /// A session at exactly the 30-day boundary (29 days ago) is included.
    #[test]
    fn test_volume_30d_includes_boundary_session() {
        let conn = open_in_memory().expect("in-memory db");

        // date('now', '-29 days') is the oldest date in the 30-day window.
        insert_session(&conn, "sess_boundary", &today_offset(-29));

        insert_set(&conn, "sess_boundary", "ex_squat", 1, 5, 100.0);

        let stats = db_get_exercise_stats(&conn, Some("ex_squat")).expect("query ok");

        assert_eq!(stats.len(), 1);
        // 5 × 100 = 500 kg within the window
        assert_eq!(
            stats[0].total_volume_30d, 500.0,
            "session at -29 days is inside the 30-day window"
        );
    }

    // -----------------------------------------------------------------------
    // GREEN: session_count across multiple sessions
    // -----------------------------------------------------------------------

    /// session_count counts distinct sessions, not sets.
    #[test]
    fn test_session_count_is_distinct_session_count() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_1", &today_offset(0));
        insert_session(&conn, "sess_2", &today_offset(-5));
        insert_session(&conn, "sess_3", &today_offset(-35)); // outside 30d window

        // 2 sets in sess_1, 1 set in sess_2, 1 set in sess_3
        insert_set(&conn, "sess_1", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_1", "ex_bench_press", 2, 5, 90.0);
        insert_set(&conn, "sess_2", "ex_bench_press", 1, 5, 85.0);
        insert_set(&conn, "sess_3", "ex_bench_press", 1, 5, 70.0);

        let stats = db_get_exercise_stats(&conn, Some("ex_bench_press")).expect("query ok");

        assert_eq!(stats.len(), 1);
        assert_eq!(
            stats[0].session_count, 3,
            "session_count is all-time: 3 distinct sessions"
        );
        // Only sess_1 and sess_2 are in the 30-day window:
        // sess_1: 400 + 450 = 850 kg; sess_2: 425 kg; total = 1275 kg
        assert_eq!(
            stats[0].total_volume_30d, 1275.0,
            "only sets from within-window sessions count toward volume"
        );
    }

    // -----------------------------------------------------------------------
    // REFACTOR: result ordering and edge cases
    // -----------------------------------------------------------------------

    /// When no exercise_id filter is supplied the results are sorted by
    /// exercise_name ascending.
    #[test]
    fn test_exercise_stats_sorted_by_name_ascending() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_sort", &today_offset(0));

        insert_set(&conn, "sess_sort", "ex_squat", 1, 5, 130.0);
        insert_set(&conn, "sess_sort", "ex_bench_press", 2, 5, 90.0);
        insert_set(&conn, "sess_sort", "ex_overhead_press", 3, 5, 55.0);
        insert_set(&conn, "sess_sort", "ex_deadlift", 4, 3, 160.0);

        let stats = db_get_exercise_stats(&conn, None).expect("query ok");

        assert_eq!(stats.len(), 4);
        // Alphabetical: Bench Press, Deadlift, Overhead Press, Squat
        assert_eq!(stats[0].exercise_name, "Bench Press");
        assert_eq!(stats[1].exercise_name, "Deadlift");
        assert_eq!(stats[2].exercise_name, "Overhead Press");
        assert_eq!(stats[3].exercise_name, "Squat");
    }

    /// An exercise with sets only outside the 30-day window should still
    /// appear with total_volume_30d = 0.
    #[test]
    fn test_exercise_stats_zero_volume_when_all_sets_are_old() {
        let conn = open_in_memory().expect("in-memory db");

        insert_session(&conn, "sess_ancient", &today_offset(-60));
        insert_set(&conn, "sess_ancient", "ex_deadlift", 1, 5, 180.0);

        let stats = db_get_exercise_stats(&conn, Some("ex_deadlift")).expect("query ok");

        assert_eq!(stats.len(), 1);
        assert_eq!(
            stats[0].total_volume_30d, 0.0,
            "no sets in window => total_volume_30d must be 0.0"
        );
        assert_eq!(stats[0].max_weight_kg, 180.0, "max_weight_kg is all-time");
        assert_eq!(stats[0].session_count, 1, "session is still counted all-time");
    }

    // -----------------------------------------------------------------------
    // RED: growth trend – empty database
    // -----------------------------------------------------------------------

    /// When no sets exist the result must be an empty vector.
    #[test]
    fn test_growth_trend_empty_when_no_data() {
        let conn = open_in_memory().expect("in-memory db");

        let trend = db_get_growth_trend(&conn, None, None, None)
            .expect("query should not error on empty db");

        assert!(
            trend.is_empty(),
            "expected empty vec when no sets have been recorded"
        );
    }

    /// Filtering by a specific exercise that has no data returns empty.
    #[test]
    fn test_growth_trend_empty_for_unknown_exercise() {
        let conn = open_in_memory().expect("in-memory db");

        let trend = db_get_growth_trend(&conn, Some("ex_nonexistent"), None, None)
            .expect("query should not error");

        assert!(
            trend.is_empty(),
            "unknown exercise_id should yield empty result"
        );
    }

    // -----------------------------------------------------------------------
    // GREEN: basic time-series data and exercise_id filter
    // -----------------------------------------------------------------------

    /// Single exercise, two sessions on different dates – should return one row
    /// per date with the MAX weight on each date.
    #[test]
    fn test_growth_trend_single_exercise_two_dates() {
        let conn = open_in_memory().expect("in-memory db");

        let date_a = today_offset(-7);
        let date_b = today_offset(0);

        insert_session(&conn, "sess_gt_a", &date_a);
        insert_session(&conn, "sess_gt_b", &date_b);

        // Date A: two sets – 80 kg and 90 kg; max = 90
        insert_set(&conn, "sess_gt_a", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_gt_a", "ex_bench_press", 2, 5, 90.0);

        // Date B: one set – 100 kg; max = 100
        insert_set(&conn, "sess_gt_b", "ex_bench_press", 1, 5, 100.0);

        let trend =
            db_get_growth_trend(&conn, Some("ex_bench_press"), None, None).expect("query ok");

        assert_eq!(trend.len(), 2, "two distinct dates -> two rows");

        assert_eq!(trend[0].date, date_a);
        assert_eq!(trend[0].exercise_id, "ex_bench_press");
        assert_eq!(trend[0].weight_kg, 90.0, "max on date_a should be 90");

        assert_eq!(trend[1].date, date_b);
        assert_eq!(trend[1].exercise_id, "ex_bench_press");
        assert_eq!(trend[1].weight_kg, 100.0, "max on date_b should be 100");
    }

    /// Multiple exercises on the same day – rows are grouped by
    /// `(date, exercise_id)` and sorted by `date ASC, exercise_id ASC`.
    #[test]
    fn test_growth_trend_multiple_exercises_same_date() {
        let conn = open_in_memory().expect("in-memory db");

        let today = today_offset(0);
        insert_session(&conn, "sess_multi_gt", &today);

        insert_set(&conn, "sess_multi_gt", "ex_bench_press", 1, 5, 100.0);
        insert_set(&conn, "sess_multi_gt", "ex_deadlift", 2, 3, 180.0);
        insert_set(&conn, "sess_multi_gt", "ex_squat", 3, 5, 140.0);

        let trend = db_get_growth_trend(&conn, None, None, None).expect("query ok");

        // Three exercises x one date = three rows
        assert_eq!(trend.len(), 3);

        // Ordered by exercise_id ASC on the same date
        assert_eq!(trend[0].exercise_id, "ex_bench_press");
        assert_eq!(trend[0].weight_kg, 100.0);

        assert_eq!(trend[1].exercise_id, "ex_deadlift");
        assert_eq!(trend[1].weight_kg, 180.0);

        assert_eq!(trend[2].exercise_id, "ex_squat");
        assert_eq!(trend[2].weight_kg, 140.0);
    }

    /// exercise_id filter returns only the requested exercise across all dates.
    #[test]
    fn test_growth_trend_exercise_id_filter() {
        let conn = open_in_memory().expect("in-memory db");

        let date_a = today_offset(-14);
        let date_b = today_offset(0);

        insert_session(&conn, "sess_flt_a", &date_a);
        insert_session(&conn, "sess_flt_b", &date_b);

        insert_set(&conn, "sess_flt_a", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_flt_a", "ex_squat", 2, 5, 120.0);
        insert_set(&conn, "sess_flt_b", "ex_bench_press", 1, 5, 90.0);
        insert_set(&conn, "sess_flt_b", "ex_squat", 2, 5, 130.0);

        let trend = db_get_growth_trend(&conn, Some("ex_squat"), None, None).expect("query ok");

        assert_eq!(trend.len(), 2, "two dates for ex_squat -> two rows");
        for row in &trend {
            assert_eq!(row.exercise_id, "ex_squat", "filter should exclude other exercises");
        }
        assert_eq!(trend[0].weight_kg, 120.0);
        assert_eq!(trend[1].weight_kg, 130.0);
    }

    // -----------------------------------------------------------------------
    // REFACTOR: date range filter
    // -----------------------------------------------------------------------

    /// `start_date` excludes rows before it (inclusive lower bound).
    #[test]
    fn test_growth_trend_start_date_filter() {
        let conn = open_in_memory().expect("in-memory db");

        let date_old = today_offset(-30);
        let date_new = today_offset(-10);
        let cutoff = today_offset(-15); // start_date: exclude date_old

        insert_session(&conn, "sess_sd_old", &date_old);
        insert_session(&conn, "sess_sd_new", &date_new);

        insert_set(&conn, "sess_sd_old", "ex_bench_press", 1, 5, 70.0);
        insert_set(&conn, "sess_sd_new", "ex_bench_press", 1, 5, 90.0);

        let trend =
            db_get_growth_trend(&conn, Some("ex_bench_press"), Some(&cutoff), None)
                .expect("query ok");

        assert_eq!(
            trend.len(),
            1,
            "start_date filter should exclude the older session"
        );
        assert_eq!(trend[0].date, date_new);
        assert_eq!(trend[0].weight_kg, 90.0);
    }

    /// `end_date` excludes rows after it (inclusive upper bound).
    #[test]
    fn test_growth_trend_end_date_filter() {
        let conn = open_in_memory().expect("in-memory db");

        let date_old = today_offset(-20);
        let date_new = today_offset(-5);
        let cutoff = today_offset(-10); // end_date: exclude date_new

        insert_session(&conn, "sess_ed_old", &date_old);
        insert_session(&conn, "sess_ed_new", &date_new);

        insert_set(&conn, "sess_ed_old", "ex_deadlift", 1, 3, 160.0);
        insert_set(&conn, "sess_ed_new", "ex_deadlift", 1, 3, 170.0);

        let trend =
            db_get_growth_trend(&conn, Some("ex_deadlift"), None, Some(&cutoff))
                .expect("query ok");

        assert_eq!(
            trend.len(),
            1,
            "end_date filter should exclude the newer session"
        );
        assert_eq!(trend[0].date, date_old);
        assert_eq!(trend[0].weight_kg, 160.0);
    }

    /// Both `start_date` and `end_date` applied together form a closed window.
    #[test]
    fn test_growth_trend_date_range_window() {
        let conn = open_in_memory().expect("in-memory db");

        let date_before = today_offset(-40);
        let date_in = today_offset(-20);
        let date_after = today_offset(-5);

        let start = today_offset(-30);
        let end = today_offset(-10);

        insert_session(&conn, "sess_rng_before", &date_before);
        insert_session(&conn, "sess_rng_in", &date_in);
        insert_session(&conn, "sess_rng_after", &date_after);

        insert_set(&conn, "sess_rng_before", "ex_squat", 1, 5, 100.0);
        insert_set(&conn, "sess_rng_in", "ex_squat", 1, 5, 120.0);
        insert_set(&conn, "sess_rng_after", "ex_squat", 1, 5, 130.0);

        let trend =
            db_get_growth_trend(&conn, Some("ex_squat"), Some(&start), Some(&end))
                .expect("query ok");

        assert_eq!(
            trend.len(),
            1,
            "only the in-range session should be returned"
        );
        assert_eq!(trend[0].date, date_in);
        assert_eq!(trend[0].weight_kg, 120.0);
    }

    /// `start_date` == `end_date` returns only the row for that exact date.
    #[test]
    fn test_growth_trend_single_day_range() {
        let conn = open_in_memory().expect("in-memory db");

        let target = today_offset(-10);
        let before = today_offset(-15);
        let after = today_offset(-5);

        insert_session(&conn, "sess_sd_before", &before);
        insert_session(&conn, "sess_sd_target", &target);
        insert_session(&conn, "sess_sd_after", &after);

        insert_set(&conn, "sess_sd_before", "ex_bench_press", 1, 5, 80.0);
        insert_set(&conn, "sess_sd_target", "ex_bench_press", 1, 5, 85.0);
        insert_set(&conn, "sess_sd_after", "ex_bench_press", 1, 5, 90.0);

        let trend =
            db_get_growth_trend(&conn, Some("ex_bench_press"), Some(&target), Some(&target))
                .expect("query ok");

        assert_eq!(trend.len(), 1, "single-day range should return exactly one row");
        assert_eq!(trend[0].date, target);
        assert_eq!(trend[0].weight_kg, 85.0);
    }

    // -----------------------------------------------------------------------
    // Helper: produce a date string offset from today
    // -----------------------------------------------------------------------

    /// Returns an ISO-8601 date string `YYYY-MM-DD` for `today + offset_days`.
    fn today_offset(offset_days: i64) -> String {
        // Use SQLite itself to compute the date so the test is timezone-agnostic.
        // We open a throwaway connection just for the date calculation.
        let tmp = Connection::open_in_memory().unwrap();
        tmp.query_row(
            &format!("SELECT date('now', '{offset_days} days')"),
            [],
            |row| row.get::<_, String>(0),
        )
        .unwrap()
    }
}
