use serde::{Deserialize, Serialize};

// ---------------------------------------------------------------------------
// Exercise
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Exercise {
    pub id: String,
    pub name: String,
    pub category: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateExercise {
    pub name: String,
    pub category: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UpdateExercise {
    pub name: Option<String>,
    pub category: Option<String>,
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    pub id: String,
    pub date: String,
    pub total_volume_kg: f64,
    pub duration_minutes: f64,
    pub memo: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateSession {
    pub date: String,
    pub memo: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UpdateSession {
    pub date: Option<String>,
    pub total_volume_kg: Option<f64>,
    pub duration_minutes: Option<f64>,
    pub memo: Option<String>,
}

// ---------------------------------------------------------------------------
// Set
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Set {
    pub id: String,
    pub session_id: String,
    pub exercise_id: String,
    pub set_number: i64,
    pub reps: i64,
    pub weight_kg: f64,
    pub volume_kg: f64,
    pub estimated_at: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateSet {
    pub session_id: String,
    pub exercise_id: String,
    pub set_number: i64,
    pub reps: i64,
    pub weight_kg: f64,
    pub estimated_at: Option<String>,
    pub notes: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UpdateSet {
    pub reps: Option<i64>,
    pub weight_kg: Option<f64>,
    pub notes: Option<String>,
}

// ---------------------------------------------------------------------------
// Equipment
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Equipment {
    pub id: String,
    pub name: String,
    pub category: String,
    pub weight_kg: f64,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateEquipment {
    pub name: String,
    pub category: String,
    pub weight_kg: f64,
    pub description: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct UpdateEquipment {
    pub name: Option<String>,
    pub category: Option<String>,
    pub weight_kg: Option<f64>,
    pub description: Option<String>,
}

// ---------------------------------------------------------------------------
// EquipmentPlate
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EquipmentPlate {
    pub id: String,
    pub equipment_id: String,
    pub weight_kg: f64,
    pub color: String,
    pub quantity: i64,
    pub created_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CreateEquipmentPlate {
    pub equipment_id: String,
    pub weight_kg: f64,
    pub color: String,
    pub quantity: i64,
}

// ---------------------------------------------------------------------------
// Setting
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Setting {
    pub key: String,
    pub value: String,
    pub data_type: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SetSetting {
    pub key: String,
    pub value: String,
    pub data_type: String,
}

// ---------------------------------------------------------------------------
// EquipmentWithPlates (join result)
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EquipmentWithPlates {
    pub equipment: Equipment,
    pub plates: Vec<EquipmentPlate>,
}

// ---------------------------------------------------------------------------
// Derived / Runtime types
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TodaySummary {
    pub session: Option<Session>,
    pub sets: Vec<Set>,
    pub total_volume_kg: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WeeklyStats {
    pub session_count: i64,
    pub total_volume_kg: f64,
    pub exercise_count: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersonalRecord {
    pub exercise_id: String,
    pub exercise_name: String,
    pub max_weight_kg: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExerciseStats {
    pub exercise_id: String,
    pub exercise_name: String,
    pub max_weight_kg: f64,
    pub total_volume_30d: f64,
    pub session_count: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GrowthTrend {
    pub date: String,
    pub exercise_id: String,
    pub weight_kg: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CameraDevice {
    pub id: String,
    pub name: String,
    pub resolution: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RecognitionResult {
    pub exercise: String,
    pub rep_count: i64,
    pub weight_kg: f64,
    pub confidence: f64,
    pub landmarks: Vec<serde_json::Value>,
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaginationParams {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PaginatedResult<T> {
    pub data: Vec<T>,
    pub total: i64,
    pub limit: i64,
    pub offset: i64,
}
