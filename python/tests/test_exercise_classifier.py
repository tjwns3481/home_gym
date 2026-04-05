"""Tests for python/classifier/exercise_classifier.py - Exercise classification.

TDD Phase: RED -> GREEN -> REFACTOR
Run with: pytest python/tests/test_exercise_classifier.py

All tests use synthetic landmark coordinates so no ML libraries are required.

Note on EMA + hysteresis:
  The new classifier uses EMA smoothing and requires _MIN_SWITCH_FRAMES
  consecutive frames before a label switch is committed.  Exercise-specific
  tests call classify() multiple times with the same landmarks to let the
  state machine converge before asserting the result.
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


def _classify_stable(clf, landmarks, world_landmarks=None, n_frames: int = 10):
    """Feed the same landmarks n_frames times and return the last result.

    This allows the EMA + hysteresis state machine to converge before we
    assert on the output.
    """
    result = ("Unknown", 0.0)
    for _ in range(n_frames):
        result = clf.classify(landmarks, world_landmarks)
    return result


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
        """Three collinear points (straight line) give 180 degrees."""
        from classifier.exercise_classifier import calculate_angle
        a = (0.0, 0.0)
        b = (1.0, 0.0)
        c = (2.0, 0.0)
        angle = calculate_angle(a, b, c)
        assert abs(angle - 180.0) < 1e-3

    def test_right_angle_is_90_degrees(self):
        """An L-shaped arrangement yields 90 degrees."""
        from classifier.exercise_classifier import calculate_angle
        a = (0.0, 1.0)
        b = (0.0, 0.0)
        c = (1.0, 0.0)
        angle = calculate_angle(a, b, c)
        assert abs(angle - 90.0) < 1e-3

    def test_acute_angle(self):
        """A 45 degree arrangement is detected correctly."""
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

    def test_classify_accepts_world_landmarks_kwarg(self):
        """classify() accepts an optional world_landmarks parameter."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        # Should not raise when world_landmarks=None (default backward-compat)
        result = clf.classify(landmarks, world_landmarks=None)
        assert isinstance(result, tuple)

    def test_confidence_range_with_world_landmarks(self):
        """Confidence stays in [0.0, 1.0] when world_landmarks is passed."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        landmarks = _make_33_landmarks()
        world_landmarks = _make_33_landmarks(default_x=0.0, default_y=0.0, overrides={})
        _, confidence = clf.classify(landmarks, world_landmarks)
        assert 0.0 <= confidence <= 1.0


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
        # Knee angle: hip(0.45,0.5) - knee(0.3,0.7) - ankle(0.45,0.9) ~= 60 deg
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
        name, confidence = _classify_stable(clf, self._squat_landmarks())
        assert name == "Squat", f"Expected Squat, got {name}"

    def test_squat_confidence_above_threshold(self):
        """Squat classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = _classify_stable(clf, self._squat_landmarks())
        assert confidence > 0.5


class TestBenchPressClassification:
    """Classify landmarks that clearly represent a Bench Press."""

    def _bench_landmarks(self) -> list[dict]:
        """
        Bench Press geometry:
        - Torso horizontal: shoulder y ~= hip y (lying down)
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
        name, confidence = _classify_stable(clf, self._bench_landmarks())
        assert name == "Bench Press", f"Expected Bench Press, got {name}"

    def test_bench_press_confidence_above_threshold(self):
        """Bench Press classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = _classify_stable(clf, self._bench_landmarks())
        assert confidence > 0.5


