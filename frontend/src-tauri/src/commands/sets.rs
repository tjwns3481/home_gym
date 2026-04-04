use rusqlite::{Connection, params};
use uuid::Uuid;

use crate::db;
use crate::models::{CreateSet, Set, UpdateSet};

// ---------------------------------------------------------------------------
// Internal helpers (take a &Connection – used by tests and command wrappers)
// ---------------------------------------------------------------------------

/// Row-to-Set mapping helper.
fn row_to_set(row: &rusqlite::Row) -> rusqlite::Result<Set> {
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

/// Return all sets for the given session, ordered by set_number.
pub fn get_sets_by_session_conn(
    conn: &Connection,
    session_id: &str,
) -> Result<Vec<Set>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg,
                    estimated_at, notes, created_at
             FROM sets
             WHERE session_id = ?1
             ORDER BY set_number ASC",
        )
        .map_err(|e| e.to_string())?;

    let sets = stmt
        .query_map(params![session_id], |row| row_to_set(row))
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    Ok(sets)
}

/// Insert a new set. `volume_kg` is auto-calculated as `reps * weight_kg`.
pub fn create_set_conn(conn: &Connection, payload: CreateSet) -> Result<Set, String> {
    let id = Uuid::new_v4().to_string();
    let volume_kg = payload.reps as f64 * payload.weight_kg;
    let estimated_at = payload
        .estimated_at
        .unwrap_or_else(|| chrono_now());

    conn.execute(
        "INSERT INTO sets (id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg, estimated_at, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id,
            payload.session_id,
            payload.exercise_id,
            payload.set_number,
            payload.reps,
            payload.weight_kg,
            volume_kg,
            estimated_at,
            payload.notes,
        ],
    )
    .map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg,
                estimated_at, notes, created_at
         FROM sets WHERE id = ?1",
        params![id],
        |row| row_to_set(row),
    )
    .map_err(|e| e.to_string())
}

/// Update reps, weight_kg, and/or notes on an existing set.
/// Recalculates `volume_kg` whenever reps or weight_kg change.
pub fn update_set_conn(
    conn: &Connection,
    id: &str,
    payload: UpdateSet,
) -> Result<Set, String> {
    // Fetch current values first so we can recalculate volume_kg correctly.
    let (current_reps, current_weight): (i64, f64) = conn
        .query_row(
            "SELECT reps, weight_kg FROM sets WHERE id = ?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(|e| format!("set not found: {}", e))?;

    let new_reps = payload.reps.unwrap_or(current_reps);
    let new_weight = payload.weight_kg.unwrap_or(current_weight);
    let new_volume = new_reps as f64 * new_weight;

    conn.execute(
        "UPDATE sets
         SET reps = ?1, weight_kg = ?2, volume_kg = ?3, notes = COALESCE(?4, notes)
         WHERE id = ?5",
        params![new_reps, new_weight, new_volume, payload.notes, id],
    )
    .map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg,
                estimated_at, notes, created_at
         FROM sets WHERE id = ?1",
        params![id],
        |row| row_to_set(row),
    )
    .map_err(|e| e.to_string())
}

