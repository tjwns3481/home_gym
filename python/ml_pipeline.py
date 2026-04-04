"""HomeLift ML Pipeline - Python Sidecar Entry Point

Communicates with Tauri via stdin/stdout JSON protocol.
Each line on stdin is a JSON request, each line on stdout is a JSON response.

Usage (Tauri sidecar):
  The process is spawned by Tauri and communicates exclusively via
  stdin (requests) and stdout (responses). stderr is reserved for
  diagnostic logging only and is NOT part of the protocol.
"""

import sys
import base64

import numpy as np
from protocol import Request, Response, make_success, make_error, parse_request, serialize_response

# Camera discovery uses OpenCV which may not be installed in all environments.
# Import lazily so that test environments without OpenCV can still import this
# module for testing the other command handlers.
try:
    from camera.discovery import enumerate_cameras
    _CAMERA_DISCOVERY_AVAILABLE = True
except ImportError:
    _CAMERA_DISCOVERY_AVAILABLE = False

    def enumerate_cameras(*, refresh: bool = False) -> list:  # type: ignore[misc]
        raise RuntimeError("OpenCV is not installed; camera discovery unavailable.")


# ---------------------------------------------------------------------------
# Command handlers
# ---------------------------------------------------------------------------

def handle_ping(request: Request) -> Response:
    """Health-check command. Returns {"message": "pong"}."""
    return make_success(request.request_id, {"message": "pong"})


def handle_list_cameras(request: Request) -> Response:
    """List available camera devices via OpenCV device enumeration.

    Payload (optional):
        refresh (bool): When true, discard the cached device list and
                        re-probe. Defaults to false. Pass true on
                        Settings-screen entry so the list stays current.

    Returns:
        {"cameras": [{"id": "0", "name": "Camera 0", "resolution": "640x480"}, ...]}
    """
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


def handle_process_frame(request: Request) -> Response:
    """Process a single video frame through pose estimation and classification.

    Payload (required):
        frame_data (str): Base64-encoded JPEG or PNG image bytes.

    Payload (optional):
        width (int):  Frame width hint (ignored if frame is already encoded).
        height (int): Frame height hint.

    Returns on success:
        {
            "pose_detected": bool,
            "landmarks": [...],   # 33 landmark dicts (omitted when no pose)
            "exercise": str,      # exercise name or "Unknown"
            "confidence": float
        }
    """
    try:
        frame_data_b64: str | None = request.payload.get("frame_data")
        if not frame_data_b64:
            return make_error(
                request_id=request.request_id,
                error_code="MISSING_FRAME_DATA",
                error_message="'frame_data' is required in the payload.",
            )

        # Decode base64 → raw bytes → numpy array → BGR image
        try:
            raw_bytes = base64.b64decode(frame_data_b64, validate=True)
        except Exception as exc:
            return make_error(
                request_id=request.request_id,
                error_code="INVALID_FRAME_DATA",
                error_message=f"base64 decode failed: {exc}",
            )

        # Use OpenCV to decode the image bytes into a numpy array
        try:
            import cv2  # noqa: PLC0415 - deferred import avoids hard dep in tests
        except ImportError:
            return make_error(
                request_id=request.request_id,
                error_code="OPENCV_UNAVAILABLE",
                error_message="OpenCV (cv2) is not installed.",
            )

        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr_frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr_frame is None:
            return make_error(
                request_id=request.request_id,
                error_code="INVALID_FRAME_DATA",
                error_message="cv2.imdecode returned None; image bytes are invalid.",
            )

        # Lazy import pose + classifier to keep startup fast and allow tests
        # to run without real ML libraries
        try:
            from pose.estimator import PoseEstimator  # noqa: PLC0415
            from classifier.exercise_classifier import ExerciseClassifier  # noqa: PLC0415
        except ImportError as exc:
            return make_error(
                request_id=request.request_id,
                error_code="ML_UNAVAILABLE",
                error_message=f"ML dependencies are not installed: {exc}",
            )

        estimator = PoseEstimator()
        classifier = ExerciseClassifier()

        pose_result = estimator.estimate_pose(bgr_frame)

        if pose_result is None:
            return make_success(
                request.request_id,
                {
                    "pose_detected": False,
                    "landmarks": [],
                    "exercise": "Unknown",
                    "confidence": 0.0,
                },
            )

        exercise, confidence = classifier.classify(pose_result["landmarks"])
        return make_success(
            request.request_id,
            {
                "pose_detected": True,
                "landmarks": pose_result["landmarks"],
                "exercise": exercise,
                "confidence": confidence,
            },
        )

    except Exception as exc:
        return make_error(
            request_id=request.request_id,
            error_code="PROCESS_FRAME_ERROR",
            error_message=str(exc),
        )


# Command registry - maps command name → handler function
COMMAND_HANDLERS: dict = {
    "ping": handle_ping,
    "list_cameras": handle_list_cameras,
    "process_frame": handle_process_frame,
    # Handlers to be added in future phases:
    # "init_camera": handle_init_camera,
    # "close_camera": handle_close_camera,
}


def handle_command(request: Request) -> Response:
    """Route a request to the appropriate handler."""
    handler = COMMAND_HANDLERS.get(request.command)
    if handler is None:
        return make_error(
            request_id=request.request_id,
            error_code="UNKNOWN_COMMAND",
            error_message=f"Unknown command: {request.command}",
        )
    return handler(request)


# ---------------------------------------------------------------------------
# Main loop
# ---------------------------------------------------------------------------

def main() -> None:
    """Read JSON lines from stdin, write JSON lines to stdout."""
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue

        try:
            request = parse_request(line)
            response = handle_command(request)
        except Exception as exc:
            response = make_error(
                request_id="unknown",
                error_code="PARSE_ERROR",
                error_message=str(exc),
            )

        sys.stdout.write(serialize_response(response) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
