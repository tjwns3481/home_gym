"""Exercise classification using joint angle analysis.

Classifies barbell exercises from MediaPipe 33 pose landmarks into:
  - Bench Press
  - Squat
  - Deadlift
  - OHP (Overhead Press)
  - Unknown (when geometry is ambiguous or landmarks are missing)

Algorithm:
  Features are computed from 2D (x, y) landmark coordinates.  Each exercise
  has a set of discriminating conditions based on:

  1. Knee angles (hip–knee–ankle) – small angles indicate a squat.
  2. Torso inclination from vertical – derived from the hip→shoulder vector.
     0° = fully upright, 90° = fully horizontal (lying on bench).
  3. Wrist height relative to shoulders – arms overhead signals OHP.

  Decision rules (checked in priority order):

  OHP
    - Both wrists above shoulders (wrist_y < shoulder_y in image coords)
    - Torso inclination < 30° (upright)

  Squat
    - Average knee angle < 110° (deep bend)
    - Torso inclination < 45° (not leaning too far forward)

  Bench Press
    - Torso inclination > 65° (nearly horizontal; person is lying down)

  Deadlift
    - Torso inclination in [20°, 65°) (forward lean but not horizontal)
    - Average knee angle > 130° (knees only slightly bent)

Usage:
    from classifier.exercise_classifier import ExerciseClassifier, calculate_angle

    clf = ExerciseClassifier()
    name, confidence = clf.classify(landmarks)  # landmarks: list of 33 dicts
"""

from __future__ import annotations

import math

# ---------------------------------------------------------------------------
# MediaPipe landmark indices
# ---------------------------------------------------------------------------
LEFT_SHOULDER = 11
RIGHT_SHOULDER = 12
LEFT_ELBOW = 13
RIGHT_ELBOW = 14
LEFT_WRIST = 15
RIGHT_WRIST = 16
LEFT_HIP = 23
RIGHT_HIP = 24
LEFT_KNEE = 25
RIGHT_KNEE = 26
LEFT_ANKLE = 27
RIGHT_ANKLE = 28

_REQUIRED_LANDMARKS = 33

# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------


