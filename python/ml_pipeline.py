"""HomeLift ML Pipeline - Python Sidecar Entry Point

Communicates with Tauri via stdin/stdout JSON protocol.
Each line on stdin is a JSON request, each line on stdout is a JSON response.
"""

import sys
import base64
import numpy as np

from protocol import Request, Response, make_success, make_error, parse_request, serialize_response

# ---------------------------------------------------------------------------
# Global singletons
# ---------------------------------------------------------------------------
_pose_estimator = None
_exercise_classifier = None
_rep_counter = None
_cv2_camera = None        # cv2.VideoCapture opened by start_stream
_cv2_camera_id = None

# Landmark indices for partial-body detection
_LEFT_HIP = 23
_RIGHT_HIP = 24
_LEFT_KNEE = 25
_RIGHT_KNEE = 26
_VIS_THRESHOLD = 0.3


def _get_pose_estimator():
    global _pose_estimator
    if _pose_estimator is None:
        from pose.estimator import PoseEstimator
        _pose_estimator = PoseEstimator()
    return _pose_estimator


def _get_classifier():
    global _exercise_classifier
    if _exercise_classifier is None:
        from classifier.exercise_classifier import ExerciseClassifier
        _exercise_classifier = ExerciseClassifier()
    return _exercise_classifier


def _get_rep_counter():
    global _rep_counter
    if _rep_counter is None:
        from counter.rep_counter import RepCounter
        _rep_counter = RepCounter()
    return _rep_counter


try:
    from camera.discovery import enumerate_cameras
    _CAMERA_DISCOVERY_AVAILABLE = True
except ImportError:
    _CAMERA_DISCOVERY_AVAILABLE = False
    def enumerate_cameras(*, refresh: bool = False) -> list:
        raise RuntimeError("OpenCV is not installed; camera discovery unavailable.")


def _is_partial_body(landmarks: list[dict]) -> bool:
    """Return True when lower-body landmarks (hip + knee) are not reliably visible."""
    if len(landmarks) < 27:
        return True
    hip_vis = max(
        landmarks[_LEFT_HIP].get("visibility", 0),
        landmarks[_RIGHT_HIP].get("visibility", 0),
    )
    knee_vis = max(
        landmarks[_LEFT_KNEE].get("visibility", 0),
        landmarks[_RIGHT_KNEE].get("visibility", 0),
    )
    return hip_vis < _VIS_THRESHOLD and knee_vis < _VIS_THRESHOLD


# ---------------------------------------------------------------------------
# Command handlers
# ---------------------------------------------------------------------------

def handle_ping(request: Request) -> Response:
    return make_success(request.request_id, {"message": "pong"})


def handle_list_cameras(request: Request) -> Response:
    try:
        refresh = bool(request.payload.get("refresh", False))
        devices = enumerate_cameras(refresh=refresh)
        return make_success(request.request_id, {"cameras": devices})
    except Exception as exc:
        return make_error(
            request_id=request.request_id,
            error_code="CAMERA_ENUMERATION_ERROR",
            error_message=str(exc),
        )


def handle_start_stream(request: Request) -> Response:
    """Open the camera directly with OpenCV for high-quality capture."""
    global _cv2_camera, _cv2_camera_id
    try:
        import cv2
    except ImportError:
        return make_error(request.request_id, "OPENCV_UNAVAILABLE", "cv2 not installed")

    cam_id = int(request.payload.get("camera_id", 0))

    if _cv2_camera is not None:
        _cv2_camera.release()
        _cv2_camera = None

    cap = cv2.VideoCapture(cam_id)
    if not cap.isOpened():
        return make_error(request.request_id, "CAMERA_OPEN_FAILED",
                          f"Could not open camera {cam_id}")

    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    cap.set(cv2.CAP_PROP_FPS, 30)

    _cv2_camera = cap
    _cv2_camera_id = cam_id

    # Pre-warm ML models on first call
    try:
        _get_pose_estimator()
        _get_classifier()
        _get_rep_counter()
    except Exception:
        pass

    return make_success(request.request_id, {"camera_id": cam_id, "status": "opened"})


