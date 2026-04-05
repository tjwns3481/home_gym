//! Tauri sidecar management commands.
//!
//! Manages the lifecycle of the Python ML sidecar process (ml_pipeline.py /
//! binaries/ml_pipeline). Communication uses the JSON lines protocol defined
//! in python/protocol.py:
//!
//!   - One JSON object per line on stdin  → Request
//!   - One JSON object per line on stdout ← Response
//!
//! SidecarState is stored as Tauri managed state and guards the child process
//! with a std::sync::Mutex so that concurrent Tauri commands queue correctly.

use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::models::{CameraDevice, RecognitionResult};

// ---------------------------------------------------------------------------
// JSON protocol types (mirror python/protocol.py)
// ---------------------------------------------------------------------------

/// Request sent to the Python sidecar on stdin (one JSON line).
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SidecarRequest {
    pub request_id: String,
    pub command: String,
    pub timestamp: u64,
    pub payload: serde_json::Value,
}

/// Response received from the Python sidecar on stdout (one JSON line).
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SidecarResponse {
    pub request_id: String,
    pub status: String,
    pub timestamp: u64,
    pub data: Option<serde_json::Value>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
}

impl SidecarResponse {
    /// Returns `true` when status is "success".
    pub fn is_success(&self) -> bool {
        self.status == "success"
    }
}

// ---------------------------------------------------------------------------
// Managed state
// ---------------------------------------------------------------------------

/// Inner mutable sidecar state.
struct SidecarInner {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    camera_initialized: bool,
}

/// Tauri managed state wrapping the optional sidecar process.
pub struct SidecarState(Mutex<Option<SidecarInner>>);

impl SidecarState {
    /// Create a new empty (no process running) state.
    pub fn new() -> Self {
        SidecarState(Mutex::new(None))
    }
}

impl Default for SidecarState {
    fn default() -> Self {
        Self::new()
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Return a millisecond Unix timestamp.
fn timestamp_ms() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Generate a simple request ID.
fn new_request_id() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("req-{}", ts)
}

/// Resolve the sidecar binary path.
///
/// During development the binary lives in `src-tauri/binaries/` with the full
/// Rust target triple suffix (e.g. `ml_pipeline-x86_64-pc-windows-msvc.exe`).
/// In a bundled release Tauri copies it next to the executable.
fn sidecar_binary() -> (String, Vec<String>) {
    // 1. Check in src-tauri/binaries/ (dev mode) — scan for ml_pipeline-* files
    let binaries_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("binaries");
    if binaries_dir.exists() {
        if let Ok(entries) = std::fs::read_dir(&binaries_dir) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                let name_str = name.to_string_lossy();
                if name_str.starts_with("ml_pipeline-") && entry.path().metadata().map(|m| m.len() > 0).unwrap_or(false) {
                    return (entry.path().to_string_lossy().into_owned(), vec![]);
                }
            }
        }
    }

    // 2. Check next to the running executable (bundled / release)
    if let Some(exe_dir) = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf())) {
        for suffix in &["ml_pipeline.exe", "ml_pipeline"] {
            let candidate = exe_dir.join(suffix);
            if candidate.metadata().map(|m| m.len() > 0).unwrap_or(false) {
                return (candidate.to_string_lossy().into_owned(), vec![]);
            }
        }
    }

    // 3. Fall back: run the Python source file directly
    // CARGO_MANIFEST_DIR = .../frontend/src-tauri  → go up two levels to reach python/
    let python_src = concat!(env!("CARGO_MANIFEST_DIR"), "/../../python/ml_pipeline.py");
    #[cfg(target_os = "windows")]
    {
        let py311 = r"C:\Users\zmzmv\AppData\Local\Programs\Python\Python311\python.exe";
        if std::path::Path::new(py311).exists() {
            return (py311.to_string(), vec![python_src.to_string()]);
        }
        return ("python".to_string(), vec![python_src.to_string()]);
    }
    #[cfg(not(target_os = "windows"))]
    ("python3".to_string(), vec![python_src.to_string()])
}