def calculate_angle(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
) -> float:
    """Compute the angle (in degrees) at point *b* formed by the ray b→a
    and the ray b→c.

    Args:
        a: (x, y) coordinates of the first point.
        b: (x, y) coordinates of the vertex point.
        c: (x, y) coordinates of the third point.

    Returns:
        Angle in degrees in the range [0, 180].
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


def _torso_inclination(
    hip: tuple[float, float],
    shoulder: tuple[float, float],
) -> float:
    """Return the angle (degrees) between the hip→shoulder vector and the
    upward vertical direction (0, -1) in image coordinates.

    0° means the torso is fully upright (shoulder directly above hip).
    90° means the torso is horizontal (shoulder at the same height as hip).

    Args:
        hip:      (x, y) of the hip landmark.
        shoulder: (x, y) of the shoulder landmark.

    Returns:
        Inclination angle in [0°, 90°]. Values above 90° indicate an
        inverted posture and are clamped.
    """
    dx = shoulder[0] - hip[0]
    dy = shoulder[1] - hip[1]  # negative when shoulder is above hip

    magnitude = math.sqrt(dx * dx + dy * dy)
    if magnitude == 0.0:
        return 0.0

    # Dot product with upward unit vector (0, -1)
    cos_angle = (-dy) / magnitude
    angle = math.degrees(math.acos(max(-1.0, min(1.0, cos_angle))))
    return float(min(90.0, angle))


def _xy(lm: dict) -> tuple[float, float]:
    """Extract (x, y) from a landmark dict."""
    return (lm["x"], lm["y"])


# ---------------------------------------------------------------------------
# Classifier
# ---------------------------------------------------------------------------


class ExerciseClassifier:
    """Rule-based exercise classifier using joint angle analysis.

    All classification logic is deterministic and does not require any
    trained model weights.  This makes it easy to unit-test with synthetic
    landmark coordinates and to run without GPU/ML library overhead.
    """

    # Confidence assigned when a rule set matches
    _MATCH_CONFIDENCE = 0.80

    def classify(self, landmarks: list[dict]) -> tuple[str, float]:
        """Classify an exercise from 33 pose landmarks.

        Args:
            landmarks: A list of exactly 33 dicts, each with keys
                ``x``, ``y``, ``z``, ``visibility`` (as returned by
                :class:`PoseEstimator`).

        Returns:
            A ``(exercise_name, confidence)`` tuple where *exercise_name*
            is one of ``"Bench Press"``, ``"Squat"``, ``"Deadlift"``,
            ``"OHP"``, or ``"Unknown"``, and *confidence* is a float in
            ``[0.0, 1.0]``.
        """
        if len(landmarks) != _REQUIRED_LANDMARKS:
            return ("Unknown", 0.0)

        try:
            return self._classify_landmarks(landmarks)
        except (KeyError, IndexError, ZeroDivisionError):
            return ("Unknown", 0.0)

    # ------------------------------------------------------------------
    # Internal classification logic
    # ------------------------------------------------------------------

    def _classify_landmarks(self, lms: list[dict]) -> tuple[str, float]:
        """Apply heuristic rules to determine exercise type."""

        # Extract key joint (x, y) positions
        l_shoulder = _xy(lms[LEFT_SHOULDER])
        r_shoulder = _xy(lms[RIGHT_SHOULDER])
        l_hip = _xy(lms[LEFT_HIP])
        r_hip = _xy(lms[RIGHT_HIP])
        l_knee = _xy(lms[LEFT_KNEE])
        r_knee = _xy(lms[RIGHT_KNEE])
        l_ankle = _xy(lms[LEFT_ANKLE])
        r_ankle = _xy(lms[RIGHT_ANKLE])
        l_wrist = _xy(lms[LEFT_WRIST])
        r_wrist = _xy(lms[RIGHT_WRIST])

        # Mid-points for bilateral averaging
        mid_shoulder = ((l_shoulder[0] + r_shoulder[0]) / 2.0,
                        (l_shoulder[1] + r_shoulder[1]) / 2.0)
        mid_hip = ((l_hip[0] + r_hip[0]) / 2.0,
                   (l_hip[1] + r_hip[1]) / 2.0)

        # --- Feature 1: Knee angles (hip–knee–ankle) ---
        l_knee_angle = calculate_angle(l_hip, l_knee, l_ankle)
        r_knee_angle = calculate_angle(r_hip, r_knee, r_ankle)
        avg_knee_angle = (l_knee_angle + r_knee_angle) / 2.0

        # --- Feature 2: Torso inclination from vertical ---
        # Use bilateral average of shoulder and hip midpoints
        l_incl = _torso_inclination(l_hip, l_shoulder)
        r_incl = _torso_inclination(r_hip, r_shoulder)
        torso_incl = (l_incl + r_incl) / 2.0

        # --- Feature 3: Wrists above shoulders? ---
        avg_wrist_y = (l_wrist[1] + r_wrist[1]) / 2.0
        avg_shoulder_y = mid_shoulder[1]
        wrists_overhead = avg_wrist_y < avg_shoulder_y

        # --- Feature 4: Vertical separation between shoulder and hip ---
        # Small difference → person is lying flat (bench press)
        # Large difference → person is upright (standing exercises)
        shoulder_hip_y_diff = abs(mid_hip[1] - mid_shoulder[1])

        # --- Decision tree (priority order) ---

        # Bench Press: very small shoulder–hip vertical separation (lying down).
        # Must be checked BEFORE OHP because a lying-down pressing motion
        # also puts wrists above shoulders.
        if shoulder_hip_y_diff < 0.2:
            return ("Bench Press", self._MATCH_CONFIDENCE)

        # OHP: wrists overhead + upright torso (inclination < 30°)
        if wrists_overhead and torso_incl < 30.0:
            return ("OHP", self._MATCH_CONFIDENCE)

        # Squat: deep knee bend + torso not excessively leaning forward
        if avg_knee_angle < 110.0 and torso_incl < 45.0:
            return ("Squat", self._MATCH_CONFIDENCE)

        # Deadlift: moderate forward lean + knees not deeply bent
        if 15.0 <= torso_incl <= 65.0 and avg_knee_angle > 130.0:
            return ("Deadlift", self._MATCH_CONFIDENCE)

        return ("Unknown", 0.0)
