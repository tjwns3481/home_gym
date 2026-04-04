"""Tests for python/weight/detector.py - Weight detection via OCR.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_weight_detector.py

All tests mock PaddleOCR so no GPU or real OCR library is required.
"""

from __future__ import annotations

import sys
import os
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import numpy as np
import pytest


# ---------------------------------------------------------------------------
# WeightDetector construction
# ---------------------------------------------------------------------------

class TestWeightDetectorInit:
    """WeightDetector can be constructed and exposes expected interface."""

    def test_instantiation_succeeds(self):
        """WeightDetector() constructs without error (PaddleOCR is lazy-loaded)."""
        from weight.detector import WeightDetector
        wd = WeightDetector()
        assert wd is not None

    def test_instantiation_with_mock_ocr(self):
        """WeightDetector accepts a pre-built OCR object (dependency injection)."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        wd = WeightDetector(ocr=mock_ocr)
        assert wd is not None

    def test_detect_method_exists(self):
        """WeightDetector has a detect() method."""
        from weight.detector import WeightDetector
        wd = WeightDetector(ocr=MagicMock())
        assert callable(wd.detect)


# ---------------------------------------------------------------------------
# detect() output contract
# ---------------------------------------------------------------------------

class TestDetectOutputContract:
    """detect() returns weight_kg (float) or None."""

    def _make_frame(self) -> np.ndarray:
        """Create a small dummy BGR frame for testing."""
        return np.zeros((480, 640, 3), dtype=np.uint8)

    def test_returns_none_when_ocr_finds_nothing(self):
        """detect() returns None when OCR returns empty results."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [[]]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_returns_float_when_weight_found(self):
        """detect() returns a float when OCR successfully detects a number."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        # Simulate PaddleOCR returning a bounding box + (text, confidence) pair
        mock_ocr.ocr.return_value = [
            [
                ([[10, 10], [80, 10], [80, 40], [10, 40]], ("100", 0.95))
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert isinstance(result, float)

    def test_detected_weight_matches_ocr_number(self):
        """detect() returns the numeric value found by OCR."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[10, 10], [80, 10], [80, 40], [10, 40]], ("135", 0.92))
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(135.0)

    def test_returns_none_for_non_numeric_text(self):
        """detect() returns None when OCR text is not a number."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[10, 10], [80, 10], [80, 40], [10, 40]], ("HELLO", 0.90))
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_returns_none_for_none_ocr_result(self):
        """detect() returns None when OCR returns None."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = None
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None


# ---------------------------------------------------------------------------
# detect() with multiple OCR candidates
# ---------------------------------------------------------------------------

class TestDetectMultipleCandidates:
    """When OCR returns multiple boxes, detector picks the best candidate."""

    def _make_frame(self) -> np.ndarray:
        return np.zeros((480, 640, 3), dtype=np.uint8)

    def test_picks_highest_confidence_number(self):
        """When multiple numeric detections are returned, pick highest confidence."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("80", 0.60)),
                ([[60, 0], [120, 0], [120, 30], [60, 30]], ("100", 0.95)),
                ([[130, 0], [190, 0], [190, 30], [130, 30]], ("45", 0.70)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(100.0)

    def test_skips_low_confidence_detections(self):
        """Detections below min_confidence threshold are ignored."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("200", 0.30)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr, min_confidence=0.50)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_accepts_detection_above_min_confidence(self):
        """Detections at or above min_confidence are accepted."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("225", 0.85)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr, min_confidence=0.70)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(225.0)


# ---------------------------------------------------------------------------
# Plausible weight range filtering
# ---------------------------------------------------------------------------

class TestWeightRangeFiltering:
    """Detected weight is filtered to a plausible range (e.g. 1–500 kg)."""

    def _make_frame(self) -> np.ndarray:
        return np.zeros((480, 640, 3), dtype=np.uint8)

    def test_weight_above_max_returns_none(self):
        """OCR result above max_weight_kg (500) is filtered out."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("9999", 0.95)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_weight_below_min_returns_none(self):
        """OCR result below min_weight_kg (1) is filtered out."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("0", 0.95)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_weight_at_boundary_max_is_accepted(self):
        """Weight at exactly max boundary (500) is accepted."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("500", 0.95)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(500.0)

    def test_weight_at_boundary_min_is_accepted(self):
        """Weight at exactly min boundary (1) is accepted."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("1", 0.95)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(1.0)


# ---------------------------------------------------------------------------
# Decimal weight values
# ---------------------------------------------------------------------------

class TestDecimalWeights:
    """Detector handles decimal weights (e.g. 20.5 kg plates)."""

    def _make_frame(self) -> np.ndarray:
        return np.zeros((480, 640, 3), dtype=np.uint8)

    def test_decimal_weight_detected(self):
        """Decimal OCR text like '20.5' is parsed and returned correctly."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("20.5", 0.88)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(20.5)

    def test_comma_decimal_weight_detected(self):
        """European decimal format '20,5' is parsed correctly."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.return_value = [
            [
                ([[0, 0], [50, 0], [50, 30], [0, 30]], ("20,5", 0.88)),
            ]
        ]
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result == pytest.approx(20.5)


# ---------------------------------------------------------------------------
# Fallback behaviour (no OCR available)
# ---------------------------------------------------------------------------

class TestFallbackBehaviour:
    """When OCR is unavailable, detect() gracefully returns None."""

    def _make_frame(self) -> np.ndarray:
        return np.zeros((480, 640, 3), dtype=np.uint8)

    def test_ocr_exception_returns_none(self):
        """If OCR raises an exception, detect() returns None (no crash)."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        mock_ocr.ocr.side_effect = RuntimeError("OCR engine failure")
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(self._make_frame())
        assert result is None

    def test_detect_on_none_frame_returns_none(self):
        """detect(None) returns None without raising."""
        from weight.detector import WeightDetector
        mock_ocr = MagicMock()
        wd = WeightDetector(ocr=mock_ocr)
        result = wd.detect(None)
        assert result is None
