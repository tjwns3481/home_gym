"""Rep counting state machine for barbell exercises.

Counts repetitions by tracking joint angle transitions through a state machine
with three states: REST, ASCENDING, DESCENDING.

Each exercise uses a specific joint angle:
  - Bench Press: elbow angle (LEFT_SHOULDER -> LEFT_ELBOW -> LEFT_WRIST)
  - OHP:         elbow angle (same as bench press)
  - Squat:       knee angle  (LEFT_HIP -> LEFT_KNEE -> LEFT_ANKLE)
  - Deadlift:    hip angle   (LEFT_SHOULDER -> LEFT_HIP -> LEFT_KNEE)

A full rep cycle is:
  REST (extended) → DESCENDING (angle decreases to flexed) → ASCENDING (angle
  increases back to extended) → REST, incrementing rep_count by 1.

Noise filtering is achieved by requiring an angle to cross a threshold for
``consecutive_threshold`` consecutive frames before a state transition occurs.

Usage:
    from counter.rep_counter import RepCounter

    rc = RepCounter()
    for landmarks in frame_stream:
        count = rc.update(landmarks, "Squat")

    rc.reset()  # clear count and state
"""

from __future__ import annotations

import math
from enum import Enum, auto

# ---------------------------------------------------------------------------
# MediaPipe landmark indices (matching exercise_classifier.py)
# ---------------------------------------------------------------------------
LEFT_SHOULDER = 11
LEFT_ELBOW = 13
LEFT_WRIST = 15
LEFT_HIP = 23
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


def _extract_angle(landmarks: list[dict], joint: str) -> float | None:
    """Extract the relevant joint angle from the landmark list.

    Args:
        landmarks: List of 33 landmark dicts (x, y, z, visibility).
        joint: One of ``"elbow"``, ``"knee"``, ``"hip"``.

    Returns:
        Angle in degrees, or ``None`` if landmarks are invalid.
    """
    if len(landmarks) != _REQUIRED_LANDMARKS:
        return None

    try:
        if joint == "elbow":
            # LEFT_SHOULDER → LEFT_ELBOW → LEFT_WRIST
            a = _xy(landmarks[LEFT_SHOULDER])
            b = _xy(landmarks[LEFT_ELBOW])
            c = _xy(landmarks[LEFT_WRIST])
        elif joint == "knee":
            # LEFT_HIP → LEFT_KNEE → LEFT_ANKLE
            a = _xy(landmarks[LEFT_HIP])
            b = _xy(landmarks[LEFT_KNEE])
            c = _xy(landmarks[LEFT_ANKLE])
        elif joint == "hip":
            # LEFT_SHOULDER → LEFT_HIP → LEFT_KNEE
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

    The counter tracks a single angle through a 3-state machine:
      REST → DESCENDING → ASCENDING → REST  (= 1 rep completed)

    Noise filtering is applied by requiring an angle to stay on the far side
    of a threshold for ``consecutive_threshold`` consecutive frames before the
    state changes.

    Args:
        consecutive_threshold: Number of consecutive frames an angle must
            satisfy a threshold before a state transition is accepted.
            Default is 3, which filters single-frame noise while remaining
            responsive to real movement.
    """

    def __init__(self, consecutive_threshold: int = 3) -> None:
        self.consecutive_threshold = consecutive_threshold
        self.rep_count: int = 0
        self.state: State = State.REST
        # Consecutive-frame counter for the current candidate transition
        self._consecutive_below: int = 0  # frames angle < flexed_threshold
        self._consecutive_above: int = 0  # frames angle > extended_threshold

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def update(self, landmarks: list[dict], exercise: str) -> int:
        """Update the state machine with a new frame's landmarks.

        Args:
            landmarks: List of 33 landmark dicts from PoseEstimator. An empty
                list or list with wrong length is silently ignored.
            exercise: Exercise name string, e.g. ``"Squat"``, ``"Bench Press"``.
                Unknown exercise names result in no state change and return 0.

        Returns:
            Current accumulated rep count as an ``int``.
        """
        config = _EXERCISE_CONFIG.get(exercise)
        if config is None:
            return 0

        angle = _extract_angle(landmarks, config["joint"])
        if angle is None:
            return self.rep_count

        extended_thresh: float = config["extended_threshold"]
        flexed_thresh: float = config["flexed_threshold"]

        self._process_angle(angle, extended_thresh, flexed_thresh)
        return self.rep_count

    def reset(self) -> None:
        """Reset rep count and state machine to initial values."""
        self.rep_count = 0
        self.state = State.REST
        self._consecutive_below = 0
        self._consecutive_above = 0

    # ------------------------------------------------------------------
    # State machine logic
    # ------------------------------------------------------------------

    def _process_angle(
        self,
        angle: float,
        extended_thresh: float,
        flexed_thresh: float,
    ) -> None:
        """Apply the angle reading to the state machine.

        Transitions:
          REST + angle crosses flexed threshold (N consecutive frames)
            → DESCENDING
          DESCENDING + angle crosses extended threshold (N consecutive frames)
            → REST  (but only after passing through ASCENDING)
          Actually the sequence is:
            REST → (below flexed threshold) → DESCENDING
            DESCENDING → (above extended threshold) → ASCENDING (rep counted)
            ASCENDING → (stays above extended) → REST

        Simplified 3-state machine:
          REST:        angle >= extended_thresh (top of movement)
                       When angle drops below flexed_thresh × N frames → DESCENDING
          DESCENDING:  angle < flexed_thresh (bottom of movement)
                       When angle rises above extended_thresh × N frames → rep++ then REST
          ASCENDING:   intermediate; treated as part of the return stroke
                       (merged into DESCENDING → REST transition for simplicity)
        """
        is_extended = angle >= extended_thresh
        is_flexed = angle <= flexed_thresh

        # Update consecutive counters
        if is_flexed:
            self._consecutive_below += 1
        else:
            self._consecutive_below = 0

        if is_extended:
            self._consecutive_above += 1
        else:
            self._consecutive_above = 0

        # State transitions
        if self.state == State.REST:
            # Waiting for movement to start (angle drops below flexed threshold)
            if self._consecutive_below >= self.consecutive_threshold:
                self.state = State.DESCENDING

        elif self.state == State.DESCENDING:
            # At the bottom, waiting to return to extended (completes a rep)
            if self._consecutive_above >= self.consecutive_threshold:
                self.rep_count += 1
                self.state = State.REST

        elif self.state == State.ASCENDING:
            # ASCENDING is an alias for DESCENDING in this simplified machine
            # (kept for enum completeness; transitions handled via DESCENDING)
            if self._consecutive_above >= self.consecutive_threshold:
                self.rep_count += 1
                self.state = State.REST