class TestDeadliftClassification:
    """Classify landmarks that clearly represent a Deadlift."""

    def _deadlift_landmarks(self) -> list[dict]:
        """
        Deadlift geometry:
        - Hip hinge: hips bent significantly, torso leaning forward
        - Knees only slightly bent (> 140 deg)
        - Torso angled forward: shoulders clearly in front of hips horizontally
        - Arms hanging straight down, wrists near mid-shin
        """
        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)

        # Torso leaned forward: shoulders at x=0.35 (forward), hips at x=0.5
        lms[LEFT_SHOULDER] = _lm(0.35, 0.3)
        lms[RIGHT_SHOULDER] = _lm(0.4, 0.3)
        lms[LEFT_HIP] = _lm(0.48, 0.55)
        lms[RIGHT_HIP] = _lm(0.52, 0.55)

        # Knees pushed forward
        lms[LEFT_KNEE] = _lm(0.53, 0.72)
        lms[RIGHT_KNEE] = _lm(0.57, 0.72)
        lms[LEFT_ANKLE] = _lm(0.48, 0.92)
        lms[RIGHT_ANKLE] = _lm(0.52, 0.92)

        # Arms hanging, wrists below hips
        lms[LEFT_ELBOW] = _lm(0.43, 0.65)
        lms[RIGHT_ELBOW] = _lm(0.47, 0.65)
        lms[LEFT_WRIST] = _lm(0.44, 0.80)
        lms[RIGHT_WRIST] = _lm(0.48, 0.80)

        return lms

    def test_deadlift_is_classified_as_deadlift(self):
        """Deadlift landmark geometry is classified as 'Deadlift'."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        name, confidence = _classify_stable(clf, self._deadlift_landmarks())
        assert name == "Deadlift", f"Expected Deadlift, got {name}"

    def test_deadlift_confidence_above_threshold(self):
        """Deadlift classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = _classify_stable(clf, self._deadlift_landmarks())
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
        name, confidence = _classify_stable(clf, self._ohp_landmarks())
        assert name == "OHP", f"Expected OHP, got {name}"

    def test_ohp_confidence_above_threshold(self):
        """OHP classification returns confidence > 0.5."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        _, confidence = _classify_stable(clf, self._ohp_landmarks())
        assert confidence > 0.5


# ---------------------------------------------------------------------------
# New: world_landmarks API tests
# ---------------------------------------------------------------------------

class TestWorldLandmarksAPI:
    """Tests verifying that world_landmarks are used when provided."""

    def _make_world_landmarks_from_lms(self, lms: list[dict]) -> list[dict]:
        """Create a synthetic world_landmarks list with non-zero z values."""
        wlms = []
        for lm in lms:
            wlms.append({
                "x": lm["x"] - 0.5,   # hip-centred (rough)
                "y": lm["y"] - 0.5,
                "z": -0.05,            # non-zero so use_world triggers
                "visibility": lm["visibility"],
            })
        return wlms

    def test_classify_with_world_landmarks_returns_valid_output(self):
        """classify() with world_landmarks returns valid (name, conf) tuple."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        lms = _make_33_landmarks()
        wlms = self._make_world_landmarks_from_lms(lms)
        name, conf = clf.classify(lms, wlms)
        valid_names = {"Bench Press", "Squat", "Deadlift", "OHP", "Unknown"}
        assert name in valid_names
        assert 0.0 <= conf <= 1.0

    def test_classify_with_none_world_landmarks_still_works(self):
        """classify(landmarks, None) behaves same as classify(landmarks)."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf1 = ExerciseClassifier()
        clf2 = ExerciseClassifier()
        lms = _make_33_landmarks()
        name1, conf1 = _classify_stable(clf1, lms, world_landmarks=None)
        name2, conf2 = _classify_stable(clf2, lms)
        assert name1 == name2

    def test_bench_press_with_world_landmarks(self):
        """Bench press landmarks + world_landmarks still yields Bench Press."""
        from classifier.exercise_classifier import ExerciseClassifier

        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)
        lms[LEFT_SHOULDER] = _lm(0.35, 0.5)
        lms[RIGHT_SHOULDER] = _lm(0.65, 0.5)
        lms[LEFT_HIP] = _lm(0.35, 0.55)
        lms[RIGHT_HIP] = _lm(0.65, 0.55)
        lms[LEFT_WRIST] = _lm(0.4, 0.15)
        lms[RIGHT_WRIST] = _lm(0.6, 0.15)
        lms[LEFT_ELBOW] = _lm(0.2, 0.35)
        lms[RIGHT_ELBOW] = _lm(0.8, 0.35)
        lms[LEFT_KNEE] = _lm(0.35, 0.75)
        lms[RIGHT_KNEE] = _lm(0.65, 0.75)
        lms[LEFT_ANKLE] = _lm(0.35, 0.95)
        lms[RIGHT_ANKLE] = _lm(0.65, 0.95)

        wlms = self._make_world_landmarks_from_lms(lms)

        clf = ExerciseClassifier()
        name, conf = _classify_stable(clf, lms, wlms)
        assert name == "Bench Press", f"Expected Bench Press, got {name}"
        assert conf > 0.5


# ---------------------------------------------------------------------------
# New: partial body (upper-body-only) tests
# ---------------------------------------------------------------------------

class TestPartialBodyClassification:
    """Classifier handles frames where lower body is not visible."""

    def _upper_body_only_lms(self, base: list[dict]) -> list[dict]:
        """Mark all lower-body landmarks as low-visibility."""
        lower_indices = [LEFT_KNEE, RIGHT_KNEE, LEFT_ANKLE, RIGHT_ANKLE, 29, 30, 27, 28]
        for idx in lower_indices:
            lm = base[idx]
            base[idx] = _lm(lm["x"], lm["y"], lm.get("z", 0.0), visibility=0.1)
        return base

    def test_partial_body_returns_valid_name(self):
        """Upper-body-only landmarks yield a valid exercise name."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        lms = self._upper_body_only_lms(_make_33_landmarks())
        name, conf = clf.classify(lms)
        valid_names = {"Bench Press", "Squat", "Deadlift", "OHP", "Unknown"}
        assert name in valid_names

    def test_partial_body_confidence_in_range(self):
        """Upper-body-only classification confidence is in [0.0, 1.0]."""
        from classifier.exercise_classifier import ExerciseClassifier
        clf = ExerciseClassifier()
        lms = self._upper_body_only_lms(_make_33_landmarks())
        _, conf = clf.classify(lms)
        assert 0.0 <= conf <= 1.0

    def test_ohp_partial_body(self):
        """OHP can be detected from upper body only (wrists overhead)."""
        from classifier.exercise_classifier import ExerciseClassifier

        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)
        lms[LEFT_SHOULDER] = _lm(0.42, 0.4)
        lms[RIGHT_SHOULDER] = _lm(0.58, 0.4)
        lms[LEFT_HIP] = _lm(0.44, 0.65)
        lms[RIGHT_HIP] = _lm(0.56, 0.65)
        lms[LEFT_ELBOW] = _lm(0.35, 0.25)
        lms[RIGHT_ELBOW] = _lm(0.65, 0.25)
        lms[LEFT_WRIST] = _lm(0.38, 0.05)
        lms[RIGHT_WRIST] = _lm(0.62, 0.05)
        lms[NOSE] = _lm(0.5, 0.1)

        # Hide lower body
        for idx in [LEFT_KNEE, RIGHT_KNEE, LEFT_ANKLE, RIGHT_ANKLE]:
            lms[idx] = _lm(0.5, 0.9, visibility=0.1)

        clf = ExerciseClassifier()
        name, conf = _classify_stable(clf, lms)
        assert name == "OHP", f"Expected OHP (partial body), got {name}"
        assert conf > 0.5


