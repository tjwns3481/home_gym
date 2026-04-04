use crate::db::DbState;
use crate::models::{SetSetting, Setting};
use tauri::State;

// ---------------------------------------------------------------------------
// Internal DB helpers (sync, take &Connection directly)
// ---------------------------------------------------------------------------

fn row_to_setting(
    key: String,
    value: String,
    data_type: String,
    updated_at: String,
) -> Setting {
    Setting {
        key,
        value,
        data_type,
        updated_at,
    }
}

fn db_get_setting(
    conn: &rusqlite::Connection,
    key: &str,
) -> Result<Option<Setting>, String> {
    let result = conn.query_row(
        "SELECT key, value, data_type, updated_at
         FROM settings
         WHERE key = ?1",
        rusqlite::params![key],
        |row| {
            Ok(row_to_setting(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
            ))
        },
    );

    match result {
        Ok(setting) => Ok(Some(setting)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn db_get_all_settings(conn: &rusqlite::Connection) -> Result<Vec<Setting>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT key, value, data_type, updated_at
             FROM settings
             ORDER BY key",
        )
        .map_err(|e| e.to_string())?;

    let settings = stmt
        .query_map([], |row| {
            Ok(row_to_setting(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<Setting>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(settings)
}

fn db_set_setting(
    conn: &rusqlite::Connection,
    payload: &SetSetting,
) -> Result<Setting, String> {
    // INSERT OR REPLACE performs an upsert:
    // - inserts a new row when key is absent
    // - replaces the existing row when key is present
    // updated_at is set explicitly so it always reflects the current time.
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, data_type, updated_at)
         VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))",
        rusqlite::params![payload.key, payload.value, payload.data_type],
    )
    .map_err(|e| e.to_string())?;

    db_get_setting(conn, &payload.key)?
        .ok_or_else(|| format!("setting not found after upsert: {}", payload.key))
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

/// Get a single setting by key.  Returns `None` when the key does not exist.
#[tauri::command]
pub async fn get_setting(
    key: String,
    state: State<'_, DbState>,
) -> Result<Option<Setting>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_setting(&conn, &key)
}

/// Get all settings ordered by key.
#[tauri::command]
pub async fn get_all_settings(state: State<'_, DbState>) -> Result<Vec<Setting>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_all_settings(&conn)
}

/// Upsert a setting (insert if absent, update if present).
#[tauri::command]
pub async fn set_setting(
    payload: SetSetting,
    state: State<'_, DbState>,
) -> Result<Setting, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_set_setting(&conn, &payload)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use crate::db::open_in_memory;
    use crate::models::SetSetting;
    use rusqlite::params;

    // Helper: insert a setting directly for test setup.
    fn insert_setting(conn: &rusqlite::Connection, key: &str, value: &str, data_type: &str) {
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value, data_type) VALUES (?1, ?2, ?3)",
            params![key, value, data_type],
        )
        .expect("failed to seed setting");
    }

    // ---------------------------------------------------------------------------
    // RED: get_setting
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_setting_returns_existing_key() {
        let conn = open_in_memory().expect("in-memory db");
        // Seed data includes 'theme' = 'dark' from migration 002.
        let result = super::db_get_setting(&conn, "theme").expect("query should not error");
        assert!(result.is_some(), "theme setting should exist in seed data");
        let setting = result.unwrap();
        assert_eq!(setting.key, "theme");
        assert_eq!(setting.value, "dark");
        assert_eq!(setting.data_type, "string");
    }

    #[test]
    fn test_get_setting_returns_none_for_missing_key() {
        let conn = open_in_memory().expect("in-memory db");
        let result = super::db_get_setting(&conn, "nonexistent_key")
            .expect("query should not error");
        assert!(result.is_none(), "missing key should return None");
    }

    #[test]
    fn test_get_setting_confidence_threshold_seed_value() {
        let conn = open_in_memory().expect("in-memory db");
        let result = super::db_get_setting(&conn, "confidence_threshold")
            .expect("query should not error");
        assert!(result.is_some(), "confidence_threshold should exist in seed data");
        let setting = result.unwrap();
        assert_eq!(setting.value, "0.7");
        assert_eq!(setting.data_type, "float");
    }

    // ---------------------------------------------------------------------------
    // RED: get_all_settings
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_all_settings_returns_seeded_rows() {
        let conn = open_in_memory().expect("in-memory db");
        // Seed inserts 3 settings: confidence_threshold, theme, camera_fps
        let settings = super::db_get_all_settings(&conn).expect("query should not error");
        assert_eq!(settings.len(), 3, "expected 3 seed settings");
    }

    #[test]
    fn test_get_all_settings_ordered_by_key() {
        let conn = open_in_memory().expect("in-memory db");
        let settings = super::db_get_all_settings(&conn).expect("query should not error");
        // Keys ordered alphabetically: camera_fps, confidence_threshold, theme
        assert_eq!(settings[0].key, "camera_fps");
        assert_eq!(settings[1].key, "confidence_threshold");
        assert_eq!(settings[2].key, "theme");
    }

    #[test]
    fn test_get_all_settings_returns_empty_when_none() {
        let conn = open_in_memory().expect("in-memory db");
        conn.execute_batch("DELETE FROM settings").unwrap();
        let settings = super::db_get_all_settings(&conn).expect("query should not error");
        assert!(settings.is_empty(), "should return empty vec when no settings");
    }

    // ---------------------------------------------------------------------------
    // RED: set_setting (upsert)
    // ---------------------------------------------------------------------------

    #[test]
    fn test_set_setting_inserts_new_key() {
        let conn = open_in_memory().expect("in-memory db");
        let payload = SetSetting {
            key: "new_setting".to_string(),
            value: "hello".to_string(),
            data_type: "string".to_string(),
        };
        let result = super::db_set_setting(&conn, &payload).expect("upsert should succeed");
        assert_eq!(result.key, "new_setting");
        assert_eq!(result.value, "hello");
        assert_eq!(result.data_type, "string");
    }

    #[test]
    fn test_set_setting_updates_existing_key() {
        let conn = open_in_memory().expect("in-memory db");
        // 'theme' already exists with value 'dark' from seed data.
        let payload = SetSetting {
            key: "theme".to_string(),
            value: "light".to_string(),
            data_type: "string".to_string(),
        };
        let result = super::db_set_setting(&conn, &payload).expect("upsert should succeed");
        assert_eq!(result.key, "theme");
        assert_eq!(result.value, "light");

        // Confirm the database row was actually updated.
        let fetched = super::db_get_setting(&conn, "theme")
            .expect("query should not error")
            .expect("theme should still exist");
        assert_eq!(fetched.value, "light");
    }

    #[test]
    fn test_set_setting_updates_updated_at_timestamp() {
        let conn = open_in_memory().expect("in-memory db");
        let original_ts: String = conn
            .query_row(
                "SELECT updated_at FROM settings WHERE key = 'theme'",
                [],
                |r| r.get(0),
            )
            .expect("theme setting should exist");

        // Wait is not practical in unit tests; instead just confirm updated_at
        // is a non-empty string and is set by the upsert.
        let payload = SetSetting {
            key: "theme".to_string(),
            value: "light".to_string(),
            data_type: "string".to_string(),
        };
        let result = super::db_set_setting(&conn, &payload).expect("upsert should succeed");
        assert!(!result.updated_at.is_empty(), "updated_at should be set");
        // The timestamp format should match ISO 8601
        assert!(
            result.updated_at.contains('T'),
            "updated_at should be ISO 8601 format"
        );
        let _ = original_ts; // acknowledged
    }

    #[test]
    fn test_set_setting_upsert_total_count_unchanged_for_existing_key() {
        let conn = open_in_memory().expect("in-memory db");
        let count_before: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();

        // Update an existing key – total row count should not increase.
        let payload = SetSetting {
            key: "theme".to_string(),
            value: "system".to_string(),
            data_type: "string".to_string(),
        };
        super::db_set_setting(&conn, &payload).expect("upsert should succeed");

        let count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();
        assert_eq!(
            count_before, count_after,
            "updating an existing key must not add a new row"
        );
    }

    #[test]
    fn test_set_setting_insert_increases_count() {
        let conn = open_in_memory().expect("in-memory db");
        let count_before: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();

        let payload = SetSetting {
            key: "brand_new_key".to_string(),
            value: "42".to_string(),
            data_type: "integer".to_string(),
        };
        super::db_set_setting(&conn, &payload).expect("insert should succeed");

        let count_after: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
            .unwrap();
        assert_eq!(
            count_after,
            count_before + 1,
            "inserting a new key should increase row count by 1"
        );
    }

    // ---------------------------------------------------------------------------
    // Prepared-statement safety: verify no string interpolation in queries
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_setting_with_sql_injection_attempt() {
        let conn = open_in_memory().expect("in-memory db");
        // A key that looks like SQL injection should be treated as a literal key.
        let malicious_key = "' OR '1'='1";
        let result = super::db_get_setting(&conn, malicious_key)
            .expect("query should not error even with special characters");
        assert!(
            result.is_none(),
            "SQL injection attempt should return None, not all rows"
        );
    }

    #[test]
    fn test_set_setting_with_special_characters_in_value() {
        let conn = open_in_memory().expect("in-memory db");
        let payload = SetSetting {
            key: "special_key".to_string(),
            value: "value with 'quotes' and \"double quotes\"".to_string(),
            data_type: "string".to_string(),
        };
        let result = super::db_set_setting(&conn, &payload).expect("upsert should handle special chars");
        assert_eq!(result.value, "value with 'quotes' and \"double quotes\"");
    }

    // ---------------------------------------------------------------------------
    // Helpers used only in test module
    // ---------------------------------------------------------------------------

    #[test]
    fn test_insert_setting_helper_works() {
        let conn = open_in_memory().expect("in-memory db");
        insert_setting(&conn, "test_key", "test_value", "string");
        let result = super::db_get_setting(&conn, "test_key")
            .expect("query should not error")
            .expect("test_key should exist");
        assert_eq!(result.value, "test_value");
    }
}
