"""Tests for python/counter/rep_counter.py - Rep counting state machine.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_rep_counter.py

All tests use synthetic landmark coordinates so no ML libraries are required.
Joint angle full cycle detection per exercise type.
"""

from __future__ import annotations

import sys
import os
import math

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest


# ---------------------------------------------------------------------------
# Helpers: synthetic landmark builders (matching exercise_classifier indices)
# ---------------------------------------------------------------------------

# MediaPipe landmark indices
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


def _make_landmarks_with_elbow_angle(angle_deg: float) -> list[dict]:
    """Build landmarks representing a given elbow angle at LEFT_ELBOW.

    The elbow angle is formed by LEFT_SHOULDER -> LEFT_ELBOW -> LEFT_WRIST.
    We place all other landmarks at neutral positions (upright torso).
    angle_deg=180 → fully extended arm; angle_deg=45 → deeply flexed arm.
    """
    # Shoulder at top, elbow below it, wrist at computed angle
    shoulder = (0.5, 0.3)
    elbow = (0.5, 0.5)
    # Vector from elbow to shoulder: (0, -0.2), i.e. straight up
    # We want the wrist to form `angle_deg` at the elbow
    rad = math.radians(angle_deg)
    # Wrist placed relative to elbow: rotate a downward unit vector by angle
    wrist_dx = 0.2 * math.sin(math.pi - rad)
    wrist_dy = 0.2 * math.cos(math.pi - rad)
    wrist = (elbow[0] + wrist_dx, elbow[1] + wrist_dy)

    lms = _make_33_landmarks(default_x=0.5, default_y=0.6)
    lms[LEFT_SHOULDER] = _lm(shoulder[0], shoulder[1])
    lms[RIGHT_SHOULDER] = _lm(0.6, 0.3)
    lms[LEFT_ELBOW] = _lm(elbow[0], elbow[1])
    lms[RIGHT_ELBOW] = _lm(0.6, 0.5)
    lms[LEFT_WRIST] = _lm(wrist[0], wrist[1])
    lms[RIGHT_WRIST] = _lm(0.6, 0.7)
    lms[LEFT_HIP] = _lm(0.45, 0.75)
    lms[RIGHT_HIP] = _lm(0.55, 0.75)
    lms[LEFT_KNEE] = _lm(0.45, 0.88)
    lms[RIGHT_KNEE] = _lm(0.55, 0.88)
    lms[LEFT_ANKLE] = _lm(0.45, 0.97)
    lms[RIGHT_ANKLE] = _lm(0.55, 0.97)
    return lms


def _make_landmarks_with_knee_angle(angle_deg: float) -> list[dict]:
    """Build landmarks representing a given knee angle at LEFT_KNEE.

    The knee angle is formed by LEFT_HIP -> LEFT_KNEE -> LEFT_ANKLE.
    angle_deg=180 → fully extended (standing); angle_deg=60 → deep squat.
    """
    hip = (0.45, 0.5)
    # Knee directly below hip
    knee = (0.45, 0.7)
    # Ankle at computed angle
    rad = math.radians(angle_deg)
    # Vector from knee to hip: (0, -0.2), straight up
    ankle_dx = 0.2 * math.sin(math.pi - rad)
    ankle_dy = 0.2 * math.cos(math.pi - rad)
    ankle = (knee[0] + ankle_dx, knee[1] + ankle_dy)

    lms = _make_33_landmarks(default_x=0.5, default_y=0.6)
    lms[LEFT_SHOULDER] = _lm(0.45, 0.2)
    lms[RIGHT_SHOULDER] = _lm(0.55, 0.2)
    lms[LEFT_HIP] = _lm(hip[0], hip[1])
    lms[RIGHT_HIP] = _lm(0.55, 0.5)
    lms[LEFT_KNEE] = _lm(knee[0], knee[1])
    lms[RIGHT_KNEE] = _lm(0.55, 0.7)
    lms[LEFT_ANKLE] = _lm(ankle[0], ankle[1])
    lms[RIGHT_ANKLE] = _lm(0.55, 0.9)
    lms[LEFT_ELBOW] = _lm(0.35, 0.35)
    lms[RIGHT_ELBOW] = _lm(0.65, 0.35)
    lms[LEFT_WRIST] = _lm(0.35, 0.5)
    lms[RIGHT_WRIST] = _lm(0.65, 0.5)
    return lms


