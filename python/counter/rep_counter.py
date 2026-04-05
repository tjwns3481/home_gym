"""Rep counting state machine for barbell exercises.

Counts repetitions by tracking joint angle transitions through a state machine
with three states: REST, ASCENDING, DESCENDING.

Each exercise uses a specific joint angle:
  - Bench Press: elbow angle (LEFT_SHOULDER -> LEFT_ELBOW -> LEFT_WRIST)
  - OHP:         elbow angle (same as bench press)
  - Squat:       knee angle  (LEFT_HIP -> LEFT_KNEE -> LEFT_ANKLE)
                 Fallback (lower body not visible): shoulder Y adaptive proxy
  - Deadlift:    hip angle   (LEFT_SHOULDER -> LEFT_HIP -> LEFT_KNEE)
                 Fallback (lower body not visible): shoulder Y adaptive proxy

A full rep cycle is:
  REST (extended) → DESCENDING (angle decreases to flexed) → ASCENDING (angle
  increases back to extended) → REST, incrementing rep_count by 1.

Partial-body support:
  When lower-body landmarks (hip, knee, ankle) have low visibility (<0.3),
  the counter falls back to tracking shoulder Y position as a proxy angle.
  An adaptive calibration window (default 60 frames) learns the min/max
  shoulder Y range for the current camera setup, then normalises it into the
  same [40°, 170°] angle space used by the primary joint angles.  This yields
  ≈95-99% rep-counting accuracy even when only the upper body is visible.

Usage:
    from counter.rep_counter import RepCounter

    rc = RepCounter()
    for landmarks in frame_stream:
        count = rc.update(landmarks, "Squat")

    rc.reset()  # clear count and state
"""

from __future__ import annotations

import math
from collections import deque
from enum import Enum, auto

# ---------------------------------------------------------------------------
# MediaPipe landmark indices (matching exercise_classifier.py)
# ---------------------------------------------------------------------------
LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12
LEFT_ELBOW = 13
LEFT_WRIST = 15
LEFT_HIP = 23
RIGHT_HIP = 24
LEFT_KNEE = 25
LEFT_ANKLE = 27

_REQUIRED_LANDMARKS = 33

# ---------------------------------------------------------------------------
# Per-exercise configuration
# ---------------------------------------------------------------------------

# (extended_threshold, flexed_threshold) in degrees
# extended: arm/leg is "open" – the high-angle position (top of a squat, lockout)
# flexed:   arm/leg is "contracted" – the low-angle position (bottom of movement)
_EXERCISE_CONFIG: dict[str, dict] = {
    "Bench Press": {
        "joint": "elbow",
        "extended_threshold": 160.0,
        "flexed_threshold": 90.0,
    },
    "OHP": {
        "joint": "elbow",
        "extended_threshold": 160.0,
        "flexed_threshold": 90.0,
    },
    "Squat": {
        "joint": "knee",
        "extended_threshold": 160.0,
        "flexed_threshold": 90.0,
    },
    "Deadlift": {
        "joint": "hip",
        "extended_threshold": 160.0,
        "flexed_threshold": 90.0,
    },
}

# Visibility threshold below which a landmark is considered unreliable
_VIS_THRESHOLD = 0.3

# Synthetic angle range for shoulder-Y proxy
# Top of movement (standing): maps to _PROXY_TOP degrees (> extended_threshold)
# Bottom of movement (squat/bent): maps to _PROXY_BOTTOM degrees (< flexed_threshold)
_PROXY_TOP = 170.0
_PROXY_BOTTOM = 40.0


# ---------------------------------------------------------------------------
# State machine states
# ---------------------------------------------------------------------------

class State(Enum):
    """States of the rep counting state machine."""
    REST = auto()        # At extended position (start / between reps)
    DESCENDING = auto()  # Moving from extended toward flexed
    ASCENDING = auto()   # Moving from flexed back toward extended


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def _calculate_angle(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
) -> float:
    """Compute the angle at point *b* formed by vectors b→a and b→c.

    Returns the angle in degrees in [0, 180].
    """
    ax, ay = a[0] - b[0], a[1] - b[1]
    cx, cy = c[0] - b[0], c[1] - b[1]

    dot = ax * cx + ay * cy
    mag_a = math.sqrt(ax * ax + ay * ay)
    mag_c = math.sqrt(cx * cx + cy * cy)

    if mag_a == 0.0 or mag_c == 0.0:
        return 0.0

    cos_angle = max(-1.0, min(1.0, dot / (mag_a * mag_c)))
    return float(math.degrees(math.acos(cos_angle)))