/// Delete a set by id.
pub fn delete_set_conn(conn: &Connection, id: &str) -> Result<(), String> {
    let rows = conn
        .execute("DELETE FROM sets WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if rows == 0 {
        return Err(format!("set '{}' not found", id));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// ISO 8601 timestamp helper (no chrono dependency – use SQLite directly)
// ---------------------------------------------------------------------------

/// Returns the current UTC timestamp as an ISO 8601 string by reading SQLite.
/// Falls back to a hard-coded sentinel if something goes wrong.
fn chrono_now() -> String {
    // Use a tiny in-memory query rather than pulling in chrono.
    Connection::open_in_memory()
        .and_then(|c| {
            c.query_row(
                "SELECT strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
                [],
                |r| r.get::<_, String>(0),
            )
        })
        .unwrap_or_else(|_| "1970-01-01T00:00:00Z".to_string())
}

// ---------------------------------------------------------------------------
// Tauri commands  (wrappers – open a fresh in-memory DB per call for now;
//   production wiring to a managed connection pool is handled in lib.rs)
// ---------------------------------------------------------------------------

/// Get all sets belonging to a session.
#[tauri::command]
pub async fn get_sets_by_session(session_id: String) -> Result<Vec<Set>, String> {
    let conn = db::open_in_memory().map_err(|e| e.to_string())?;
    get_sets_by_session_conn(&conn, &session_id)
}

/// Create a new set. volume_kg is computed automatically as reps * weight_kg.
#[tauri::command]
pub async fn create_set(payload: CreateSet) -> Result<Set, String> {
    let conn = db::open_in_memory().map_err(|e| e.to_string())?;
    create_set_conn(&conn, payload)
}

/// Update an existing set.
#[tauri::command]
pub async fn update_set(id: String, payload: UpdateSet) -> Result<Set, String> {
    let conn = db::open_in_memory().map_err(|e| e.to_string())?;
    update_set_conn(&conn, &id, payload)
}

/// Delete a set by id.
#[tauri::command]
pub async fn delete_set(id: String) -> Result<(), String> {
    let conn = db::open_in_memory().map_err(|e| e.to_string())?;
    delete_set_conn(&conn, &id)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    /// Insert a minimal session row so FK constraints are satisfied.
    fn insert_test_session(conn: &Connection, session_id: &str) {
        conn.execute(
            "INSERT INTO sessions (id, date) VALUES (?1, '2026-04-04')",
            params![session_id],
        )
        .expect("failed to insert test session");
    }

    /// Build a CreateSet payload pointing at the seeded 'Bench Press' exercise.
    fn bench_payload(session_id: &str, set_number: i64, reps: i64, weight_kg: f64) -> CreateSet {
        CreateSet {
            session_id: session_id.to_string(),
            exercise_id: "ex_bench_press".to_string(),
            set_number,
            reps,
            weight_kg,
            estimated_at: None,
            notes: None,
        }
    }

    // ------------------------------------------------------------------
    // RED → GREEN: get_sets_by_session
    // ------------------------------------------------------------------

    #[test]
    fn test_get_sets_by_session_empty() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_a");

        let sets = get_sets_by_session_conn(&conn, "sess_a").expect("query ok");
        assert!(sets.is_empty(), "brand-new session should have no sets");
    }

    #[test]
    fn test_get_sets_by_session_filters_by_session_id() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_1");
        insert_test_session(&conn, "sess_2");

        create_set_conn(&conn, bench_payload("sess_1", 1, 5, 100.0)).expect("create set 1");
        create_set_conn(&conn, bench_payload("sess_2", 1, 3, 80.0)).expect("create set 2");

        let sets_1 = get_sets_by_session_conn(&conn, "sess_1").expect("query sess_1");
        assert_eq!(sets_1.len(), 1);
        assert_eq!(sets_1[0].session_id, "sess_1");

        let sets_2 = get_sets_by_session_conn(&conn, "sess_2").expect("query sess_2");
        assert_eq!(sets_2.len(), 1);
        assert_eq!(sets_2[0].session_id, "sess_2");
    }

    #[test]
    fn test_get_sets_by_session_ordered_by_set_number() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_ord");

        // Insert in reverse order to verify sorting
        create_set_conn(&conn, bench_payload("sess_ord", 3, 5, 100.0)).expect("set 3");
        create_set_conn(&conn, bench_payload("sess_ord", 1, 5, 100.0)).expect("set 1");
        create_set_conn(&conn, bench_payload("sess_ord", 2, 5, 100.0)).expect("set 2");

        let sets = get_sets_by_session_conn(&conn, "sess_ord").expect("query");
        assert_eq!(sets.len(), 3);
        assert_eq!(sets[0].set_number, 1);
        assert_eq!(sets[1].set_number, 2);
        assert_eq!(sets[2].set_number, 3);
    }

    // ------------------------------------------------------------------
    // RED → GREEN: create_set
    // ------------------------------------------------------------------

    #[test]
    fn test_create_set_returns_correct_fields() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_c");

        let set = create_set_conn(&conn, bench_payload("sess_c", 1, 8, 60.0)).expect("create");

        assert!(!set.id.is_empty());
        assert_eq!(set.session_id, "sess_c");
        assert_eq!(set.exercise_id, "ex_bench_press");
        assert_eq!(set.set_number, 1);
        assert_eq!(set.reps, 8);
        assert_eq!(set.weight_kg, 60.0);
    }

    #[test]
    fn test_create_set_volume_kg_auto_calculated() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_vol");

        let set = create_set_conn(&conn, bench_payload("sess_vol", 1, 5, 100.0)).expect("create");
        assert_eq!(set.volume_kg, 500.0, "volume_kg must equal reps * weight_kg");
    }

    #[test]
    fn test_create_set_fractional_weight() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_frac");

        let set = create_set_conn(&conn, bench_payload("sess_frac", 1, 10, 67.5)).expect("create");
        assert!((set.volume_kg - 675.0).abs() < f64::EPSILON, "volume_kg = 10 * 67.5 = 675.0");
    }

    #[test]
    fn test_create_set_with_notes() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_notes");

        let payload = CreateSet {
            session_id: "sess_notes".to_string(),
            exercise_id: "ex_bench_press".to_string(),
            set_number: 1,
            reps: 5,
            weight_kg: 100.0,
            estimated_at: None,
            notes: Some("felt strong".to_string()),
        };

        let set = create_set_conn(&conn, payload).expect("create");
        assert_eq!(set.notes, Some("felt strong".to_string()));
    }

    #[test]
    fn test_create_set_fk_violation_returns_error() {
        let conn = db::open_in_memory().expect("open db");

        // No session inserted – FK must reject this
        let result = create_set_conn(&conn, bench_payload("nonexistent_session", 1, 5, 100.0));
        assert!(result.is_err(), "FK violation should return Err");
    }

    // ------------------------------------------------------------------
    // RED → GREEN: update_set
    // ------------------------------------------------------------------

    #[test]
    fn test_update_set_reps_recalculates_volume() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_upd");

        let created = create_set_conn(&conn, bench_payload("sess_upd", 1, 5, 100.0)).expect("create");
        assert_eq!(created.volume_kg, 500.0);

        let updated = update_set_conn(
            &conn,
            &created.id,
            UpdateSet {
                reps: Some(10),
                weight_kg: None,
                notes: None,
            },
        )
        .expect("update");

        assert_eq!(updated.reps, 10);
        assert_eq!(updated.weight_kg, 100.0);
        assert_eq!(updated.volume_kg, 1000.0, "volume_kg = 10 * 100.0");
    }

    #[test]
    fn test_update_set_weight_recalculates_volume() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_upd_w");

        let created = create_set_conn(&conn, bench_payload("sess_upd_w", 1, 5, 100.0)).expect("create");

        let updated = update_set_conn(
            &conn,
            &created.id,
            UpdateSet {
                reps: None,
                weight_kg: Some(120.0),
                notes: None,
            },
        )
        .expect("update");

        assert_eq!(updated.reps, 5);
        assert_eq!(updated.weight_kg, 120.0);
        assert_eq!(updated.volume_kg, 600.0, "volume_kg = 5 * 120.0");
    }

    #[test]
    fn test_update_set_notes_only() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_upd_n");

        let created = create_set_conn(&conn, bench_payload("sess_upd_n", 1, 5, 100.0)).expect("create");

        let updated = update_set_conn(
            &conn,
            &created.id,
            UpdateSet {
                reps: None,
                weight_kg: None,
                notes: Some("good form".to_string()),
            },
        )
        .expect("update");

        assert_eq!(updated.notes, Some("good form".to_string()));
        assert_eq!(updated.volume_kg, 500.0, "volume_kg unchanged when only notes updated");
    }

    #[test]
    fn test_update_nonexistent_set_returns_error() {
        let conn = db::open_in_memory().expect("open db");

        let result = update_set_conn(
            &conn,
            "nonexistent_id",
            UpdateSet { reps: Some(5), weight_kg: None, notes: None },
        );
        assert!(result.is_err(), "updating a missing set should return Err");
    }

    // ------------------------------------------------------------------
    // RED → GREEN: delete_set
    // ------------------------------------------------------------------

    #[test]
    fn test_delete_set_removes_row() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_del");

        let created = create_set_conn(&conn, bench_payload("sess_del", 1, 5, 100.0)).expect("create");

        delete_set_conn(&conn, &created.id).expect("delete ok");

        let sets = get_sets_by_session_conn(&conn, "sess_del").expect("query");
        assert!(sets.is_empty(), "set should be gone after deletion");
    }

    #[test]
    fn test_delete_nonexistent_set_returns_error() {
        let conn = db::open_in_memory().expect("open db");

        let result = delete_set_conn(&conn, "ghost_id");
        assert!(result.is_err(), "deleting a missing set should return Err");
    }

    #[test]
    fn test_delete_only_target_set() {
        let conn = db::open_in_memory().expect("open db");
        insert_test_session(&conn, "sess_del2");

        let s1 = create_set_conn(&conn, bench_payload("sess_del2", 1, 5, 100.0)).expect("s1");
        let s2 = create_set_conn(&conn, bench_payload("sess_del2", 2, 5, 100.0)).expect("s2");

        delete_set_conn(&conn, &s1.id).expect("delete s1");

        let remaining = get_sets_by_session_conn(&conn, "sess_del2").expect("query");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, s2.id, "only s2 should remain");
    }
}
