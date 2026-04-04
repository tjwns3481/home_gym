use crate::db;
use crate::models::{CreateSession, PaginatedResult, PaginationParams, Session, UpdateSession};
use rusqlite::{params, Connection};
use tauri::Manager;

// ---------------------------------------------------------------------------
// Internal helpers (used by both commands and unit tests)
// ---------------------------------------------------------------------------

/// Row → Session mapping (reused across all queries).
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

/// Resolve effective limit/offset from optional pagination params.
fn resolve_pagination(pagination: Option<&PaginationParams>) -> (i64, i64) {
    match pagination {
        Some(p) => (p.limit.unwrap_or(50), p.offset.unwrap_or(0)),
        None => (50, 0),
    }
}

// ---------------------------------------------------------------------------
// Core DB operations — accept a plain &Connection so tests can use in-memory DB
// ---------------------------------------------------------------------------

pub fn db_get_sessions(
    conn: &Connection,
    pagination: Option<&PaginationParams>,
) -> Result<PaginatedResult<Session>, String> {
    let (limit, offset) = resolve_pagination(pagination);

    let total: i64 = conn
        .query_row("SELECT COUNT(*) FROM sessions", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, date, total_volume_kg, duration_minutes, memo, created_at, updated_at
             FROM sessions
             ORDER BY date DESC, created_at DESC
             LIMIT ?1 OFFSET ?2",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![limit, offset], row_to_session)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(PaginatedResult {
        data: rows,
        total,
        limit,
        offset,
    })
}

pub fn db_get_session_by_id(conn: &Connection, id: &str) -> Result<Session, String> {
    conn.query_row(
        "SELECT id, date, total_volume_kg, duration_minutes, memo, created_at, updated_at
         FROM sessions WHERE id = ?1",
        params![id],
        row_to_session,
    )
    .map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => format!("session not found: {id}"),
        other => other.to_string(),
    })
}

pub fn db_get_sessions_by_date(
    conn: &Connection,
    date_from: &str,
    date_to: &str,
    pagination: Option<&PaginationParams>,
) -> Result<PaginatedResult<Session>, String> {
    let (limit, offset) = resolve_pagination(pagination);

    let total: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sessions WHERE date >= ?1 AND date <= ?2",
            params![date_from, date_to],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, date, total_volume_kg, duration_minutes, memo, created_at, updated_at
             FROM sessions
             WHERE date >= ?1 AND date <= ?2
             ORDER BY date DESC, created_at DESC
             LIMIT ?3 OFFSET ?4",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![date_from, date_to, limit, offset], row_to_session)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(PaginatedResult {
        data: rows,
        total,
        limit,
        offset,
    })
}

pub fn db_create_session(conn: &Connection, payload: &CreateSession) -> Result<Session, String> {
    let id = uuid::Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO sessions (id, date, total_volume_kg, duration_minutes, memo)
         VALUES (?1, ?2, 0, 0, ?3)",
        params![id, payload.date, payload.memo],
    )
    .map_err(|e| e.to_string())?;

    db_get_session_by_id(conn, &id)
}

pub fn db_update_session(
    conn: &Connection,
    id: &str,
    payload: &UpdateSession,
) -> Result<Session, String> {
    // Verify exists first
    db_get_session_by_id(conn, id)?;

    // Accumulate SET fragments and values dynamically.
    // ?1 is always reserved for the WHERE id clause; SET params start at ?2.
    let mut parts: Vec<String> = Vec::new();
    let mut param_idx: usize = 2;

    // We collect boxed rusqlite ToSql values for the dynamic params.
    // id goes last (it's ?1 in WHERE) but rusqlite params! macro requires static types,
    // so we build the SQL with sequential placeholders and execute with raw params slice.
    //
    // Strategy: accumulate (col = ?N) fragments + a Vec of owned values,
    // then append `id` as the final positional param for WHERE.

    let mut values: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();

    if let Some(ref date) = payload.date {
        parts.push(format!("date = ?{param_idx}"));
        values.push(Box::new(date.clone()));
        param_idx += 1;
    }
    if let Some(vol) = payload.total_volume_kg {
        parts.push(format!("total_volume_kg = ?{param_idx}"));
        values.push(Box::new(vol));
        param_idx += 1;
    }
    if let Some(dur) = payload.duration_minutes {
        parts.push(format!("duration_minutes = ?{param_idx}"));
        values.push(Box::new(dur));
        param_idx += 1;
    }
    if let Some(ref memo) = payload.memo {
        parts.push(format!("memo = ?{param_idx}"));
        values.push(Box::new(memo.clone()));
        let _ = param_idx; // final increment not needed
    }

    if parts.is_empty() {
        // Nothing to update — return the existing row unchanged
        return db_get_session_by_id(conn, id);
    }

    let set_clause = parts.join(", ");
    // id is bound at position ?1 — append it last so the slice matches ordering
    let sql = format!(
        "UPDATE sessions SET {set_clause}, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?1"
    );

    // Build the final params slice: id first (position 1), then dynamic values (positions 2+)
    let id_val: Box<dyn rusqlite::types::ToSql> = Box::new(id.to_string());
    let mut all_params: Vec<&dyn rusqlite::types::ToSql> = vec![&*id_val];
    // We need a stable reference — keep the id_val alive and borrow the rest
    let value_refs: Vec<&dyn rusqlite::types::ToSql> =
        values.iter().map(|v| v.as_ref()).collect();
    all_params.extend(value_refs);

    conn.execute(&sql, rusqlite::params_from_iter(all_params.into_iter()))
        .map_err(|e| e.to_string())?;

    db_get_session_by_id(conn, id)
}

