use crate::db::DbState;
use crate::models::{
    CreateEquipment, CreateEquipmentPlate, Equipment, EquipmentPlate, EquipmentWithPlates,
    UpdateEquipment,
};
use rusqlite::Connection;
use tauri::State;
use uuid::Uuid;

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

fn row_to_equipment(
    id: String,
    name: String,
    category: String,
    weight_kg: f64,
    description: Option<String>,
    created_at: String,
    updated_at: String,
) -> Equipment {
    Equipment {
        id,
        name,
        category,
        weight_kg,
        description,
        created_at,
        updated_at,
    }
}

fn row_to_plate(
    id: String,
    equipment_id: String,
    weight_kg: f64,
    color: String,
    quantity: i64,
    created_at: String,
) -> EquipmentPlate {
    EquipmentPlate {
        id,
        equipment_id,
        weight_kg,
        color,
        quantity,
        created_at,
    }
}

// ---------------------------------------------------------------------------
// Inner db_ functions (take &Connection, no Tauri state)
// ---------------------------------------------------------------------------

fn db_get_equipment(conn: &Connection) -> Result<Vec<Equipment>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, category, weight_kg, description, created_at, updated_at
             FROM equipment
             ORDER BY name",
        )
        .map_err(|e| e.to_string())?;

    let items = stmt
        .query_map([], |row| {
            Ok(row_to_equipment(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<Equipment>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(items)
}

fn db_get_equipment_by_id(conn: &Connection, id: &str) -> Result<Equipment, String> {
    conn.query_row(
        "SELECT id, name, category, weight_kg, description, created_at, updated_at
         FROM equipment
         WHERE id = ?1",
        rusqlite::params![id],
        |row| {
            Ok(row_to_equipment(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
                row.get(6)?,
            ))
        },
    )
    .map_err(|e| match e {
        rusqlite::Error::QueryReturnedNoRows => format!("equipment not found: {}", id),
        other => other.to_string(),
    })
}

fn db_create_equipment(conn: &Connection, payload: &CreateEquipment) -> Result<Equipment, String> {
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO equipment (id, name, category, weight_kg, description)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![id, payload.name, payload.category, payload.weight_kg, payload.description],
    )
    .map_err(|e| e.to_string())?;

    db_get_equipment_by_id(conn, &id)
}

fn db_update_equipment(
    conn: &Connection,
    id: &str,
    payload: &UpdateEquipment,
) -> Result<Equipment, String> {
    // Patch semantics: only provided fields change.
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
    if payload.weight_kg.is_some() {
        sets.push(format!("weight_kg = ?{}", idx));
        idx += 1;
    }
    if payload.description.is_some() {
        sets.push(format!("description = ?{}", idx));
        idx += 1;
    }

    if sets.is_empty() {
        return db_get_equipment_by_id(conn, id);
    }

    sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')".to_string());

    let sql = format!(
        "UPDATE equipment SET {} WHERE id = ?{}",
        sets.join(", "),
        idx
    );

    // Build a Vec<String> for the bound params (weight_kg is numeric but
    // params_from_iter requires a uniform type; use rusqlite::types::Value).
    let mut param_values: Vec<rusqlite::types::Value> = Vec::new();
    if let Some(name) = &payload.name {
        param_values.push(rusqlite::types::Value::Text(name.clone()));
    }
    if let Some(category) = &payload.category {
        param_values.push(rusqlite::types::Value::Text(category.clone()));
    }
    if let Some(weight_kg) = payload.weight_kg {
        param_values.push(rusqlite::types::Value::Real(weight_kg));
    }
    if let Some(description) = &payload.description {
        param_values.push(rusqlite::types::Value::Text(description.clone()));
    }
    param_values.push(rusqlite::types::Value::Text(id.to_string()));

    let rows_changed = conn
        .execute(&sql, rusqlite::params_from_iter(param_values.iter()))
        .map_err(|e| e.to_string())?;

    if rows_changed == 0 {
        return Err(format!("equipment not found: {}", id));
    }

    db_get_equipment_by_id(conn, id)
}

fn db_delete_equipment(conn: &Connection, id: &str) -> Result<(), String> {
    let rows_changed = conn
        .execute(
            "DELETE FROM equipment WHERE id = ?1",
            rusqlite::params![id],
        )
        .map_err(|e| e.to_string())?;

    if rows_changed == 0 {
        return Err(format!("equipment not found: {}", id));
    }

    Ok(())
}

// ---------------------------------------------------------------------------
// Plates inner db_ functions
// ---------------------------------------------------------------------------

fn db_get_plates_by_equipment(
    conn: &Connection,
    equipment_id: &str,
) -> Result<Vec<EquipmentPlate>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, equipment_id, weight_kg, color, quantity, created_at
             FROM equipment_plates
             WHERE equipment_id = ?1
             ORDER BY weight_kg DESC",
        )
        .map_err(|e| e.to_string())?;

    let plates = stmt
        .query_map(rusqlite::params![equipment_id], |row| {
            Ok(row_to_plate(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<EquipmentPlate>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(plates)
}

fn db_create_plate(
    conn: &Connection,
    payload: &CreateEquipmentPlate,
) -> Result<EquipmentPlate, String> {
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO equipment_plates (id, equipment_id, weight_kg, color, quantity)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![
            id,
            payload.equipment_id,
            payload.weight_kg,
            payload.color,
            payload.quantity
        ],
    )
    .map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT id, equipment_id, weight_kg, color, quantity, created_at
         FROM equipment_plates
         WHERE id = ?1",
        rusqlite::params![id],
        |row| {
            Ok(row_to_plate(
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
                row.get(5)?,
            ))
        },
    )
    .map_err(|e| e.to_string())
}

fn db_delete_plate(conn: &Connection, id: &str) -> Result<(), String> {
    let rows_changed = conn
        .execute(
            "DELETE FROM equipment_plates WHERE id = ?1",
            rusqlite::params![id],
        )
        .map_err(|e| e.to_string())?;

    if rows_changed == 0 {
        return Err(format!("plate not found: {}", id));
    }

    Ok(())
}

/// Returns equipment with all associated plates (join query).
fn db_get_equipment_with_plates(
    conn: &Connection,
    equipment_id: &str,
) -> Result<EquipmentWithPlates, String> {
    let equipment = db_get_equipment_by_id(conn, equipment_id)?;
    let plates = db_get_plates_by_equipment(conn, equipment_id)?;
    Ok(EquipmentWithPlates { equipment, plates })
}

// ---------------------------------------------------------------------------
// Tauri commands (async wrappers over inner db_ functions)
// ---------------------------------------------------------------------------

/// Get all equipment ordered by name.
#[tauri::command]
pub async fn get_equipment(state: State<'_, DbState>) -> Result<Vec<Equipment>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_equipment(&conn)
}

/// Get a single equipment item by id.
#[tauri::command]
pub async fn get_equipment_by_id(
    id: String,
    state: State<'_, DbState>,
) -> Result<Equipment, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_equipment_by_id(&conn, &id)
}

/// Create a new equipment item, returning the persisted row.
#[tauri::command]
pub async fn create_equipment(
    payload: CreateEquipment,
    state: State<'_, DbState>,
) -> Result<Equipment, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_create_equipment(&conn, &payload)
}