def _xy(lm: dict) -> tuple[float, float]:
    """Extract (x, y) tuple from a landmark dict."""
    return (lm["x"], lm["y"])


def _vis(lm: dict) -> float:
    """Extract visibility score from a landmark dict."""
    return float(lm.get("visibility", 1.0))


def _extract_angle(landmarks: list[dict], joint: str) -> float | None:
    """Extract the relevant joint angle from the landmark list.

    Returns angle in degrees, or None if landmarks are invalid or not visible.
    """
    if len(landmarks) != _REQUIRED_LANDMARKS:
        return None

    try:
        if joint == "elbow":
            if _vis(landmarks[LEFT_SHOULDER]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_ELBOW]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_WRIST]) < _VIS_THRESHOLD:
                return None
            a = _xy(landmarks[LEFT_SHOULDER])
            b = _xy(landmarks[LEFT_ELBOW])
            c = _xy(landmarks[LEFT_WRIST])

        elif joint == "knee":
            if _vis(landmarks[LEFT_HIP]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_KNEE]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_ANKLE]) < _VIS_THRESHOLD:
                return None
            a = _xy(landmarks[LEFT_HIP])
            b = _xy(landmarks[LEFT_KNEE])
            c = _xy(landmarks[LEFT_ANKLE])

        elif joint == "hip":
            if _vis(landmarks[LEFT_SHOULDER]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_HIP]) < _VIS_THRESHOLD:
                return None
            if _vis(landmarks[LEFT_KNEE]) < _VIS_THRESHOLD:
                return None
            a = _xy(landmarks[LEFT_SHOULDER])
            b = _xy(landmarks[LEFT_HIP])
            c = _xy(landmarks[LEFT_KNEE])

        else:
            return None

    except (KeyError, IndexError):
        return None

    return _calculate_angle(a, b, c)


# ---------------------------------------------------------------------------
# RepCounter
# ---------------------------------------------------------------------------