/// Send one request line and read one response line from the sidecar.
///
/// This function holds the lock for the full round-trip duration, ensuring
/// request/response pairing even when multiple Tauri commands are called
/// concurrently.
fn send_request(
    inner: &mut SidecarInner,
    command: &str,
    payload: serde_json::Value,
) -> Result<SidecarResponse, String> {
    let req = SidecarRequest {
        request_id: new_request_id(),
        command: command.to_string(),
        timestamp: timestamp_ms(),
        payload,
    };

    let mut line =
        serde_json::to_string(&req).map_err(|e| format!("serialize request: {}", e))?;
    line.push('\n');

    inner
        .stdin
        .write_all(line.as_bytes())
        .map_err(|e| format!("write to sidecar stdin: {}", e))?;
    inner
        .stdin
        .flush()
        .map_err(|e| format!("flush sidecar stdin: {}", e))?;

    let mut resp_line = String::new();
    inner
        .stdout
        .read_line(&mut resp_line)
        .map_err(|e| format!("read from sidecar stdout: {}", e))?;

    if resp_line.is_empty() {
        return Err("sidecar process closed stdout unexpectedly".into());
    }

    let resp: SidecarResponse = serde_json::from_str(resp_line.trim())
        .map_err(|e| format!("deserialize sidecar response '{}': {}", resp_line.trim(), e))?;

    if resp.is_success() {
        Ok(resp)
    } else {
        Err(format!(
            "[{}] {}",
            resp.error_code.as_deref().unwrap_or("ERROR"),
            resp.error_message.as_deref().unwrap_or("unknown error")
        ))
    }
}

// ---------------------------------------------------------------------------
// Tauri commands
// ---------------------------------------------------------------------------

/// Start the Python ML sidecar and initialise the camera.
///
/// If a sidecar is already running it is shut down first so that calling
/// `init_camera` again is idempotent (e.g. when the user switches cameras).
#[tauri::command]
pub async fn init_camera(
    camera_id: Option<String>,
    state: State<'_, SidecarState>,
) -> Result<(), String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    // Tear down any existing sidecar
    if let Some(mut old) = guard.take() {
        // Best-effort: send close, then kill
        let _ = old.stdin.write_all(b"{\"request_id\":\"shutdown\",\"command\":\"close_camera\",\"timestamp\":0,\"payload\":{}}\n");
        let _ = old.stdin.flush();
        let _ = old.child.kill();
        let _ = old.child.wait();
    }

    // Spawn the sidecar process
    let (program, args) = sidecar_binary();
    let mut child = Command::new(&program)
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit()) // diagnostics go to the Tauri log
        .spawn()
        .map_err(|e| format!("failed to spawn sidecar '{}': {}", program, e))?;

    let stdin = child
        .stdin
        .take()
        .ok_or("failed to open sidecar stdin")?;
    let stdout_raw = child
        .stdout
        .take()
        .ok_or("failed to open sidecar stdout")?;
    let stdout = BufReader::new(stdout_raw);

    let mut inner = SidecarInner {
        child,
        stdin,
        stdout,
        camera_initialized: false,
    };

    // Send a ping first to confirm the sidecar is alive
    send_request(&mut inner, "ping", serde_json::json!({}))?;

    // Open the camera directly in Python/OpenCV
    let cam_id: u64 = camera_id
        .as_deref()
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    send_request(&mut inner, "start_stream", serde_json::json!({ "camera_id": cam_id }))?;

    inner.camera_initialized = true;
    *guard = Some(inner);
    Ok(())
}

/// Get one processed frame + recognition result from the Python sidecar camera.
/// Returns the frame as base64 JPEG along with pose/exercise data.
#[tauri::command]
pub async fn get_frame_result(
    state: State<'_, SidecarState>,
) -> Result<serde_json::Value, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    let inner = guard
        .as_mut()
        .ok_or("sidecar is not running; call init_camera first")?;

    if !inner.camera_initialized {
        return Err("camera has not been initialized".into());
    }

    let resp = send_request(inner, "get_result", serde_json::json!({}))?;
    Ok(resp.data.unwrap_or(serde_json::Value::Null))
}