/// Update an existing equipment item (patch semantics). Returns the updated row.
#[tauri::command]
pub async fn update_equipment(
    id: String,
    payload: UpdateEquipment,
    state: State<'_, DbState>,
) -> Result<Equipment, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_update_equipment(&conn, &id, &payload)
}

/// Delete equipment by id. Cascade deletes associated plates.
#[tauri::command]
pub async fn delete_equipment(id: String, state: State<'_, DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_delete_equipment(&conn, &id)
}

// ---------------------------------------------------------------------------
// Equipment Plates – Tauri commands
// ---------------------------------------------------------------------------

/// Get all plates belonging to an equipment item.
#[tauri::command]
pub async fn get_plates_by_equipment(
    equipment_id: String,
    state: State<'_, DbState>,
) -> Result<Vec<EquipmentPlate>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_plates_by_equipment(&conn, &equipment_id)
}

/// Create a new plate for an equipment item.
#[tauri::command]
pub async fn create_plate(
    payload: CreateEquipmentPlate,
    state: State<'_, DbState>,
) -> Result<EquipmentPlate, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_create_plate(&conn, &payload)
}

/// Delete a plate by id.
#[tauri::command]
pub async fn delete_plate(id: String, state: State<'_, DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_delete_plate(&conn, &id)
}

/// Get equipment together with all its plates (join query).
#[tauri::command]
pub async fn get_equipment_with_plates(
    equipment_id: String,
    state: State<'_, DbState>,
) -> Result<EquipmentWithPlates, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    db_get_equipment_with_plates(&conn, &equipment_id)
}