pub fn db_delete_session(conn: &Connection, id: &str) -> Result<(), String> {
    let affected = conn
        .execute("DELETE FROM sessions WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;

    if affected == 0 {
        return Err(format!("session not found: {id}"));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Tauri commands — open DB via AppHandle, delegate to db_* helpers
// ---------------------------------------------------------------------------

fn open_db(app: &tauri::AppHandle) -> Result<Connection, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    std::fs::create_dir_all(&app_data_dir)
        .map_err(|e| format!("failed to create app data dir: {e}"))?;
    let db_path = app_data_dir.join("sessions.db");
    db::open(&db_path).map_err(|e| format!("failed to open database: {e}"))
}

/// Get all sessions with optional pagination.
#[tauri::command]
pub async fn get_sessions(
    app: tauri::AppHandle,
    pagination: Option<PaginationParams>,
) -> Result<PaginatedResult<Session>, String> {
    let conn = open_db(&app)?;
    db_get_sessions(&conn, pagination.as_ref())
}

/// Get a single session by id.
#[tauri::command]
pub async fn get_session_by_id(
    app: tauri::AppHandle,
    id: String,
) -> Result<Session, String> {
    let conn = open_db(&app)?;
    db_get_session_by_id(&conn, &id)
}

/// Get sessions filtered by date range.
#[tauri::command]
pub async fn get_sessions_by_date(
    app: tauri::AppHandle,
    date_from: String,
    date_to: String,
    pagination: Option<PaginationParams>,
) -> Result<PaginatedResult<Session>, String> {
    let conn = open_db(&app)?;
    db_get_sessions_by_date(&conn, &date_from, &date_to, pagination.as_ref())
}

/// Create a new session.
#[tauri::command]
pub async fn create_session(
    app: tauri::AppHandle,
    payload: CreateSession,
) -> Result<Session, String> {
    let conn = open_db(&app)?;
    db_create_session(&conn, &payload)
}

/// Update an existing session.
#[tauri::command]
pub async fn update_session(
    app: tauri::AppHandle,
    id: String,
    payload: UpdateSession,
) -> Result<Session, String> {
    let conn = open_db(&app)?;
    db_update_session(&conn, &id, &payload)
}

/// Delete a session by id.
#[tauri::command]
pub async fn delete_session(
    app: tauri::AppHandle,
    id: String,
) -> Result<(), String> {
    let conn = open_db(&app)?;
    db_delete_session(&conn, &id)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;

    fn make_conn() -> Connection {
        open_in_memory().expect("in-memory DB failed")
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: get_sessions — empty database
    // -----------------------------------------------------------------------

    #[test]
    fn test_get_sessions_empty() {
        let conn = make_conn();
        let result = db_get_sessions(&conn, None).expect("get_sessions failed");
        assert_eq!(result.total, 0);
        assert!(result.data.is_empty());
        assert_eq!(result.limit, 50);
        assert_eq!(result.offset, 0);
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: create_session
    // -----------------------------------------------------------------------

    #[test]
    fn test_create_session_basic() {
        let conn = make_conn();
        let payload = CreateSession {
            date: "2026-04-04".to_string(),
            memo: None,
        };
        let session = db_create_session(&conn, &payload).expect("create_session failed");
        assert!(!session.id.is_empty());
        assert_eq!(session.date, "2026-04-04");
        assert_eq!(session.total_volume_kg, 0.0);
        assert_eq!(session.duration_minutes, 0.0);
        assert!(session.memo.is_none());
    }

    #[test]
    fn test_create_session_with_memo() {
        let conn = make_conn();
        let payload = CreateSession {
            date: "2026-04-04".to_string(),
            memo: Some("Felt strong today".to_string()),
        };
        let session = db_create_session(&conn, &payload).expect("create_session failed");
        assert_eq!(session.memo.as_deref(), Some("Felt strong today"));
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: get_sessions — after insert
    // -----------------------------------------------------------------------

    #[test]
    fn test_get_sessions_after_insert() {
        let conn = make_conn();
        db_create_session(&conn, &CreateSession { date: "2026-04-01".to_string(), memo: None })
            .unwrap();
        db_create_session(&conn, &CreateSession { date: "2026-04-02".to_string(), memo: None })
            .unwrap();

        let result = db_get_sessions(&conn, None).unwrap();
        assert_eq!(result.total, 2);
        assert_eq!(result.data.len(), 2);
        // ORDER BY date DESC — newest first
        assert_eq!(result.data[0].date, "2026-04-02");
        assert_eq!(result.data[1].date, "2026-04-01");
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: get_session_by_id
    // -----------------------------------------------------------------------

    #[test]
    fn test_get_session_by_id_found() {
        let conn = make_conn();
        let created = db_create_session(
            &conn,
            &CreateSession { date: "2026-04-04".to_string(), memo: None },
        )
        .unwrap();

        let fetched = db_get_session_by_id(&conn, &created.id).unwrap();
        assert_eq!(fetched.id, created.id);
        assert_eq!(fetched.date, "2026-04-04");
    }

    #[test]
    fn test_get_session_by_id_not_found() {
        let conn = make_conn();
        let err = db_get_session_by_id(&conn, "nonexistent").unwrap_err();
        assert!(err.contains("session not found"), "unexpected err: {err}");
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: update_session
    // -----------------------------------------------------------------------

    #[test]
    fn test_update_session_date() {
        let conn = make_conn();
        let session = db_create_session(
            &conn,
            &CreateSession { date: "2026-04-01".to_string(), memo: None },
        )
        .unwrap();

        let updated = db_update_session(
            &conn,
            &session.id,
            &UpdateSession {
                date: Some("2026-04-05".to_string()),
                total_volume_kg: None,
                duration_minutes: None,
                memo: None,
            },
        )
        .unwrap();

        assert_eq!(updated.date, "2026-04-05");
    }

    #[test]
    fn test_update_session_volume_and_duration() {
        let conn = make_conn();
        let session = db_create_session(
            &conn,
            &CreateSession { date: "2026-04-01".to_string(), memo: None },
        )
        .unwrap();

        let updated = db_update_session(
            &conn,
            &session.id,
            &UpdateSession {
                date: None,
                total_volume_kg: Some(1500.0),
                duration_minutes: Some(60.0),
                memo: None,
            },
        )
        .unwrap();

        assert_eq!(updated.total_volume_kg, 1500.0);
        assert_eq!(updated.duration_minutes, 60.0);
    }

    #[test]
    fn test_update_session_not_found() {
        let conn = make_conn();
        let err = db_update_session(
            &conn,
            "nonexistent",
            &UpdateSession {
                date: Some("2026-04-05".to_string()),
                total_volume_kg: None,
                duration_minutes: None,
                memo: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("session not found"), "unexpected err: {err}");
    }

    #[test]
    fn test_update_session_no_fields_is_noop() {
        let conn = make_conn();
        let session = db_create_session(
            &conn,
            &CreateSession { date: "2026-04-01".to_string(), memo: None },
        )
        .unwrap();

        let updated = db_update_session(
            &conn,
            &session.id,
            &UpdateSession {
                date: None,
                total_volume_kg: None,
                duration_minutes: None,
                memo: None,
            },
        )
        .unwrap();

        assert_eq!(updated.date, session.date);
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: delete_session
    // -----------------------------------------------------------------------

    #[test]
    fn test_delete_session_success() {
        let conn = make_conn();
        let session = db_create_session(
            &conn,
            &CreateSession { date: "2026-04-04".to_string(), memo: None },
        )
        .unwrap();

        db_delete_session(&conn, &session.id).unwrap();

        let err = db_get_session_by_id(&conn, &session.id).unwrap_err();
        assert!(err.contains("session not found"), "unexpected err: {err}");
    }

    #[test]
    fn test_delete_session_not_found() {
        let conn = make_conn();
        let err = db_delete_session(&conn, "nonexistent").unwrap_err();
        assert!(err.contains("session not found"), "unexpected err: {err}");
    }

    // -----------------------------------------------------------------------
    // RED → GREEN: get_sessions_by_date — date filtering
    // -----------------------------------------------------------------------

    #[test]
    fn test_get_sessions_by_date_filters_correctly() {
        let conn = make_conn();
        db_create_session(&conn, &CreateSession { date: "2026-03-01".to_string(), memo: None })
            .unwrap();
        db_create_session(&conn, &CreateSession { date: "2026-04-01".to_string(), memo: None })
            .unwrap();
        db_create_session(&conn, &CreateSession { date: "2026-04-15".to_string(), memo: None })
            .unwrap();
        db_create_session(&conn, &CreateSession { date: "2026-05-01".to_string(), memo: None })
            .unwrap();

        let result = db_get_sessions_by_date(&conn, "2026-04-01", "2026-04-30", None).unwrap();
        assert_eq!(result.total, 2);
        assert_eq!(result.data.len(), 2);
        for s in &result.data {
            assert!(
                s.date.as_str() >= "2026-04-01" && s.date.as_str() <= "2026-04-30",
                "unexpected date: {}",
                s.date
            );
        }
    }

    #[test]
    fn test_get_sessions_by_date_empty_range() {
        let conn = make_conn();
        db_create_session(&conn, &CreateSession { date: "2026-04-01".to_string(), memo: None })
            .unwrap();

        let result =
            db_get_sessions_by_date(&conn, "2026-01-01", "2026-01-31", None).unwrap();
        assert_eq!(result.total, 0);
        assert!(result.data.is_empty());
    }

    // -----------------------------------------------------------------------
    // REFACTOR: pagination support
    // -----------------------------------------------------------------------

    #[test]
    fn test_pagination_limit() {
        let conn = make_conn();
        for i in 1..=5 {
            db_create_session(
                &conn,
                &CreateSession {
                    date: format!("2026-04-{i:02}"),
                    memo: None,
                },
            )
            .unwrap();
        }

        let result = db_get_sessions(
            &conn,
            Some(&PaginationParams {
                limit: Some(2),
                offset: Some(0),
            }),
        )
        .unwrap();
        assert_eq!(result.total, 5);
        assert_eq!(result.data.len(), 2);
        assert_eq!(result.limit, 2);
        assert_eq!(result.offset, 0);
    }

    #[test]
    fn test_pagination_offset() {
        let conn = make_conn();
        for i in 1..=5 {
            db_create_session(
                &conn,
                &CreateSession {
                    date: format!("2026-04-{i:02}"),
                    memo: None,
                },
            )
            .unwrap();
        }

        // First page: 3 items
        let page1 = db_get_sessions(
            &conn,
            Some(&PaginationParams {
                limit: Some(3),
                offset: Some(0),
            }),
        )
        .unwrap();
        // Second page: remaining 2 items
        let page2 = db_get_sessions(
            &conn,
            Some(&PaginationParams {
                limit: Some(3),
                offset: Some(3),
            }),
        )
        .unwrap();

        assert_eq!(page1.data.len(), 3);
        assert_eq!(page2.data.len(), 2);
        // Confirm no overlap
        let ids1: std::collections::HashSet<_> = page1.data.iter().map(|s| &s.id).collect();
        let ids2: std::collections::HashSet<_> = page2.data.iter().map(|s| &s.id).collect();
        assert!(ids1.is_disjoint(&ids2), "pages must not overlap");
    }

    #[test]
    fn test_pagination_date_filter_with_offset() {
        let conn = make_conn();
        for i in 1..=6 {
            db_create_session(
                &conn,
                &CreateSession {
                    date: format!("2026-04-{i:02}"),
                    memo: None,
                },
            )
            .unwrap();
        }

        let result = db_get_sessions_by_date(
            &conn,
            "2026-04-01",
            "2026-04-06",
            Some(&PaginationParams {
                limit: Some(2),
                offset: Some(2),
            }),
        )
        .unwrap();

        assert_eq!(result.total, 6);
        assert_eq!(result.data.len(), 2);
        assert_eq!(result.limit, 2);
        assert_eq!(result.offset, 2);
    }

    // -----------------------------------------------------------------------
    // Prepared statements — verify no SQL injection via id parameter
    // -----------------------------------------------------------------------

    #[test]
    fn test_get_session_by_id_sql_injection_safe() {
        let conn = make_conn();
        // A classic SQL injection attempt — must return "not found", not panic or return rows
        let err = db_get_session_by_id(&conn, "' OR '1'='1").unwrap_err();
        assert!(err.contains("session not found"), "unexpected err: {err}");
    }
}