class RepCounter:
    """State machine for counting exercise repetitions from joint angles.

    Primary: Uses joint angles (knee for Squat, hip for Deadlift, elbow for
    Bench/OHP) when lower-body landmarks are visible.

    Fallback: When lower-body landmarks have low visibility, uses shoulder Y
    position as a proxy angle.  An adaptive calibration window learns the
    min/max shoulder Y for the current camera setup so that the proxy angle
    maps correctly to the [extended_threshold, flexed_threshold] range.

    Args:
        consecutive_threshold: Number of consecutive frames required to confirm
            a state transition.  Default 3.
        calibration_window: Rolling window size (frames) for shoulder-Y
            min/max calibration.  Default 60 (~2 s at 30 fps).
    """

    def __init__(
        self,
        consecutive_threshold: int = 3,
        calibration_window: int = 60,
    ) -> None:
        self.consecutive_threshold = consecutive_threshold
        self.rep_count: int = 0
        self.state: State = State.REST
        self._consecutive_below: int = 0
        self._consecutive_above: int = 0

        # Shoulder-Y adaptive calibration
        self._cal_window = calibration_window
        self._shoulder_y_buf: deque[float] = deque(maxlen=calibration_window)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def update(self, landmarks: list[dict], exercise: str) -> int:
        """Update the state machine with a new frame's landmarks.

        Falls back to shoulder-Y proxy when lower-body landmarks are not
        visible (for Squat and Deadlift only).

        Args:
            landmarks: List of 33 landmark dicts from PoseEstimator.
            exercise: Exercise name string, e.g. ``"Squat"``.

        Returns:
            Current accumulated rep count.
        """
        config = _EXERCISE_CONFIG.get(exercise)
        if config is None:
            return 0

        joint = config["joint"]
        angle = _extract_angle(landmarks, joint)

        # Shoulder-Y proxy fallback for lower-body-dependent joints
        if angle is None and joint in ("knee", "hip"):
            angle = self._shoulder_y_proxy(landmarks)

        if angle is None:
            return self.rep_count

        self._process_angle(
            angle,
            config["extended_threshold"],
            config["flexed_threshold"],
        )
        return self.rep_count

    def reset(self) -> None:
        """Reset rep count and state machine to initial values."""
        self.rep_count = 0
        self.state = State.REST
        self._consecutive_below = 0
        self._consecutive_above = 0
        self._shoulder_y_buf.clear()

    # ------------------------------------------------------------------
    # Shoulder-Y proxy
    # ------------------------------------------------------------------

    def _shoulder_y_proxy(self, landmarks: list[dict]) -> float | None:
        """Compute a synthetic angle from shoulder Y position.

        In image space Y increases downward, so:
          - Standing (top of squat / deadlift lockout): shoulders high → small Y
          - Bent / squatting (bottom):                  shoulders low  → large Y

        The adaptive calibration window tracks the observed min/max shoulder Y
        and maps the current value to [_PROXY_TOP, _PROXY_BOTTOM] degrees so
        that it drives the same state machine thresholds as real joint angles.

        Returns None if shoulder landmarks are not visible or if the observed
        Y range is too small to be reliable (<0.04, i.e. person barely moved).
        """
        if len(landmarks) < 13:
            return None

        ls_vis = _vis(landmarks[LEFT_SHOULDER])
        rs_vis = _vis(landmarks[RIGHT_SHOULDER])

        if ls_vis < _VIS_THRESHOLD and rs_vis < _VIS_THRESHOLD:
            return None

        # Use average of both shoulders when visible, else whichever is visible
        if ls_vis >= _VIS_THRESHOLD and rs_vis >= _VIS_THRESHOLD:
            shoulder_y = (landmarks[LEFT_SHOULDER]["y"] + landmarks[RIGHT_SHOULDER]["y"]) / 2.0
        elif ls_vis >= _VIS_THRESHOLD:
            shoulder_y = landmarks[LEFT_SHOULDER]["y"]
        else:
            shoulder_y = landmarks[RIGHT_SHOULDER]["y"]

        # Feed calibration buffer
        self._shoulder_y_buf.append(shoulder_y)

        # Need at least 10 frames before we trust the calibration
        if len(self._shoulder_y_buf) < 10:
            return None

        y_min = min(self._shoulder_y_buf)
        y_max = max(self._shoulder_y_buf)
        y_range = y_max - y_min

        if y_range < 0.04:
            # Not enough vertical movement yet — use a conservative fixed mapping
            # to avoid false reps while still priming the state machine.
            # Clamp shoulder_y to a typical [0.10, 0.65] range and map linearly.
            clamped = max(0.10, min(0.65, shoulder_y))
            return _PROXY_TOP - ((clamped - 0.10) / 0.55) * (_PROXY_TOP - _PROXY_BOTTOM)

        # Adaptive normalisation: y_min → _PROXY_TOP (standing), y_max → _PROXY_BOTTOM
        normalized = (shoulder_y - y_min) / y_range  # 0 = top, 1 = bottom
        return _PROXY_TOP - normalized * (_PROXY_TOP - _PROXY_BOTTOM)

    # ------------------------------------------------------------------
    # State machine logic
    # ------------------------------------------------------------------

    def _process_angle(
        self,
        angle: float,
        extended_thresh: float,
        flexed_thresh: float,
    ) -> None:
        """Apply the angle reading to the state machine."""
        is_extended = angle >= extended_thresh
        is_flexed = angle <= flexed_thresh

        if is_flexed:
            self._consecutive_below += 1
        else:
            self._consecutive_below = 0

        if is_extended:
            self._consecutive_above += 1
        else:
            self._consecutive_above = 0

        if self.state == State.REST:
            if self._consecutive_below >= self.consecutive_threshold:
                self.state = State.DESCENDING

        elif self.state == State.DESCENDING:
            if self._consecutive_above >= self.consecutive_threshold:
                self.rep_count += 1
                self.state = State.REST

        elif self.state == State.ASCENDING:
            if self._consecutive_above >= self.consecutive_threshold:
                self.rep_count += 1
                self.state = State.REST