def _make_landmarks_with_hip_angle(angle_deg: float) -> list[dict]:
    """Build landmarks representing a given hip angle at LEFT_HIP.

    The hip angle is formed by LEFT_SHOULDER -> LEFT_HIP -> LEFT_KNEE.
    angle_deg=180 → fully upright (standing); angle_deg=60 → deeply hinged.
    """
    shoulder = (0.45, 0.3)
    hip = (0.45, 0.55)
    rad = math.radians(angle_deg)
    # Vector from hip to shoulder: (0, -0.25), straight up
    knee_dx = 0.25 * math.sin(math.pi - rad)
    knee_dy = 0.25 * math.cos(math.pi - rad)
    knee = (hip[0] + knee_dx, hip[1] + knee_dy)
    ankle = (knee[0], knee[1] + 0.2)

    lms = _make_33_landmarks(default_x=0.5, default_y=0.6)
    lms[LEFT_SHOULDER] = _lm(shoulder[0], shoulder[1])
    lms[RIGHT_SHOULDER] = _lm(0.55, 0.3)
    lms[LEFT_HIP] = _lm(hip[0], hip[1])
    lms[RIGHT_HIP] = _lm(0.55, 0.55)
    lms[LEFT_KNEE] = _lm(knee[0], knee[1])
    lms[RIGHT_KNEE] = _lm(0.55, 0.8)
    lms[LEFT_ANKLE] = _lm(ankle[0], ankle[1])
    lms[RIGHT_ANKLE] = _lm(0.55, 1.0)
    lms[LEFT_ELBOW] = _lm(0.35, 0.45)
    lms[RIGHT_ELBOW] = _lm(0.65, 0.45)
    lms[LEFT_WRIST] = _lm(0.35, 0.6)
    lms[RIGHT_WRIST] = _lm(0.65, 0.6)
    return lms


# ---------------------------------------------------------------------------
# RepCounter construction
# ---------------------------------------------------------------------------

class TestRepCounterInit:
    """RepCounter can be constructed and exposes expected interface."""

    def test_instantiation_succeeds(self):
        """RepCounter() constructs without error."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        assert rc is not None

    def test_initial_rep_count_is_zero(self):
        """Freshly created RepCounter has rep_count == 0."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        assert rc.rep_count == 0

    def test_initial_state_is_rest(self):
        """Freshly created RepCounter starts in REST state."""
        from counter.rep_counter import RepCounter, State
        rc = RepCounter()
        assert rc.state == State.REST

    def test_reset_clears_count_and_state(self):
        """reset() clears rep_count back to 0 and returns to REST."""
        from counter.rep_counter import RepCounter, State
        rc = RepCounter()
        # Manually set non-default values to verify reset
        rc.rep_count = 5
        rc.reset()
        assert rc.rep_count == 0
        assert rc.state == State.REST


# ---------------------------------------------------------------------------
# State enum
# ---------------------------------------------------------------------------

class TestStateEnum:
    """State enum has the required values."""

    def test_state_has_rest(self):
        from counter.rep_counter import State
        assert hasattr(State, "REST")

    def test_state_has_ascending(self):
        from counter.rep_counter import State
        assert hasattr(State, "ASCENDING")

    def test_state_has_descending(self):
        from counter.rep_counter import State
        assert hasattr(State, "DESCENDING")


# ---------------------------------------------------------------------------
# Bench Press rep counting (elbow angle)
# ---------------------------------------------------------------------------