def handle_get_result(request: Request) -> Response:
    """Capture one frame and run pose + exercise + rep-count detection.

    Returns:
        {
            "pose_detected": bool,
            "exercise": str,
            "confidence": float,
            "rep_count": int,
            "partial_body": bool,   # True when lower body is not visible
            "landmarks": [...],
            "frame": str            # base64 JPEG
        }
    """
    global _cv2_camera
    try:
        import cv2
    except ImportError:
        return make_error(request.request_id, "OPENCV_UNAVAILABLE", "cv2 not installed")

    if _cv2_camera is None or not _cv2_camera.isOpened():
        return make_error(request.request_id, "STREAM_NOT_STARTED",
                          "Call start_stream first")

    ret, bgr_frame = _cv2_camera.read()
    if not ret or bgr_frame is None:
        return make_error(request.request_id, "FRAME_READ_FAILED",
                          "Could not read frame from camera")

    _, buf = cv2.imencode('.jpg', bgr_frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
    frame_b64 = base64.b64encode(buf.tobytes()).decode('ascii')

    try:
        estimator = _get_pose_estimator()
        classifier = _get_classifier()
        rep_counter = _get_rep_counter()
    except Exception as exc:
        return make_error(request.request_id, "ML_UNAVAILABLE", str(exc))

    pose_result = estimator.estimate_pose(bgr_frame)

    if pose_result is None:
        return make_success(request.request_id, {
            "pose_detected": False,
            "landmarks": [],
            "exercise": "Unknown",
            "confidence": 0.0,
            "rep_count": rep_counter.rep_count,
            "partial_body": False,
            "frame": frame_b64,
        })

    landmarks = pose_result["landmarks"]
    world_landmarks = pose_result.get("world_landmarks")
    exercise, confidence = classifier.classify(landmarks, world_landmarks)

    # Update rep counter (uses shoulder-Y fallback when lower body not visible)
    rep_count = rep_counter.update(landmarks, exercise)

    partial_body = _is_partial_body(landmarks)

    return make_success(request.request_id, {
        "pose_detected": True,
        "landmarks": landmarks,
        "exercise": exercise,
        "confidence": confidence,
        "rep_count": rep_count,
        "partial_body": partial_body,
        "frame": frame_b64,
    })


def handle_reset_counter(request: Request) -> Response:
    """Reset the rep counter (call at the start of each new set)."""
    rep_counter = _get_rep_counter()
    rep_counter.reset()
    return make_success(request.request_id, {"rep_count": 0})


def handle_stop_stream(request: Request) -> Response:
    """Close the OpenCV camera."""
    global _cv2_camera
    if _cv2_camera is not None:
        _cv2_camera.release()
        _cv2_camera = None
    return make_success(request.request_id, {"status": "closed"})


def handle_process_frame(request: Request) -> Response:
    """Process a base64-encoded frame (fallback for browser-captured frames)."""
    try:
        frame_data_b64: str | None = request.payload.get("frame_data")
        if not frame_data_b64:
            return make_error(request.request_id, "MISSING_FRAME_DATA",
                              "'frame_data' is required")

        try:
            raw_bytes = base64.b64decode(frame_data_b64, validate=True)
        except Exception as exc:
            return make_error(request.request_id, "INVALID_FRAME_DATA",
                              f"base64 decode failed: {exc}")

        try:
            import cv2
        except ImportError:
            return make_error(request.request_id, "OPENCV_UNAVAILABLE",
                              "cv2 not installed")

        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr_frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr_frame is None:
            return make_error(request.request_id, "INVALID_FRAME_DATA",
                              "cv2.imdecode returned None")

        estimator = _get_pose_estimator()
        classifier = _get_classifier()
        rep_counter = _get_rep_counter()

        pose_result = estimator.estimate_pose(bgr_frame)
        if pose_result is None:
            return make_success(request.request_id, {
                "pose_detected": False,
                "landmarks": [],
                "exercise": "Unknown",
                "confidence": 0.0,
                "rep_count": rep_counter.rep_count,
                "partial_body": False,
            })

        landmarks = pose_result["landmarks"]
        world_landmarks = pose_result.get("world_landmarks")
        exercise, confidence = classifier.classify(landmarks, world_landmarks)
        rep_count = rep_counter.update(landmarks, exercise)
        partial_body = _is_partial_body(landmarks)

        return make_success(request.request_id, {
            "pose_detected": True,
            "landmarks": landmarks,
            "exercise": exercise,
            "confidence": confidence,
            "rep_count": rep_count,
            "partial_body": partial_body,
        })

    except Exception as exc:
        return make_error(request.request_id, "PROCESS_FRAME_ERROR", str(exc))


COMMAND_HANDLERS: dict = {
    "ping": handle_ping,
    "list_cameras": handle_list_cameras,
    "start_stream": handle_start_stream,
    "get_result": handle_get_result,
    "reset_counter": handle_reset_counter,
    "stop_stream": handle_stop_stream,
    "process_frame": handle_process_frame,
}


def handle_command(request: Request) -> Response:
    handler = COMMAND_HANDLERS.get(request.command)
    if handler is None:
        return make_error(request.request_id, "UNKNOWN_COMMAND",
                          f"Unknown command: {request.command}")
    return handler(request)


def main() -> None:
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            request = parse_request(line)
            response = handle_command(request)
        except Exception as exc:
            response = make_error("unknown", "PARSE_ERROR", str(exc))

        sys.stdout.write(serialize_response(response) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