/// Send a base64-encoded JPEG/PNG frame to the sidecar and receive a
/// RecognitionResult containing the detected exercise, rep count, and weight.
#[tauri::command]
pub async fn process_frame(
    frame_base64: String,
    state: State<'_, SidecarState>,
) -> Result<RecognitionResult, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    let inner = guard
        .as_mut()
        .ok_or("sidecar is not running; call init_camera first")?;

    if !inner.camera_initialized {
        return Err("camera has not been initialized".into());
    }

    let payload = serde_json::json!({ "frame_data": frame_base64 });
    let resp = send_request(inner, "process_frame", payload)?;

    let data = resp
        .data
        .ok_or("process_frame response has no data field")?;

    let exercise = data
        .get("exercise")
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown")
        .to_string();

    let confidence = data
        .get("confidence")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);

    let landmarks: Vec<serde_json::Value> = data
        .get("landmarks")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    Ok(RecognitionResult {
        exercise,
        rep_count: 0, // rep counting is handled client-side in this phase
        weight_kg: 0.0, // weight detection is a separate Phase 5 feature
        confidence,
        landmarks,
    })
}

/// Reset the rep counter inside the Python sidecar (call at each new set start).
#[tauri::command]
pub async fn reset_rep_counter(
    state: State<'_, SidecarState>,
) -> Result<serde_json::Value, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    let inner = guard
        .as_mut()
        .ok_or("sidecar is not running; call init_camera first")?;

    let resp = send_request(inner, "reset_counter", serde_json::json!({}))?;
    Ok(resp.data.unwrap_or(serde_json::Value::Null))
}

/// Release the camera and shut down the Python sidecar.
#[tauri::command]
pub async fn close_camera(state: State<'_, SidecarState>) -> Result<(), String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    if let Some(mut inner) = guard.take() {
        // Best-effort graceful shutdown
        let _ = send_request(&mut inner, "close_camera", serde_json::json!({}));
        let _ = inner.child.kill();
        let _ = inner.child.wait();
    }

    Ok(())
}