// ---------------------------------------------------------------------------
// Tests (TDD – RED written first, then GREEN implementation above)
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use rusqlite::params;

    // ---------------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------------

    fn insert_equipment(conn: &Connection, id: &str, name: &str) {
        conn.execute(
            "INSERT INTO equipment (id, name, category, weight_kg)
             VALUES (?1, ?2, 'barbell', 20.0)",
            params![id, name],
        )
        .expect("failed to seed equipment");
    }

    fn insert_plate(conn: &Connection, id: &str, equipment_id: &str, weight_kg: f64) {
        conn.execute(
            "INSERT INTO equipment_plates (id, equipment_id, weight_kg, color, quantity)
             VALUES (?1, ?2, ?3, 'red', 2)",
            params![id, equipment_id, weight_kg],
        )
        .expect("failed to seed plate");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: get_equipment
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_equipment_returns_empty_when_none() {
        let conn = open_in_memory().expect("in-memory db");
        let items = db_get_equipment(&conn).expect("query should not fail");
        assert!(items.is_empty(), "fresh db has no equipment");
    }

    #[test]
    fn test_get_equipment_returns_all_rows() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq1", "Barbell");
        insert_equipment(&conn, "eq2", "Dumbbell");

        let items = db_get_equipment(&conn).expect("should return equipment");
        assert_eq!(items.len(), 2);
        // Ordered by name
        assert_eq!(items[0].name, "Barbell");
        assert_eq!(items[1].name, "Dumbbell");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: get_equipment_by_id
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_equipment_by_id_returns_correct_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_find", "Olympic Bar");

        let eq = db_get_equipment_by_id(&conn, "eq_find").expect("should find equipment");
        assert_eq!(eq.id, "eq_find");
        assert_eq!(eq.name, "Olympic Bar");
        assert_eq!(eq.category, "barbell");
        assert_eq!(eq.weight_kg, 20.0);
    }

    #[test]
    fn test_get_equipment_by_id_returns_error_for_missing() {
        let conn = open_in_memory().expect("in-memory db");
        let result = db_get_equipment_by_id(&conn, "nonexistent");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("equipment not found"));
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: create_equipment
    // ---------------------------------------------------------------------------

    #[test]
    fn test_create_equipment_inserts_row() {
        let conn = open_in_memory().expect("in-memory db");
        let payload = CreateEquipment {
            name: "EZ Curl Bar".to_string(),
            category: "barbell".to_string(),
            weight_kg: 10.0,
            description: Some("For bicep curls".to_string()),
        };

        let eq = db_create_equipment(&conn, &payload).expect("create should succeed");
        assert_eq!(eq.name, "EZ Curl Bar");
        assert_eq!(eq.category, "barbell");
        assert_eq!(eq.weight_kg, 10.0);
        assert_eq!(eq.description, Some("For bicep curls".to_string()));
        assert!(!eq.id.is_empty());
    }

    #[test]
    fn test_create_equipment_without_description() {
        let conn = open_in_memory().expect("in-memory db");
        let payload = CreateEquipment {
            name: "Trap Bar".to_string(),
            category: "barbell".to_string(),
            weight_kg: 30.0,
            description: None,
        };

        let eq = db_create_equipment(&conn, &payload).expect("create should succeed");
        assert_eq!(eq.description, None);
    }

    #[test]
    fn test_create_equipment_persists_to_db() {
        let conn = open_in_memory().expect("in-memory db");
        let payload = CreateEquipment {
            name: "Swiss Bar".to_string(),
            category: "barbell".to_string(),
            weight_kg: 15.0,
            description: None,
        };

        let eq = db_create_equipment(&conn, &payload).expect("create should succeed");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM equipment WHERE id = ?1",
                params![eq.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 1, "row must be present in DB after create");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: update_equipment
    // ---------------------------------------------------------------------------

    #[test]
    fn test_update_equipment_name() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_upd", "Old Name");

        let payload = UpdateEquipment {
            name: Some("New Name".to_string()),
            category: None,
            weight_kg: None,
            description: None,
        };

        let eq = db_update_equipment(&conn, "eq_upd", &payload).expect("update should succeed");
        assert_eq!(eq.name, "New Name");
        assert_eq!(eq.category, "barbell"); // unchanged
    }

    #[test]
    fn test_update_equipment_weight_kg() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_wt", "Heavy Bar");

        let payload = UpdateEquipment {
            name: None,
            category: None,
            weight_kg: Some(25.0),
            description: None,
        };

        let eq = db_update_equipment(&conn, "eq_wt", &payload).expect("update should succeed");
        assert_eq!(eq.weight_kg, 25.0);
    }

    #[test]
    fn test_update_equipment_description() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_desc", "Axle Bar");

        let payload = UpdateEquipment {
            name: None,
            category: None,
            weight_kg: None,
            description: Some("Thick grip bar".to_string()),
        };

        let eq = db_update_equipment(&conn, "eq_desc", &payload).expect("update should succeed");
        assert_eq!(eq.description, Some("Thick grip bar".to_string()));
    }

    #[test]
    fn test_update_equipment_no_fields_returns_existing_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_noop", "Safety Bar");

        let payload = UpdateEquipment {
            name: None,
            category: None,
            weight_kg: None,
            description: None,
        };

        let eq = db_update_equipment(&conn, "eq_noop", &payload).expect("should return existing");
        assert_eq!(eq.id, "eq_noop");
        assert_eq!(eq.name, "Safety Bar");
    }

    #[test]
    fn test_update_equipment_nonexistent_returns_error() {
        let conn = open_in_memory().expect("in-memory db");

        let payload = UpdateEquipment {
            name: Some("Whatever".to_string()),
            category: None,
            weight_kg: None,
            description: None,
        };

        let result = db_update_equipment(&conn, "ghost_eq", &payload);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("equipment not found"));
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: delete_equipment
    // ---------------------------------------------------------------------------

    #[test]
    fn test_delete_equipment_removes_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_del", "Delete Me");

        db_delete_equipment(&conn, "eq_del").expect("delete should succeed");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM equipment WHERE id = 'eq_del'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn test_delete_nonexistent_equipment_returns_error() {
        let conn = open_in_memory().expect("in-memory db");
        let result = db_delete_equipment(&conn, "missing_eq");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("equipment not found"));
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: cascade delete (equipment → plates)
    // ---------------------------------------------------------------------------

    #[test]
    fn test_cascade_delete_removes_plates_when_equipment_deleted() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_cascade", "Olympic Barbell");
        insert_plate(&conn, "pl1", "eq_cascade", 20.0);
        insert_plate(&conn, "pl2", "eq_cascade", 10.0);

        // Verify plates were created
        let plates_before = db_get_plates_by_equipment(&conn, "eq_cascade").unwrap();
        assert_eq!(plates_before.len(), 2, "two plates before delete");

        // Delete the parent equipment
        db_delete_equipment(&conn, "eq_cascade").expect("delete should succeed");

        // Plates must be gone via ON DELETE CASCADE
        let plate_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM equipment_plates", [], |r| r.get(0))
            .unwrap();
        assert_eq!(plate_count, 0, "plates must be cascade-deleted");
    }

    #[test]
    fn test_cascade_delete_only_affects_owned_plates() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_a", "Barbell A");
        insert_equipment(&conn, "eq_b", "Barbell B");
        insert_plate(&conn, "pl_a", "eq_a", 20.0);
        insert_plate(&conn, "pl_b", "eq_b", 20.0);

        // Delete only eq_a
        db_delete_equipment(&conn, "eq_a").expect("delete eq_a");

        // pl_b still exists
        let remaining: i64 = conn
            .query_row("SELECT COUNT(*) FROM equipment_plates", [], |r| r.get(0))
            .unwrap();
        assert_eq!(remaining, 1, "only eq_b's plate should remain");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: get_plates_by_equipment
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_plates_by_equipment_returns_empty_when_none() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_noplate", "Bare Bar");

        let plates = db_get_plates_by_equipment(&conn, "eq_noplate").unwrap();
        assert!(plates.is_empty());
    }

    #[test]
    fn test_get_plates_by_equipment_returns_correct_plates() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_plts", "Loaded Bar");
        insert_plate(&conn, "pl_20", "eq_plts", 20.0);
        insert_plate(&conn, "pl_10", "eq_plts", 10.0);

        let plates = db_get_plates_by_equipment(&conn, "eq_plts").unwrap();
        assert_eq!(plates.len(), 2);
        // Ordered by weight_kg DESC
        assert_eq!(plates[0].weight_kg, 20.0);
        assert_eq!(plates[1].weight_kg, 10.0);
    }

    #[test]
    fn test_get_plates_by_equipment_does_not_return_other_equipment_plates() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_x", "Bar X");
        insert_equipment(&conn, "eq_y", "Bar Y");
        insert_plate(&conn, "pl_x", "eq_x", 15.0);
        insert_plate(&conn, "pl_y", "eq_y", 15.0);

        let plates = db_get_plates_by_equipment(&conn, "eq_x").unwrap();
        assert_eq!(plates.len(), 1);
        assert_eq!(plates[0].equipment_id, "eq_x");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: create_plate
    // ---------------------------------------------------------------------------

    #[test]
    fn test_create_plate_inserts_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_cp", "Plate Rack Bar");

        let payload = CreateEquipmentPlate {
            equipment_id: "eq_cp".to_string(),
            weight_kg: 25.0,
            color: "blue".to_string(),
            quantity: 4,
        };

        let plate = db_create_plate(&conn, &payload).expect("create plate should succeed");
        assert_eq!(plate.equipment_id, "eq_cp");
        assert_eq!(plate.weight_kg, 25.0);
        assert_eq!(plate.color, "blue");
        assert_eq!(plate.quantity, 4);
        assert!(!plate.id.is_empty());
    }

    #[test]
    fn test_create_plate_fk_violation_for_missing_equipment() {
        let conn = open_in_memory().expect("in-memory db");

        let payload = CreateEquipmentPlate {
            equipment_id: "nonexistent_eq".to_string(),
            weight_kg: 20.0,
            color: "red".to_string(),
            quantity: 2,
        };

        let result = db_create_plate(&conn, &payload);
        assert!(result.is_err(), "FK violation: equipment does not exist");
    }

    // ---------------------------------------------------------------------------
    // RED → GREEN: delete_plate
    // ---------------------------------------------------------------------------

    #[test]
    fn test_delete_plate_removes_row() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_dp", "Bar for Plate Delete");
        insert_plate(&conn, "pl_del", "eq_dp", 20.0);

        db_delete_plate(&conn, "pl_del").expect("delete plate should succeed");

        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM equipment_plates WHERE id = 'pl_del'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(count, 0);
    }

    #[test]
    fn test_delete_nonexistent_plate_returns_error() {
        let conn = open_in_memory().expect("in-memory db");
        let result = db_delete_plate(&conn, "ghost_plate");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("plate not found"));
    }

    #[test]
    fn test_delete_plate_does_not_affect_equipment() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_safe", "Safe Bar");
        insert_plate(&conn, "pl_safe", "eq_safe", 10.0);

        db_delete_plate(&conn, "pl_safe").expect("delete plate");

        let eq_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM equipment WHERE id = 'eq_safe'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(eq_count, 1, "deleting a plate must not remove the equipment");
    }

    // ---------------------------------------------------------------------------
    // REFACTOR: equipment + plates join query
    // ---------------------------------------------------------------------------

    #[test]
    fn test_get_equipment_with_plates_returns_equipment_and_plates() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_join", "Join Bar");
        insert_plate(&conn, "pl_j1", "eq_join", 20.0);
        insert_plate(&conn, "pl_j2", "eq_join", 5.0);

        let result = db_get_equipment_with_plates(&conn, "eq_join")
            .expect("join query should succeed");

        assert_eq!(result.equipment.id, "eq_join");
        assert_eq!(result.plates.len(), 2);
        // Plates ordered by weight_kg DESC
        assert_eq!(result.plates[0].weight_kg, 20.0);
        assert_eq!(result.plates[1].weight_kg, 5.0);
    }

    #[test]
    fn test_get_equipment_with_plates_empty_plates() {
        let conn = open_in_memory().expect("in-memory db");
        insert_equipment(&conn, "eq_bare", "Bare Join Bar");

        let result = db_get_equipment_with_plates(&conn, "eq_bare")
            .expect("join query should succeed even with no plates");

        assert_eq!(result.equipment.name, "Bare Join Bar");
        assert!(result.plates.is_empty());
    }

    #[test]
    fn test_get_equipment_with_plates_returns_error_for_missing_equipment() {
        let conn = open_in_memory().expect("in-memory db");
        let result = db_get_equipment_with_plates(&conn, "ghost");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("equipment not found"));
    }

    // ---------------------------------------------------------------------------
    // Prepared statements verification
    // ---------------------------------------------------------------------------

    #[test]
    fn test_all_queries_use_bound_parameters() {
        // This test verifies that bound parameters work correctly
        // by injecting a value that would break string interpolation.
        let conn = open_in_memory().expect("in-memory db");
        let injection_id = "'; DROP TABLE equipment; --";

        // Should safely return "not found" rather than executing injected SQL
        let result = db_get_equipment_by_id(&conn, injection_id);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("equipment not found"));

        // equipment table must still exist
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM equipment", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 0, "equipment table should still exist and be empty");
    }
}
