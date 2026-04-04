"""Tests for python/classifier/exercise_classifier.py - Exercise classification.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_exercise_classifier.py

All tests use synthetic landmark coordinates so no ML libraries are required.
"""

import sys
import os
import math

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest


# ---------------------------------------------------------------------------
# Helpers: synthetic landmark builders
# ---------------------------------------------------------------------------

def _lm(x: float, y: float, z: float = 0.0, visibility: float = 0.99) -> dict:
    """Return a landmark dict as produced by PoseEstimator."""
    return {"x": x, "y": y, "z": z, "visibility": visibility}


def _make_33_landmarks(
    default_x: float = 0.5,
    default_y: float = 0.5,
    overrides: dict | None = None,
) -> list[dict]:
    """Build a 33-landmark list with optional per-index overrides."""
    lms = [_lm(default_x, default_y) for _ in range(33)]
    for idx, vals in (overrides or {}).items():
        lms[idx] = _lm(**vals)
    return lms


# MediaPipe landmark indices (subset used by the classifier)
# Ref: https://google.github.io/mediapipe/solutions/pose#pose-landmark-model
NOSE = 0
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


# ---------------------------------------------------------------------------
# calculate_angle helper
# ---------------------------------------------------------------------------

class TestCalculateAngle:
    """Unit tests for the standalone calculate_angle(a, b, c) function."""

    def test_straight_line_is_180_degrees(self):
        """Three collinear points (straight line) give 180°."""
        from classifier.exercise_classifier import calculate_angle
        a = (0.0, 0.0)
        b = (1.0, 0.0)
        c = (2.0, 0.0)
        angle = calculate_angle(a, b, c)
        assert abs(angle - 180.0) < 1e-3

    def test_right_angle_is_90_degrees(self):
        """An L-shaped arrangement yields 90°."""
        from classifier.exercise_classifier import calculate_angle
        a = (0.0, 1.0)
        b = (0.0, 0.0)
        c = (1.0, 0.0)
        angle = calculate_angle(a, b, c)
        assert abs(angle - 90.0) < 1e-3

    def test_acute_angle(self):
        """A 45° arrangement is detected correctly."""
        from classifier.exercise_classifier import calculate_angle
        a = (1.0, 0.0)
        b = (0.0, 0.0)
        c = (math.cos(math.radians(45)), math.sin(math.radians(45)))
        angle = calculate_angle(a, b, c)
        assert abs(angle - 45.0) < 0.1

    def test_returns_float(self):
        """calculate_angle always returns a float."""
        from classifier.exercise_classifier import calculate_angle
        angle = calculate_angle((0.0, 0.0), (1.0, 0.0), (2.0, 0.0))
        assert isinstance(angle, float)

    def test_angle_range_0_to_180(self):
        """calculate_angle output is in [0, 180]."""
        from classifier.exercise_classifier import calculate_angle
        a = (0.5, 0.2)
        b = (0.3, 0.8)
        c = (0.9, 0.6)
        angle = calculate_angle(a, b, c)
        assert 0.0 <= angle <= 180.0


# ---------------------------------------------------------------------------
# ExerciseClassifier construction
# ---------------------------------------------------------------------------

