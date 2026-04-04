"""Tests for python/pose/estimator.py - MediaPipe pose estimation.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_pose_estimator.py

MediaPipe and OpenCV are mocked so these tests run without the real ML libraries.
"""

import sys
import os
import math

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
import numpy as np
from unittest.mock import patch, MagicMock


# ---------------------------------------------------------------------------
# Helpers to build fake MediaPipe landmarks
# ---------------------------------------------------------------------------

def _make_landmark(x: float, y: float, z: float = 0.0, visibility: float = 0.99):
    lm = MagicMock()
    lm.x = x
    lm.y = y
    lm.z = z
    lm.visibility = visibility
    return lm


def _make_landmark_list(count: int = 33):
    """Return a list of *count* fake landmarks in a normalized grid."""
    landmarks = []
    for i in range(count):
        landmarks.append(_make_landmark(i / count, i / count))
    return landmarks


def _make_pose_results(landmarks=None, has_pose: bool = True):
    """Build a fake MediaPipe Pose result object."""
    result = MagicMock()
    if has_pose:
        result.pose_landmarks = MagicMock()
        result.pose_landmarks.landmark = landmarks or _make_landmark_list()
    else:
        result.pose_landmarks = None
    return result


# ---------------------------------------------------------------------------
# PoseEstimator construction
# ---------------------------------------------------------------------------

class TestPoseEstimatorInit:
    """PoseEstimator can be instantiated with optional MediaPipe config."""

    def test_instantiation_succeeds(self):
        """PoseEstimator() constructs without error when MediaPipe is mocked."""
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()
        mock_mp.solutions.pose.PoseLandmark = MagicMock()

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()
            assert estimator is not None

    def test_instantiation_with_custom_confidence(self):
        """PoseEstimator accepts min_detection_confidence and min_tracking_confidence."""
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator(
                min_detection_confidence=0.7,
                min_tracking_confidence=0.6,
            )
            assert estimator is not None

    def test_mediapipe_pose_is_called_with_confidence_params(self):
        """MediaPipe Pose constructor receives the supplied confidence values."""
        mock_mp = MagicMock()
        mock_pose_cls = MagicMock()
        mock_mp.solutions.pose.Pose = mock_pose_cls

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            _ = PoseEstimator(
                min_detection_confidence=0.8,
                min_tracking_confidence=0.5,
            )

        call_kwargs = mock_pose_cls.call_args.kwargs
        assert call_kwargs.get("min_detection_confidence") == 0.8
        assert call_kwargs.get("min_tracking_confidence") == 0.5


# ---------------------------------------------------------------------------
# Frame preprocessing
# ---------------------------------------------------------------------------

class TestFramePreprocessing:
    """preprocess_frame resizes to 640x480 and converts BGR→RGB."""

    def _get_estimator(self):
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()
        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            return PoseEstimator()

    def test_output_shape_is_640x480(self):
        """preprocess_frame returns an array with shape (480, 640, 3)."""
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((1080, 1920, 3), dtype=np.uint8)  # Full-HD BGR input
        processed = estimator.preprocess_frame(frame)
        assert processed.shape == (480, 640, 3)

    def test_output_dtype_is_uint8(self):
        """preprocess_frame returns a uint8 numpy array."""
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        processed = estimator.preprocess_frame(frame)
        assert processed.dtype == np.uint8

    def test_already_640x480_does_not_change_size(self):
        """A frame already at 640x480 keeps its shape after preprocessing."""
        mock_mp = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = MagicMock()

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.ones((480, 640, 3), dtype=np.uint8) * 128
        processed = estimator.preprocess_frame(frame)
        assert processed.shape == (480, 640, 3)


# ---------------------------------------------------------------------------
# Landmark extraction
# ---------------------------------------------------------------------------

class TestLandmarkExtraction:
    """estimate_pose returns structured landmark data."""

    def test_returns_33_landmarks_when_pose_detected(self):
        """estimate_pose returns exactly 33 landmarks for a valid frame."""
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(has_pose=True)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)

        assert result is not None
        assert len(result["landmarks"]) == 33

    def test_returns_none_when_no_pose_detected(self):
        """estimate_pose returns None when MediaPipe finds no pose."""
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(has_pose=False)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)
        assert result is None

    def test_landmark_has_required_fields(self):
        """Each landmark dict contains x, y, z, and visibility."""
        landmarks = _make_landmark_list(33)
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(landmarks=landmarks, has_pose=True)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)

        assert result is not None
        for lm in result["landmarks"]:
            assert "x" in lm
            assert "y" in lm
            assert "z" in lm
            assert "visibility" in lm

    def test_landmark_values_are_floats(self):
        """Landmark x, y, z, visibility are floating-point numbers."""
        lms = [_make_landmark(0.5, 0.3, -0.1, 0.95) for _ in range(33)]
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(landmarks=lms, has_pose=True)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)

        assert result is not None
        lm0 = result["landmarks"][0]
        assert isinstance(lm0["x"], float)
        assert isinstance(lm0["y"], float)
        assert isinstance(lm0["z"], float)
        assert isinstance(lm0["visibility"], float)

    def test_landmark_x_y_values_match_mock(self):
        """Landmark x, y values match those provided by the mock."""
        lms = [_make_landmark(0.25, 0.75, 0.0, 0.88) for _ in range(33)]
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(landmarks=lms, has_pose=True)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)

        assert result is not None
        lm0 = result["landmarks"][0]
        assert abs(lm0["x"] - 0.25) < 1e-6
        assert abs(lm0["y"] - 0.75) < 1e-6
        assert abs(lm0["visibility"] - 0.88) < 1e-6

    def test_result_contains_pose_detected_flag(self):
        """Result dict has a 'pose_detected' boolean key."""
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(has_pose=True)

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        result = estimator.estimate_pose(frame)

        assert result is not None
        assert result["pose_detected"] is True

    def test_mediapipe_receives_rgb_frame(self):
        """MediaPipe process() is called with an RGB frame (not BGR)."""
        mock_mp = MagicMock()
        fake_pose = MagicMock()
        mock_mp.solutions.pose.Pose.return_value = fake_pose
        fake_pose.process.return_value = _make_pose_results(has_pose=False)

        received_frames = []

        def capture_process(frame):
            received_frames.append(frame.copy())
            return _make_pose_results(has_pose=False)

        fake_pose.process.side_effect = capture_process

        with patch.dict("sys.modules", {"mediapipe": mock_mp}):
            from pose.estimator import PoseEstimator
            estimator = PoseEstimator()

        # BGR frame: blue channel (index 0) = 255, red channel (index 2) = 0
        bgr_frame = np.zeros((480, 640, 3), dtype=np.uint8)
        bgr_frame[:, :, 0] = 255  # Blue channel

        estimator.estimate_pose(bgr_frame)

        assert len(received_frames) == 1
        # After BGR→RGB conversion, what was blue (channel 0) is now at channel 2
        # The red channel (index 0 in RGB) should be 0
        rgb_frame = received_frames[0]
        assert rgb_frame[:, :, 0].mean() == 0.0   # Was blue in BGR = red in RGB = 0
        assert rgb_frame[:, :, 2].mean() == 255.0  # Was blue in BGR now at index 2