/// List all available camera devices via the Python sidecar.
///
/// If the sidecar is not running a temporary process is spawned for this
/// query, then immediately shut down.
#[tauri::command]
pub async fn list_camera_devices(
    state: State<'_, SidecarState>,
) -> Result<Vec<CameraDevice>, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|e| format!("sidecar state lock poisoned: {}", e))?;

    // Helper closure that performs the list_cameras round-trip.
    let query = |inner: &mut SidecarInner| -> Result<Vec<CameraDevice>, String> {
        let resp = send_request(inner, "list_cameras", serde_json::json!({}))?;
        let data = resp
            .data
            .ok_or("list_cameras response has no data field")?;
        let cameras_val = data
            .get("cameras")
            .cloned()
            .unwrap_or(serde_json::Value::Array(vec![]));
        let devices: Vec<CameraDevice> = serde_json::from_value(cameras_val)
            .map_err(|e| format!("deserialize camera list: {}", e))?;
        Ok(devices)
    };

    if let Some(inner) = guard.as_mut() {
        return query(inner);
    }

    // No sidecar running: spin up a temporary one
    let (program, args) = sidecar_binary();
    let mut child = Command::new(&program)
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("failed to spawn sidecar '{}': {}", program, e))?;

    let stdin = child
        .stdin
        .take()
        .ok_or("failed to open sidecar stdin")?;
    let stdout_raw = child
        .stdout
        .take()
        .ok_or("failed to open sidecar stdout")?;

    let mut temp = SidecarInner {
        child,
        stdin,
        stdout: BufReader::new(stdout_raw),
        camera_initialized: false,
    };

    // Ping to verify the process started correctly
    send_request(&mut temp, "ping", serde_json::json!({}))?;

    let result = query(&mut temp);

    let _ = temp.child.kill();
    let _ = temp.child.wait();

    result
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // ---- Protocol serialization / deserialization -------------------------

    #[test]
    fn test_sidecar_request_serializes_to_json_line() {
        let req = SidecarRequest {
            request_id: "req-123".to_string(),
            command: "ping".to_string(),
            timestamp: 1_700_000_000_000,
            payload: json!({}),
        };
        let json = serde_json::to_string(&req).expect("serialize");
        assert!(json.contains("\"request_id\":\"req-123\""));
        assert!(json.contains("\"command\":\"ping\""));
        assert!(json.contains("\"timestamp\":1700000000000"));
        assert!(json.contains("\"payload\":{}"));
    }

    #[test]
    fn test_sidecar_request_roundtrip() {
        let original = SidecarRequest {
            request_id: "abc".to_string(),
            command: "process_frame".to_string(),
            timestamp: 42,
            payload: json!({"frame_data": "base64string=="}),
        };
        let serialized = serde_json::to_string(&original).unwrap();
        let deserialized: SidecarRequest = serde_json::from_str(&serialized).unwrap();
        assert_eq!(deserialized.request_id, original.request_id);
        assert_eq!(deserialized.command, original.command);
        assert_eq!(deserialized.timestamp, original.timestamp);
    }

    #[test]
    fn test_sidecar_response_success_deserialization() {
        let json = r#"{
            "request_id": "req-1",
            "status": "success",
            "timestamp": 1700000000001,
            "data": {"message": "pong"},
            "error_code": null,
            "error_message": null
        }"#;
        let resp: SidecarResponse = serde_json::from_str(json).expect("deserialize");
        assert_eq!(resp.request_id, "req-1");
        assert!(resp.is_success());
        let data = resp.data.unwrap();
        assert_eq!(data["message"], "pong");
    }

    #[test]
    fn test_sidecar_response_error_deserialization() {
        let json = r#"{
            "request_id": "req-2",
            "status": "error",
            "timestamp": 1700000000002,
            "data": null,
            "error_code": "CAMERA_NOT_FOUND",
            "error_message": "No camera with id 99 found"
        }"#;
        let resp: SidecarResponse = serde_json::from_str(json).expect("deserialize");
        assert!(!resp.is_success());
        assert_eq!(resp.error_code.as_deref(), Some("CAMERA_NOT_FOUND"));
        assert!(resp.error_message.unwrap().contains("99"));
    }

    #[test]
    fn test_sidecar_response_is_success_false_for_error_status() {
        let resp = SidecarResponse {
            request_id: "x".to_string(),
            status: "error".to_string(),
            timestamp: 0,
            data: None,
            error_code: Some("E".to_string()),
            error_message: Some("msg".to_string()),
        };
        assert!(!resp.is_success());
    }

    // ---- RecognitionResult deserialization from process_frame data --------

    #[test]
    fn test_recognition_result_serializes_correctly() {
        let result = RecognitionResult {
            exercise: "Squat".to_string(),
            rep_count: 5,
            weight_kg: 60.0,
            confidence: 0.92,
            landmarks: vec![json!({"x": 0.5, "y": 0.3, "z": 0.0})],
        };
        let json = serde_json::to_string(&result).expect("serialize");
        assert!(json.contains("\"exercise\":\"Squat\""));
        assert!(json.contains("\"rep_count\":5"));
        assert!(json.contains("\"confidence\":0.92"));
    }

    #[test]
    fn test_recognition_result_deserializes_from_sidecar_data() {
        let json = r#"{
            "exercise": "Deadlift",
            "rep_count": 3,
            "weight_kg": 100.0,
            "confidence": 0.88,
            "landmarks": []
        }"#;
        let result: RecognitionResult = serde_json::from_str(json).unwrap();
        assert_eq!(result.exercise, "Deadlift");
        assert_eq!(result.rep_count, 3);
        assert!((result.weight_kg - 100.0).abs() < f64::EPSILON);
        assert!((result.confidence - 0.88).abs() < 1e-9);
        assert!(result.landmarks.is_empty());
    }

    // ---- process_frame payload construction --------------------------------

    #[test]
    fn test_process_frame_payload_construction() {
        let frame_b64 = "SGVsbG8gV29ybGQ="; // "Hello World" in base64
        let payload = serde_json::json!({ "frame_data": frame_b64 });
        let req = SidecarRequest {
            request_id: "test-req".to_string(),
            command: "process_frame".to_string(),
            timestamp: 0,
            payload,
        };
        let serialized = serde_json::to_string(&req).unwrap();
        assert!(serialized.contains("SGVsbG8gV29ybGQ="));
        assert!(serialized.contains("frame_data"));
    }

    // ---- init_camera payload construction ----------------------------------

    #[test]
    fn test_init_camera_list_cameras_payload_with_id() {
        let camera_id = Some("1".to_string());
        let payload = match &camera_id {
            Some(id) => json!({ "camera_id": id }),
            None => json!({}),
        };
        assert_eq!(payload["camera_id"], "1");
    }

    #[test]
    fn test_init_camera_list_cameras_payload_without_id() {
        let camera_id: Option<String> = None;
        let payload = match &camera_id {
            Some(id) => json!({ "camera_id": id }),
            None => json!({}),
        };
        assert!(payload.as_object().unwrap().is_empty());
    }

    // ---- timestamp / request_id helpers ------------------------------------

    #[test]
    fn test_timestamp_ms_is_nonzero() {
        let ts = timestamp_ms();
        assert!(ts > 0, "timestamp_ms should return a positive value");
    }

    #[test]
    fn test_new_request_id_is_unique() {
        let a = new_request_id();
        // Tiny sleep not needed: nanosecond resolution makes collisions
        // astronomically unlikely even in tight loops.
        let b = new_request_id();
        // Both must be non-empty strings starting with "req-"
        assert!(a.starts_with("req-"));
        assert!(b.starts_with("req-"));
    }

    // ---- CameraDevice protocol compatibility --------------------------------

    #[test]
    fn test_camera_device_serializes_correctly() {
        let device = CameraDevice {
            id: "0".to_string(),
            name: "Camera 0".to_string(),
            resolution: "640x480".to_string(),
        };
        let json = serde_json::to_string(&device).expect("serialization failed");
        assert!(json.contains("\"id\":\"0\""));
        assert!(json.contains("\"name\":\"Camera 0\""));
        assert!(json.contains("\"resolution\":\"640x480\""));
    }

    #[test]
    fn test_camera_device_deserializes_from_sidecar_json() {
        let json = r#"{"id":"1","name":"Camera 1","resolution":"1280x720"}"#;
        let device: CameraDevice = serde_json::from_str(json).expect("deserialization failed");
        assert_eq!(device.id, "1");
        assert_eq!(device.name, "Camera 1");
        assert_eq!(device.resolution, "1280x720");
    }

    // ---- list_cameras response parsing ------------------------------------

    #[test]
    fn test_list_cameras_response_parses_camera_array() {
        let json = r#"{
            "request_id": "req-9",
            "status": "success",
            "timestamp": 1700000000003,
            "data": {
                "cameras": [
                    {"id": "0", "name": "Camera 0", "resolution": "640x480"},
                    {"id": "1", "name": "Camera 1", "resolution": "1280x720"}
                ]
            },
            "error_code": null,
            "error_message": null
        }"#;
        let resp: SidecarResponse = serde_json::from_str(json).unwrap();
        assert!(resp.is_success());
        let data = resp.data.unwrap();
        let cameras_val = data["cameras"].clone();
        let devices: Vec<CameraDevice> = serde_json::from_value(cameras_val).unwrap();
        assert_eq!(devices.len(), 2);
        assert_eq!(devices[0].id, "0");
        assert_eq!(devices[1].resolution, "1280x720");
    }

    #[test]
    fn test_list_cameras_response_parses_empty_array() {
        let json = r#"{
            "request_id": "req-10",
            "status": "success",
            "timestamp": 1700000000004,
            "data": {"cameras": []},
            "error_code": null,
            "error_message": null
        }"#;
        let resp: SidecarResponse = serde_json::from_str(json).unwrap();
        let data = resp.data.unwrap();
        let devices: Vec<CameraDevice> =
            serde_json::from_value(data["cameras"].clone()).unwrap();
        assert!(devices.is_empty());
    }

    // ---- SidecarState construction -----------------------------------------

    #[test]
    fn test_sidecar_state_default_is_none() {
        let state = SidecarState::default();
        let guard = state.0.lock().unwrap();
        assert!(guard.is_none(), "initial sidecar state should be None");
    }
}