class TestBenchPressRepCounting:
    """Bench Press uses elbow angle: extended > 160°, flexed < 90°."""

    def _feed_frames(self, rc, landmark_sequence: list[list[dict]]) -> int:
        """Feed a sequence of landmark frames to the counter, return final count."""
        count = 0
        for lms in landmark_sequence:
            count = rc.update(lms, "Bench Press")
        return count

    def test_single_full_rep_detected(self):
        """One full extend→flex→extend cycle counts as one rep."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        # Extended (start position): arm fully extended
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 5
        # Flexed (bottom of press): arm flexed
        flexed = [_make_landmarks_with_elbow_angle(75.0)] * 5
        # Back to extended (lockout)
        extended2 = [_make_landmarks_with_elbow_angle(170.0)] * 5

        sequence = extended + flexed + extended2
        count = self._feed_frames(rc, sequence)
        assert count == 1, f"Expected 1 rep, got {count}"

    def test_two_full_reps_detected(self):
        """Two complete cycles count as two reps."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 5
        flexed = [_make_landmarks_with_elbow_angle(75.0)] * 5

        # Rep 1
        sequence = extended + flexed + extended
        # Rep 2
        sequence += flexed + extended
        count = self._feed_frames(rc, sequence)
        assert count == 2, f"Expected 2 reps, got {count}"

    def test_partial_cycle_does_not_count(self):
        """Going down but not coming back up does not count a rep."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 5
        flexed = [_make_landmarks_with_elbow_angle(75.0)] * 5

        sequence = extended + flexed  # no return to extended
        count = self._feed_frames(rc, sequence)
        assert count == 0, f"Expected 0 reps, got {count}"

    def test_noise_frames_do_not_trigger_false_rep(self):
        """A single noisy frame that crosses threshold should not count."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        # Stay extended the entire time with one random flexed frame in the middle
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 10
        single_flexed = [_make_landmarks_with_elbow_angle(75.0)]  # single noisy frame
        more_extended = [_make_landmarks_with_elbow_angle(170.0)] * 10

        sequence = extended + single_flexed + more_extended
        count = self._feed_frames(rc, sequence)
        assert count == 0, f"Expected 0 reps (noise), got {count}"

    def test_update_returns_integer(self):
        """update() always returns an integer."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        result = rc.update(_make_landmarks_with_elbow_angle(170.0), "Bench Press")
        assert isinstance(result, int)


# ---------------------------------------------------------------------------
# Squat rep counting (knee angle)
# ---------------------------------------------------------------------------

class TestSquatRepCounting:
    """Squat uses knee angle: standing > 160°, squatted < 90°."""

    def _feed_frames(self, rc, landmark_sequence: list[list[dict]]) -> int:
        count = 0
        for lms in landmark_sequence:
            count = rc.update(lms, "Squat")
        return count

    def test_single_squat_rep_detected(self):
        """One stand→squat→stand cycle counts as one rep."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        standing = [_make_landmarks_with_knee_angle(170.0)] * 5
        squatted = [_make_landmarks_with_knee_angle(75.0)] * 5

        sequence = standing + squatted + standing
        count = self._feed_frames(rc, sequence)
        assert count == 1, f"Expected 1 squat rep, got {count}"

    def test_two_squat_reps_detected(self):
        """Two complete squat cycles count as two reps."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        standing = [_make_landmarks_with_knee_angle(170.0)] * 5
        squatted = [_make_landmarks_with_knee_angle(75.0)] * 5

        sequence = standing + squatted + standing + squatted + standing
        count = self._feed_frames(rc, sequence)
        assert count == 2, f"Expected 2 squat reps, got {count}"

    def test_partial_squat_does_not_count(self):
        """Going down without coming back up does not count."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        standing = [_make_landmarks_with_knee_angle(170.0)] * 5
        squatted = [_make_landmarks_with_knee_angle(75.0)] * 5

        sequence = standing + squatted
        count = self._feed_frames(rc, sequence)
        assert count == 0, f"Expected 0 reps, got {count}"


# ---------------------------------------------------------------------------
# Deadlift rep counting (hip angle)
# ---------------------------------------------------------------------------

class TestDeadliftRepCounting:
    """Deadlift uses hip angle: standing > 160°, hinged < 90°."""

    def _feed_frames(self, rc, landmark_sequence: list[list[dict]]) -> int:
        count = 0
        for lms in landmark_sequence:
            count = rc.update(lms, "Deadlift")
        return count

    def test_single_deadlift_rep_detected(self):
        """One stand→hinge→stand cycle counts as one rep."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        standing = [_make_landmarks_with_hip_angle(170.0)] * 5
        hinged = [_make_landmarks_with_hip_angle(75.0)] * 5

        sequence = standing + hinged + standing
        count = self._feed_frames(rc, sequence)
        assert count == 1, f"Expected 1 deadlift rep, got {count}"

    def test_partial_deadlift_does_not_count(self):
        """Hinge without returning to standing does not count."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        standing = [_make_landmarks_with_hip_angle(170.0)] * 5
        hinged = [_make_landmarks_with_hip_angle(75.0)] * 5

        sequence = standing + hinged
        count = self._feed_frames(rc, sequence)
        assert count == 0, f"Expected 0 reps, got {count}"


