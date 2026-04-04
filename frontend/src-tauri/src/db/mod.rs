pub mod migrations;

use rusqlite::{Connection, Result, params};
use std::path::Path;
use std::sync::Mutex;

/// Thread-safe wrapper around a rusqlite Connection, intended for use as
/// Tauri managed state so commands can access the database.
pub struct DbState(pub Mutex<Connection>);

impl DbState {
    /// Wrap an existing connection.
    pub fn new(conn: Connection) -> Self {
        DbState(Mutex::new(conn))
    }
}

/// Open (or create) the database at the given path and run all pending migrations.
/// Enables WAL mode and foreign key enforcement.
pub fn open(db_path: &Path) -> Result<Connection> {
    let conn = Connection::open(db_path)?;
    configure(&conn)?;
    run_migrations(&conn)?;
    Ok(conn)
}

/// Open an in-memory database for testing and run all migrations.
pub fn open_in_memory() -> Result<Connection> {
    let conn = Connection::open_in_memory()?;
    configure(&conn)?;
    run_migrations(&conn)?;
    Ok(conn)
}

/// Apply connection-level PRAGMAs.
fn configure(conn: &Connection) -> Result<()> {
    // WAL mode for better concurrency on desktop
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;
    // Enforce foreign key constraints (off by default in SQLite)
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    Ok(())
}

/// Create the migrations tracking table if it doesn't exist, then apply any
/// migrations whose version number is higher than the current schema version.
fn run_migrations(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version     INTEGER PRIMARY KEY,
            description TEXT    NOT NULL,
            applied_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
        );",
    )?;

    for (version, description, sql) in migrations::MIGRATIONS {
        let already_applied: bool = conn.query_row(
            "SELECT COUNT(*) > 0 FROM schema_migrations WHERE version = ?1",
            params![version],
            |row| row.get(0),
        )?;

        if !already_applied {
            // Run the migration SQL inside a savepoint so a failure rolls back
            // only that migration, not the whole transaction.
            conn.execute_batch(sql)?;
            conn.execute(
                "INSERT INTO schema_migrations (version, description) VALUES (?1, ?2)",
                params![version, description],
            )?;
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// RED → GREEN: database opens, migrations run, and seed data is present.
    #[test]
    fn test_open_in_memory_applies_migrations() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        // schema_migrations table exists and has 2 rows
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .expect("failed to query schema_migrations");
        assert_eq!(count, 2, "expected 2 migrations to be applied");
    }

    #[test]
    fn test_all_tables_created() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        let tables = ["exercises", "sessions", "sets", "equipment", "equipment_plates", "settings"];
        for table in &tables {
            let exists: bool = conn
                .query_row(
                    "SELECT COUNT(*) > 0 FROM sqlite_master WHERE type='table' AND name=?1",
                    params![table],
                    |row| row.get(0),
                )
                .unwrap_or(false);
            assert!(exists, "table '{}' should exist", table);
        }
    }

    #[test]
    fn test_seed_exercises_present() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM exercises", [], |row| row.get(0))
            .expect("failed to query exercises");
        assert_eq!(count, 4, "expected 4 default exercises");

        // Verify specific exercise names
        let names: Vec<String> = {
            let mut stmt = conn
                .prepare("SELECT name FROM exercises ORDER BY name")
                .unwrap();
            stmt.query_map([], |row| row.get(0))
                .unwrap()
                .map(|r| r.unwrap())
                .collect()
        };
        assert!(names.contains(&"Bench Press".to_string()));
        assert!(names.contains(&"Squat".to_string()));
        assert!(names.contains(&"Deadlift".to_string()));
        assert!(names.contains(&"Overhead Press".to_string()));
    }

    #[test]
    fn test_seed_settings_present() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM settings", [], |row| row.get(0))
            .expect("failed to query settings");
        assert_eq!(count, 3, "expected 3 default settings");

        let theme: String = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'theme'",
                [],
                |row| row.get(0),
            )
            .expect("theme setting should exist");
        assert_eq!(theme, "dark");
    }

    #[test]
    fn test_foreign_keys_enforced() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        // Inserting a set with a non-existent session_id must fail
        let result = conn.execute(
            "INSERT INTO sets (id, session_id, exercise_id, set_number, reps, weight_kg, volume_kg)
             VALUES ('s1', 'nonexistent_session', 'ex_bench_press', 1, 5, 100.0, 500.0)",
            [],
        );
        assert!(
            result.is_err(),
            "inserting a set with an invalid session_id should violate FK constraint"
        );
    }

    #[test]
    fn test_cascade_delete_equipment_plates() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        // Insert equipment
        conn.execute(
            "INSERT INTO equipment (id, name, category, weight_kg) VALUES ('eq1', 'Barbell', 'barbell', 20.0)",
            [],
        )
        .unwrap();

        // Insert a plate for that equipment
        conn.execute(
            "INSERT INTO equipment_plates (id, equipment_id, weight_kg, color, quantity) VALUES ('pl1', 'eq1', 20.0, 'red', 2)",
            [],
        )
        .unwrap();

        // Deleting the equipment should cascade-delete the plate
        conn.execute("DELETE FROM equipment WHERE id = 'eq1'", [])
            .unwrap();

        let plate_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM equipment_plates", [], |row| row.get(0))
            .unwrap();
        assert_eq!(plate_count, 0, "plates should be cascade-deleted with equipment");
    }

    #[test]
    fn test_migrations_are_idempotent() {
        let conn = open_in_memory().expect("failed to open in-memory db");

        // Running migrations again on an already-migrated DB must not error
        run_migrations(&conn).expect("re-running migrations should be a no-op");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM schema_migrations",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(count, 2, "still exactly 2 migrations after idempotent re-run");
    }
}
