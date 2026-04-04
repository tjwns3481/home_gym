use crate::db::DbState;
use crate::models::{CreateExercise, Exercise, UpdateExercise};
use tauri::State;
use uuid::Uuid;

/// Map a rusqlite row (id, name, category, created_at, updated_at) into an Exercise.
fn row_to_exercise(
    id: String,
    name: String,
    category: String,
    created_at: String,
    updated_at: String,
) -> Exercise {
    Exercise {
        id,
        name,
        category,
        created_at,
        updated_at,
    }
}

/// Get all exercises ordered by name.
#[tauri::command]
pub async fn get_exercises(state: State<'_, DbState>) -> Result<Vec<Exercise>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, category, created_at, updated_at
             FROM exercises
             ORDER BY name",
        )
        .map_err(|e| e.to_string())?;

    let exercises = stmt
        .query_map([], |row| {
            Ok(row_to_exercise(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<Exercise>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(exercises)
}

/// Get a single exercise by id.
#[tauri::command]
pub async fn get_exercise(id: String, state: State<'_, DbState>) -> Result<Exercise, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT id, name, category, created_at, updated_at
         FROM exercises
         WHERE id = ?1",
        rusqlite::params![id],
        |row| {
            Ok(row_to_exercise(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
    )
    .map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => format!("exercise not found: {}", id),
        other => other.to_string(),
    })
}

/// Create a new exercise, returning the persisted row.
/// Returns an error if the name is already in use (UNIQUE constraint).
#[tauri::command]
pub async fn create_exercise(
    payload: CreateExercise,
    state: State<'_, DbState>,
) -> Result<Exercise, String> {
    let id = Uuid::new_v4().to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
        rusqlite::params![id, payload.name, payload.category],
    )
    .map_err(|e| match e {
        rusqlite::Error::SqliteFailure(ref err, _)
            if err.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            format!("exercise name already exists: {}", payload.name)
        }
        other => other.to_string(),
    })?;

    conn.query_row(
        "SELECT id, name, category, created_at, updated_at
         FROM exercises
         WHERE id = ?1",
        rusqlite::params![id],
        |row| {
            Ok(row_to_exercise(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
    )
    .map_err(|e| e.to_string())
}

/// Update an existing exercise (patch semantics – only provided fields change).
/// Returns the updated row.
#[tauri::command]
pub async fn update_exercise(
    id: String,
    payload: UpdateExercise,
    state: State<'_, DbState>,
) -> Result<Exercise, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;

    // Build dynamic SET clause from provided fields only.
    let mut sets: Vec<String> = Vec::new();
    let mut idx: usize = 1;

    if payload.name.is_some() {
        sets.push(format!("name = ?{}", idx));
        idx += 1;
    }
    if payload.category.is_some() {
        sets.push(format!("category = ?{}", idx));
        idx += 1;
    }

    if sets.is_empty() {
        // Nothing to update – just return the current row.
        return conn
            .query_row(
                "SELECT id, name, category, created_at, updated_at
                 FROM exercises
                 WHERE id = ?1",
                rusqlite::params![id],
                |row| {
                    Ok(row_to_exercise(
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => format!("exercise not found: {}", id),
                other => other.to_string(),
            });
    }

    // Always update updated_at timestamp.
    sets.push(format!(
        "updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"
    ));

    let sql = format!(
        "UPDATE exercises SET {} WHERE id = ?{}",
        sets.join(", "),
        idx
    );

    // Build params dynamically using a raw connection execute call.
    // We collect values as Strings so we can build a params_from_iter slice.
    let mut param_values: Vec<String> = Vec::new();
    if let Some(name) = &payload.name {
        param_values.push(name.clone());
    }
    if let Some(category) = &payload.category {
        param_values.push(category.clone());
    }
    param_values.push(id.clone());

    let rows_changed = conn
        .execute(&sql, rusqlite::params_from_iter(param_values.iter()))
        .map_err(|e| match e {
            rusqlite::Error::SqliteFailure(ref err, _)
                if err.code == rusqlite::ErrorCode::ConstraintViolation =>
            {
                format!(
                    "exercise name already exists: {}",
                    payload.name.as_deref().unwrap_or("")
                )
            }
            other => other.to_string(),
        })?;

    if rows_changed == 0 {
        return Err(format!("exercise not found: {}", id));
    }

    conn.query_row(
        "SELECT id, name, category, created_at, updated_at
         FROM exercises
         WHERE id = ?1",
        rusqlite::params![id],
        |row| {
            Ok(row_to_exercise(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        },
    )
    .map_err(|e| e.to_string())
}

/// Delete an exercise by id.
/// Returns an error if the exercise does not exist.
#[tauri::command]
pub async fn delete_exercise(id: String, state: State<'_, DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;

    let rows_changed = conn
        .execute(
            "DELETE FROM exercises WHERE id = ?1",
            rusqlite::params![id],
        )
        .map_err(|e| e.to_string())?;

    if rows_changed == 0 {
        return Err(format!("exercise not found: {}", id));
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use crate::db::{open_in_memory, DbState};
    #[allow(unused_imports)]
    use crate::models::{CreateExercise, UpdateExercise};
    use rusqlite::params;

    // Helper: insert an exercise directly and return its id.
    fn insert_exercise(conn: &rusqlite::Connection, id: &str, name: &str, category: &str) {
        conn.execute(
            "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
            params![id, name, category],
        )
        .expect("failed to seed exercise");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: get_exercises
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_exercises_returns_all_seeded_rows() {
        let conn = open_in_memory().expect("in-memory db");
        // Seed migration inserts 4 exercises.
        let mut stmt = conn
            .prepare(
                "SELECT id, name, category, created_at, updated_at
                 FROM exercises
                 ORDER BY name",
            )
            .unwrap();
        let rows: Vec<(String, String, String)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();

        assert_eq!(rows.len(), 4, "seed should provide 4 exercises");
        assert_eq!(rows[0].1, "Bench Press");
    }

    #[test]
    fn test_get_exercises_returns_empty_when_no_exercises() {
        let conn = open_in_memory().expect("in-memory db");
        conn.execute_batch("DELETE FROM exercises").unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM exercises", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 0);
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: create_exercise
    // ---------------------------------------------------------------------------

    #[test]
    fn test_create_exercise_inserts_row() {
        let conn = open_in_memory().expect("in-memory db");
        let id = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
            params![id, "Romanian Deadlift", "back"],
        )
        .expect("insert should succeed");

        let name: String = conn
            .query_row(
                "SELECT name FROM exercises WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(name, "Romanian Deadlift");
    }

    #[test]
    fn test_create_exercise_enforces_unique_name() {
        let conn = open_in_memory().expect("in-memory db");
        // "Bench Press" already exists from seed data.
        let result = conn.execute(
            "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
            params![uuid::Uuid::new_v4().to_string(), "Bench Press", "chest"],
        );
        assert!(
            result.is_err(),
            "duplicate name should violate UNIQUE constraint"
        );
    }

    #[test]
    fn test_create_exercise_unique_constraint_different_names() {
        let conn = open_in_memory().expect("in-memory db");
        // Both inserts should succeed because names differ.
        let id1 = uuid::Uuid::new_v4().to_string();
        let id2 = uuid::Uuid::new_v4().to_string();

        conn.execute(
            "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
            params![id1, "Front Squat", "legs"],
        )
        .expect("first insert should succeed");

        conn.execute(
            "INSERT INTO exercises (id, name, category) VALUES (?1, ?2, ?3)",
            params![id2, "Hack Squat", "legs"],
        )
        .expect("second insert should succeed");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM exercises WHERE name IN ('Front Squat', 'Hack Squat')",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 2);
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: update_exercise
    // ---------------------------------------------------------------------------

    #[test]
    fn test_update_exercise_name() {
        let conn = open_in_memory().expect("in-memory db");
        insert_exercise(&conn, "ex_test", "Old Name", "chest");

        conn.execute(
            "UPDATE exercises SET name = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?2",
            params!["New Name", "ex_test"],
        )
        .unwrap();

        let name: String = conn
            .query_row(
                "SELECT name FROM exercises WHERE id = 'ex_test'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(name, "New Name");
    }

    #[test]
    fn test_update_exercise_category_only() {
        let conn = open_in_memory().expect("in-memory db");
        insert_exercise(&conn, "ex_cat", "Push Press", "shoulders");

        conn.execute(
            "UPDATE exercises SET category = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?2",
            params!["full_body", "ex_cat"],
        )
        .unwrap();

        let category: String = conn
            .query_row(
                "SELECT category FROM exercises WHERE id = 'ex_cat'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(category, "full_body");
    }

    #[test]
    fn test_update_exercise_name_unique_constraint() {
        let conn = open_in_memory().expect("in-memory db");
        insert_exercise(&conn, "ex_a", "Exercise A", "legs");
        insert_exercise(&conn, "ex_b", "Exercise B", "legs");

        // Rename ex_b to "Exercise A" should violate UNIQUE constraint.
        let result = conn.execute(
            "UPDATE exercises SET name = ?1 WHERE id = ?2",
            params!["Exercise A", "ex_b"],
        );
        assert!(result.is_err(), "renaming to existing name should fail");
    }

    #[test]
    fn test_update_nonexistent_exercise_returns_zero_rows() {
        let conn = open_in_memory().expect("in-memory db");

        let rows_changed = conn
            .execute(
                "UPDATE exercises SET name = ?1 WHERE id = ?2",
                params!["Whatever", "nonexistent_id"],
            )
            .unwrap();

        assert_eq!(rows_changed, 0, "update on missing row should change 0 rows");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: delete_exercise
    // ---------------------------------------------------------------------------

    #[test]
    fn test_delete_exercise_removes_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_exercise(&conn, "ex_del", "To Delete", "chest");

        let rows_changed = conn
            .execute("DELETE FROM exercises WHERE id = ?1", params!["ex_del"])
            .unwrap();
        assert_eq!(rows_changed, 1);

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM exercises WHERE id = 'ex_del'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn test_delete_nonexistent_exercise_returns_zero_rows() {
        let conn = open_in_memory().expect("in-memory db");

        let rows_changed = conn
            .execute(
                "DELETE FROM exercises WHERE id = ?1",
                params!["does_not_exist"],
            )
            .unwrap();

        assert_eq!(rows_changed, 0, "deleting missing row should affect 0 rows");
    }

    // ---------------------------------------------------------------------------
    // Prepared statements (all queries must use params, not string interpolation)
    // ---------------------------------------------------------------------------

    #[test]
    fn test_prepared_statement_select_by_id() {
        let conn = open_in_memory().expect("in-memory db");
        insert_exercise(&conn, "ex_prep", "Prepared Exercise", "back");

        // Verify the prepared statement path works with a bound parameter.
        let name: String = conn
            .query_row(
                "SELECT name FROM exercises WHERE id = ?1",
                params!["ex_prep"],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(name, "Prepared Exercise");
    }

    // ---------------------------------------------------------------------------
    // DbState wrapper
    // ---------------------------------------------------------------------------

    #[test]
    fn test_db_state_can_be_locked_and_queried() {
        let conn = open_in_memory().expect("in-memory db");
        let state = DbState::new(conn);
        let guard = state.0.lock().expect("lock should not be poisoned");

        let count: i64 = guard
            .query_row("SELECT COUNT(*) FROM exercises", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 4, "seed data should be visible through DbState");
    }
}