# ---------------------------------------------------------------------------
# New: reset() tests
# ---------------------------------------------------------------------------

class TestClassifierReset:
    """reset() clears the EMA and hysteresis state."""

    def test_reset_after_stable_label(self):
        """After reset, the classifier starts from Unknown again."""
        from classifier.exercise_classifier import ExerciseClassifier

        lms = _make_33_landmarks(default_x=0.5, default_y=0.5)
        lms[LEFT_SHOULDER] = _lm(0.42, 0.4)
        lms[RIGHT_SHOULDER] = _lm(0.58, 0.4)
        lms[LEFT_HIP] = _lm(0.44, 0.65)
        lms[RIGHT_HIP] = _lm(0.56, 0.65)
        lms[LEFT_ELBOW] = _lm(0.35, 0.25)
        lms[RIGHT_ELBOW] = _lm(0.65, 0.25)
        lms[LEFT_WRIST] = _lm(0.38, 0.05)
        lms[RIGHT_WRIST] = _lm(0.62, 0.05)
        lms[LEFT_KNEE] = _lm(0.44, 0.78)
        lms[RIGHT_KNEE] = _lm(0.56, 0.78)
        lms[LEFT_ANKLE] = _lm(0.44, 0.93)
        lms[RIGHT_ANKLE] = _lm(0.56, 0.93)

        clf = ExerciseClassifier()
        # Converge to OHP
        _classify_stable(clf, lms)

        # Reset and check initial state
        clf.reset()
        name_after_reset, _ = clf.classify(lms)
        # After reset, first frame returns "Unknown" (smoothed_label starts Unknown)
        assert name_after_reset == "Unknown"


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