class TestExerciseClassifierInit:
    """ExerciseClassifier can be constructed."""

    def test_instantiation_succeeds(self):
        """ExerciseClassifier() constructs without error."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        assert clf is not None


# ---------------------------------------------------------------------------
# Output contract
# ---------------------------------------------------------------------------

class TestClassifierOutputContract:
    """classify() returns a (name, confidence) tuple with correct types."""

    def test_returns_tuple_of_two(self):
        """classify() returns a 2-element tuple."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        result = clf.classify(landmarks)
        assert isinstance(result, tuple)
        assert len(result) == 2

    def test_exercise_name_is_string(self):
        """First element of the tuple is a str."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        name, _ = clf.classify(landmarks)
        assert isinstance(name, str)

    def test_confidence_is_float(self):
        """Second element of the tuple is a float."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        _, confidence = clf.classify(landmarks)
        assert isinstance(confidence, float)

    def test_confidence_range(self):
        """Confidence is in [0.0, 1.0]."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        _, confidence = clf.classify(landmarks)
        assert 0.0 <= confidence <= 1.0

    def test_exercise_name_is_one_of_four_valid(self):
        """Returned exercise name is one of the four supported exercises."""
        valid_names = {"Bench Press", "Squat", "Deadlift", "OHP", "Unknown"}
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        name, _ = clf.classify(landmarks)
        assert name in valid_names

    def test_empty_landmarks_returns_unknown(self):
        """An empty landmark list returns 'Unknown' with 0.0 confidence."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify([])
        assert name == "Unknown"
        assert confidence == 0.0

    def test_wrong_landmark_count_returns_unknown(self):
        """A landmark list with != 33 entries returns 'Unknown'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify([_lm(0.5, 0.5)] * 10)
        assert name == "Unknown"
        assert confidence == 0.0


# ---------------------------------------------------------------------------
# Exercise-specific classification heuristics
# ---------------------------------------------------------------------------

class TestSquatClassification:
    """Classify landmarks that clearly represent a Squat."""

    def _squat_landmarks(self) -> list[dict]:
        """
        Squat geometry:
        - Knees deeply bent: knee angle < 90 degrees
        - Torso upright: shoulders roughly above hips vertically
        - Deep knee bend simulated by placing knee forward and up of ankle
        """
        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)

        # Upright torso: shoulders near top, hips in middle
        lms[LEFT_SHOULDER] = _lm(0.45, 0.2)
        lms[RIGHT_SHOULDER] = _lm(0.55, 0.2)
        lms[LEFT_HIP] = _lm(0.45, 0.5)
        lms[RIGHT_HIP] = _lm(0.55, 0.5)

        # Deep squat: knee pushed forward, ankle below
        # Knee angle: hip(0.45,0.5) - knee(0.3,0.7) - ankle(0.45,0.9) ≈ 60°
        lms[LEFT_KNEE] = _lm(0.3, 0.7)
        lms[RIGHT_KNEE] = _lm(0.7, 0.7)
        lms[LEFT_ANKLE] = _lm(0.45, 0.9)
        lms[RIGHT_ANKLE] = _lm(0.55, 0.9)

        # Arms at sides (not overhead)
        lms[LEFT_ELBOW] = _lm(0.3, 0.35)
        lms[RIGHT_ELBOW] = _lm(0.7, 0.35)
        lms[LEFT_WRIST] = _lm(0.25, 0.5)
        lms[RIGHT_WRIST] = _lm(0.75, 0.5)

        return lms

    def test_squat_is_classified_as_squat(self):
        """Deep-squat landmark geometry is classified as 'Squat'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify(self._squat_landmarks())
        assert name == "Squat", f"Expected Squat, got {name}"

    def test_squat_confidence_above_threshold(self):
        """Squat classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = clf.classify(self._squat_landmarks())
        assert confidence > 0.5


class TestBenchPressClassification:
    """Classify landmarks that clearly represent a Bench Press."""

    def _bench_landmarks(self) -> list[dict]:
        """
        Bench Press geometry:
        - Torso horizontal: shoulder y ≈ hip y (lying down)
        - Elbows at shoulder width, wrists above elbows (pressing up)
        - Elbow at approximately 90 degrees (mid-press or start)
        """
        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)

        # Horizontal torso (lying on bench): shoulder and hip at same y
        lms[LEFT_SHOULDER] = _lm(0.35, 0.5)
        lms[RIGHT_SHOULDER] = _lm(0.65, 0.5)
        lms[LEFT_HIP] = _lm(0.35, 0.55)
        lms[RIGHT_HIP] = _lm(0.65, 0.55)

        # Elbow bent, pressing motion: elbow above shoulder level (y smaller)
        lms[LEFT_ELBOW] = _lm(0.2, 0.35)
        lms[RIGHT_ELBOW] = _lm(0.8, 0.35)
        lms[LEFT_WRIST] = _lm(0.4, 0.15)
        lms[RIGHT_WRIST] = _lm(0.6, 0.15)

        # Knees: not deeply bent (lying down, legs extended)
        lms[LEFT_KNEE] = _lm(0.35, 0.75)
        lms[RIGHT_KNEE] = _lm(0.65, 0.75)
        lms[LEFT_ANKLE] = _lm(0.35, 0.95)
        lms[RIGHT_ANKLE] = _lm(0.65, 0.95)

        return lms

    def test_bench_press_is_classified_as_bench(self):
        """Bench press landmark geometry is classified as 'Bench Press'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify(self._bench_landmarks())
        assert name == "Bench Press", f"Expected Bench Press, got {name}"

    def test_bench_press_confidence_above_threshold(self):
        """Bench Press classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = clf.classify(self._bench_landmarks())
        assert confidence > 0.5


class TestDeadliftClassification:
    """Classify landmarks that clearly represent a Deadlift."""

    def _deadlift_landmarks(self) -> list[dict]:
        """
        Deadlift geometry:
        - Hip hinge: hips bent significantly, torso leaning forward
        - Knees only slightly bent (> 140°)
        - Torso angled forward: shoulders clearly in front of hips horizontally
        - Arms hanging straight down, wrists near mid-shin

        The hip hinge is modelled by placing the knees forward of the hips
        (higher x) so the shoulder–hip–knee angle is clearly < 130°.
        """
        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)

        # Torso leaned forward: shoulders at x=0.35 (forward), hips at x=0.5
        # (y axis: shoulders high at 0.3, hips at 0.55)
        lms[LEFT_SHOULDER] = _lm(0.35, 0.3)
        lms[RIGHT_SHOULDER] = _lm(0.4, 0.3)
        lms[LEFT_HIP] = _lm(0.48, 0.55)
        lms[RIGHT_HIP] = _lm(0.52, 0.55)

        # Knees pushed forward to create hip angle: knee_x > hip_x
        # shoulder(0.35,0.3) - hip(0.48,0.55) - knee(0.55,0.72)
        # hip angle ≈ angle at (0.48,0.55) formed by vectors to (0.35,0.3) and (0.55,0.72)
        lms[LEFT_KNEE] = _lm(0.53, 0.72)
        lms[RIGHT_KNEE] = _lm(0.57, 0.72)
        lms[LEFT_ANKLE] = _lm(0.48, 0.92)
        lms[RIGHT_ANKLE] = _lm(0.52, 0.92)

        # Arms hanging, wrists in front of knees
        lms[LEFT_ELBOW] = _lm(0.43, 0.65)
        lms[RIGHT_ELBOW] = _lm(0.47, 0.65)
        lms[LEFT_WRIST] = _lm(0.44, 0.80)
        lms[RIGHT_WRIST] = _lm(0.48, 0.80)

        return lms

    def test_deadlift_is_classified_as_deadlift(self):
        """Deadlift landmark geometry is classified as 'Deadlift'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify(self._deadlift_landmarks())
        assert name == "Deadlift", f"Expected Deadlift, got {name}"

    def test_deadlift_confidence_above_threshold(self):
        """Deadlift classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = clf.classify(self._deadlift_landmarks())
        assert confidence > 0.5


class TestOHPClassification:
    """Classify landmarks that clearly represent an Overhead Press (OHP)."""

    def _ohp_landmarks(self) -> list[dict]:
        """
        OHP geometry:
        - Arms overhead: wrists above shoulders (wrist y < shoulder y)
        - Upright torso: shoulder y much less than hip y
        - Elbows raised above shoulder height
        """
        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)

        # Upright torso
        lms[LEFT_SHOULDER] = _lm(0.42, 0.4)
        lms[RIGHT_SHOULDER] = _lm(0.58, 0.4)
        lms[LEFT_HIP] = _lm(0.44, 0.65)
        lms[RIGHT_HIP] = _lm(0.56, 0.65)

        # Arms overhead: elbows and wrists above shoulders
        lms[LEFT_ELBOW] = _lm(0.35, 0.25)
        lms[RIGHT_ELBOW] = _lm(0.65, 0.25)
        lms[LEFT_WRIST] = _lm(0.38, 0.05)
        lms[RIGHT_WRIST] = _lm(0.62, 0.05)

        # Standing position: knees not deeply bent
        lms[LEFT_KNEE] = _lm(0.44, 0.78)
        lms[RIGHT_KNEE] = _lm(0.56, 0.78)
        lms[LEFT_ANKLE] = _lm(0.44, 0.93)
        lms[RIGHT_ANKLE] = _lm(0.56, 0.93)

        return lms

    def test_ohp_is_classified_as_ohp(self):
        """OHP landmark geometry is classified as 'OHP'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = clf.classify(self._ohp_landmarks())
        assert name == "OHP", f"Expected OHP, got {name}"

    def test_ohp_confidence_above_threshold(self):
        """OHP classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = clf.classify(self._ohp_landmarks())
        assert confidence > 0.5


# ---------------------------------------------------------------------------
# process_frame command integration
# ---------------------------------------------------------------------------

class TestProcessFrameIntegration:
    """Tests for the process_frame command handler in ml_pipeline."""

    def setup_method(self):
        from ml_pipeline import handle_command
        from protocol import Request
        self.handle_command = handle_command
        self.Request = Request

    def _make_request(self, payload: dict) -> object:
        return self.Request(
            request_id="req-frame-001",
            command="process_frame",
            timestamp=1700000100000,
            payload=payload,
        )

    def test_process_frame_missing_frame_data_returns_error(self):
        """process_frame without frame_data in payload returns error."""
        response = self.handle_command(self._make_request({}))
        assert response.status == "error"

    def test_process_frame_invalid_base64_returns_error(self):
        """process_frame with invalid base64 frame_data returns error."""
        response = self.handle_command(
            self._make_request({"frame_data": "not-valid-base64!!!"})
        )
        assert response.status == "error"

    def test_process_frame_is_registered_in_command_handlers(self):
        """The 'process_frame' command is registered in COMMAND_HANDLERS."""
        from ml_pipeline import COMMAND_HANDLERS
        assert "process_frame" in COMMAND_HANDLERS
