"""Pose estimation using MediaPipe.

Wraps MediaPipe Pose to:
  1. Preprocess BGR frames (resize to 640x480, convert to RGB)
  2. Run pose estimation and extract 33 landmarks with visibility scores
  3. Return structured landmark data for downstream classification

The top-level imports of cv2 and mediapipe are deferred to class construction
time so that tests can patch sys.modules before the real libraries are loaded.

Usage:
    from pose.estimator import PoseEstimator

    estimator = PoseEstimator()
    result = estimator.estimate_pose(bgr_frame)
    if result is not None:
        landmarks = result["landmarks"]  # list of 33 dicts
"""

from __future__ import annotations

import numpy as np

_TARGET_WIDTH = 640
_TARGET_HEIGHT = 480
_NUM_LANDMARKS = 33


def _resize_numpy(frame: np.ndarray, width: int, height: int) -> np.ndarray:
    """Naive nearest-neighbour resize using numpy indexing (no cv2 required).

    Used as a fallback when cv2 is not available (test environments).
    """
    src_h, src_w = frame.shape[:2]
    row_idx = (np.arange(height) * src_h / height).astype(np.intp)
    col_idx = (np.arange(width) * src_w / width).astype(np.intp)
    return frame[np.ix_(row_idx, col_idx)]


class PoseEstimator:
    """Wraps MediaPipe Pose for single-frame landmark extraction.

    cv2 and mediapipe are imported at construction time (not at module load)
    so that unit tests can patch sys.modules before the class is instantiated.

    Args:
        min_detection_confidence: Minimum confidence for initial detection.
            Passed directly to mediapipe.solutions.pose.Pose.
        min_tracking_confidence: Minimum confidence for landmark tracking.
            Passed directly to mediapipe.solutions.pose.Pose.
    """

    def __init__(
        self,
        min_detection_confidence: float = 0.5,
        min_tracking_confidence: float = 0.5,
    ) -> None:
        # cv2 import is attempted at construction time; when not available
        # (e.g. in test environments that only mock mediapipe) we fall back
        # to numpy-only preprocessing.
        try:
            import cv2 as _cv2          # noqa: PLC0415
            self._cv2 = _cv2
        except ImportError:
            self._cv2 = None

        # mediapipe is imported at construction time so patch.dict(sys.modules)
        # in tests takes effect before this point.
        import mediapipe as _mp     # noqa: PLC0415
        self._mp = _mp
        self._pose = _mp.solutions.pose.Pose(
            static_image_mode=False,
            model_complexity=1,
            smooth_landmarks=True,
            enable_segmentation=False,
            min_detection_confidence=min_detection_confidence,
            min_tracking_confidence=min_tracking_confidence,
        )

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def preprocess_frame(self, frame: np.ndarray) -> np.ndarray:
        """Resize the BGR frame to 640x480 and convert to RGB.

        Uses cv2 when available, falls back to numpy-only operations so that
        unit tests that don't have OpenCV installed can still exercise the
        preprocessing logic.

        Args:
            frame: BGR uint8 numpy array of any resolution.

        Returns:
            RGB uint8 numpy array of shape (480, 640, 3).
        """
        h, w = frame.shape[:2]

        if self._cv2 is not None:
            # Fast path: use OpenCV
            cv2 = self._cv2
            if w != _TARGET_WIDTH or h != _TARGET_HEIGHT:
                frame = cv2.resize(frame, (_TARGET_WIDTH, _TARGET_HEIGHT))
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        else:
            # Fallback path: numpy only (used in test environments)
            if w != _TARGET_WIDTH or h != _TARGET_HEIGHT:
                frame = _resize_numpy(frame, _TARGET_WIDTH, _TARGET_HEIGHT)
            # BGR → RGB: reverse the channel axis
            rgb = frame[:, :, ::-1].copy()

        return rgb

    def estimate_pose(self, frame: np.ndarray) -> dict | None:
        """Run MediaPipe pose estimation on a BGR frame.

        Internally:
          - Resizes frame to 640x480
          - Converts BGR → RGB
          - Passes the RGB frame to MediaPipe Pose

        Args:
            frame: BGR uint8 numpy array.

        Returns:
            A dict with keys:
                ``pose_detected`` (bool): True when a pose was found.
                ``landmarks`` (list[dict]): 33 normalized landmark dicts, each
                    with ``x``, ``y``, ``z``, ``visibility`` as float.
                ``world_landmarks`` (list[dict] or None): 33 metric-space
                    landmark dicts (hip-centred, metres) when available;
                    ``None`` otherwise.
            Returns ``None`` when no pose is detected.
        """
        rgb_frame = self.preprocess_frame(frame)
        results = self._pose.process(rgb_frame)

        if results.pose_landmarks is None:
            return None

        landmarks = [
            {
                "x": float(lm.x),
                "y": float(lm.y),
                "z": float(lm.z),
                "visibility": float(lm.visibility),
            }
            for lm in results.pose_landmarks.landmark
        ]

        # Extract world landmarks (3D metric, hip-centred) when available.
        # Some model_complexity settings may not produce world landmarks.
        world_landmarks = None
        if results.pose_world_landmarks is not None:
            world_landmarks = [
                {
                    "x": float(lm.x),
                    "y": float(lm.y),
                    "z": float(lm.z),
                    "visibility": float(lm.visibility),
                }
                for lm in results.pose_world_landmarks.landmark
            ]

        return {
            "pose_detected": True,
            "landmarks": landmarks,
            "world_landmarks": world_landmarks,
        }

    def close(self) -> None:
        """Release MediaPipe resources."""
        self._pose.close()