# ---------------------------------------------------------------------------
# OHP rep counting (elbow angle, same as bench press)
# ---------------------------------------------------------------------------

class TestOHPRepCounting:
    """OHP uses elbow angle: pressed > 160°, lowered < 90°."""

    def _feed_frames(self, rc, landmark_sequence: list[list[dict]]) -> int:
        count = 0
        for lms in landmark_sequence:
            count = rc.update(lms, "OHP")
        return count

    def test_single_ohp_rep_detected(self):
        """One lowered→pressed cycle counts as one rep."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        pressed = [_make_landmarks_with_elbow_angle(170.0)] * 5
        lowered = [_make_landmarks_with_elbow_angle(75.0)] * 5

        sequence = pressed + lowered + pressed
        count = self._feed_frames(rc, sequence)
        assert count == 1, f"Expected 1 OHP rep, got {count}"


# ---------------------------------------------------------------------------
# Unknown exercise
# ---------------------------------------------------------------------------

class TestUnknownExercise:
    """Unknown exercise type returns 0 reps."""

    def test_unknown_exercise_returns_zero(self):
        """update() with unknown exercise type returns 0 without crashing."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        lms = _make_landmarks_with_elbow_angle(170.0)
        count = rc.update(lms, "Unknown")
        assert count == 0

    def test_empty_landmarks_returns_zero(self):
        """update() with empty landmarks list returns 0 without crashing."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        count = rc.update([], "Bench Press")
        assert count == 0


# ---------------------------------------------------------------------------
# Noise filtering: consecutive frame threshold
# ---------------------------------------------------------------------------

class TestNoiseFiltering:
    """Angle must cross threshold for N consecutive frames before state changes."""

    def test_consecutive_frame_threshold_attribute_exists(self):
        """RepCounter exposes a configurable consecutive_threshold attribute."""
        from counter.rep_counter import RepCounter
        rc = RepCounter()
        assert hasattr(rc, "consecutive_threshold")
        assert isinstance(rc.consecutive_threshold, int)
        assert rc.consecutive_threshold >= 1

    def test_single_frame_threshold_allows_immediate_transition(self):
        """With threshold=1, a single frame can trigger a state change."""
        from counter.rep_counter import RepCounter
        rc = RepCounter(consecutive_threshold=1)
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 3
        flexed = [_make_landmarks_with_elbow_angle(75.0)] * 1
        extended2 = [_make_landmarks_with_elbow_angle(170.0)] * 3

        sequence = extended + flexed + extended2
        count = 0
        for lms in sequence:
            count = rc.update(lms, "Bench Press")
        assert count == 1, f"Expected 1 rep with threshold=1, got {count}"

    def test_high_threshold_requires_sustained_motion(self):
        """With threshold=5, fewer than 5 frames in flexed position don't count."""
        from counter.rep_counter import RepCounter
        rc = RepCounter(consecutive_threshold=5)
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 10
        # Only 3 flexed frames - not enough to satisfy threshold of 5
        short_flex = [_make_landmarks_with_elbow_angle(75.0)] * 3
        extended2 = [_make_landmarks_with_elbow_angle(170.0)] * 10

        sequence = extended + short_flex + extended2
        count = 0
        for lms in sequence:
            count = rc.update(lms, "Bench Press")
        assert count == 0, f"Expected 0 reps (threshold not met), got {count}"

    def test_high_threshold_counts_when_sustained(self):
        """With threshold=5, exactly 5+ flexed frames satisfy the requirement."""
        from counter.rep_counter import RepCounter
        rc = RepCounter(consecutive_threshold=5)
        extended = [_make_landmarks_with_elbow_angle(170.0)] * 10
        long_flex = [_make_landmarks_with_elbow_angle(75.0)] * 6
        extended2 = [_make_landmarks_with_elbow_angle(170.0)] * 10

        sequence = extended + long_flex + extended2
        count = 0
        for lms in sequence:
            count = rc.update(lms, "Bench Press")
        assert count == 1, f"Expected 1 rep (threshold met), got {count}"
