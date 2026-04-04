"""Weight detection using PaddleOCR for number recognition on barbell plates.

Detects weight values (in kg) from video frames by running OCR on the full
frame and filtering candidates to a plausible weight range.

Design principles:
  - Mock-friendly: PaddleOCR is accepted as an optional dependency-injection
    argument so unit tests can pass a MagicMock without installing PaddleOCR.
  - Graceful degradation: returns ``None`` on any error; callers fall back to
    manual user input.
  - Lazy loading: when ``ocr`` is not passed, PaddleOCR is only imported on the
    first call to ``detect()``, keeping import time low.

Usage:
    from weight.detector import WeightDetector

    detector = WeightDetector()
    weight_kg = detector.detect(bgr_frame)  # returns float or None
    if weight_kg is None:
        # prompt user for manual entry
        pass

Testing with mocks:
    from unittest.mock import MagicMock
    mock_ocr = MagicMock()
    mock_ocr.ocr.return_value = [
        [([[0,0],[50,0],[50,30],[0,30]], ("100", 0.95))]
    ]
    detector = WeightDetector(ocr=mock_ocr)
    assert detector.detect(frame) == 100.0
"""

from __future__ import annotations

from typing import Any

import numpy as np

# Plausible weight range for barbell exercises (kilograms)
_MIN_WEIGHT_KG = 1.0
_MAX_WEIGHT_KG = 500.0

# Default OCR confidence threshold
_DEFAULT_MIN_CONFIDENCE = 0.50


class WeightDetector:
    """Detects barbell weight from a camera frame using OCR.

    Args:
        ocr: Optional pre-built PaddleOCR instance (or compatible mock).
            When ``None`` (default), a real PaddleOCR instance is lazily
            created on the first ``detect()`` call.
        min_confidence: Minimum OCR confidence score [0, 1] required for a
            detection to be accepted.  Detections below this threshold are
            discarded.  Defaults to 0.50.
    """

    def __init__(
        self,
        ocr: Any = None,
        min_confidence: float = _DEFAULT_MIN_CONFIDENCE,
    ) -> None:
        self._ocr = ocr
        self.min_confidence = min_confidence

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def detect(self, frame: np.ndarray | None) -> float | None:
        """Detect weight from a BGR video frame.

        Runs OCR on the frame, filters for numeric values within a plausible
        weight range and above the confidence threshold, then returns the
        highest-confidence match.

        Args:
            frame: BGR uint8 numpy array (e.g. from OpenCV). Passing ``None``
                is safe; the method will return ``None``.

        Returns:
            Detected weight in kilograms as a ``float``, or ``None`` if no
            plausible weight was found or an error occurred.
        """
        if frame is None:
            return None

        try:
            ocr = self._get_ocr()
            raw_results = ocr.ocr(frame, cls=False)
        except Exception:
            return None

        return self._parse_ocr_results(raw_results)

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _get_ocr(self) -> Any:
        """Return the OCR engine, lazy-initialising PaddleOCR if needed."""
        if self._ocr is None:
            # Deferred import so tests that pass a mock never need PaddleOCR
            from paddleocr import PaddleOCR  # noqa: PLC0415
            self._ocr = PaddleOCR(use_angle_cls=False, lang="en", show_log=False)
        return self._ocr

    def _parse_ocr_results(self, raw_results: Any) -> float | None:
        """Parse PaddleOCR output and return the best weight candidate.

        PaddleOCR returns a nested structure::

            [                            # outer list (one per image)
              [                          # inner list (one per detected box)
                (bounding_box, (text, confidence)),
                ...
              ]
            ]

        We iterate all detections, attempt to parse each text as a float,
        filter by confidence and plausible range, then return the candidate
        with the highest confidence.

        Args:
            raw_results: Direct return value from ``PaddleOCR.ocr()``.

        Returns:
            Best matching weight in kg, or ``None``.
        """
        if not raw_results:
            return None

        best_weight: float | None = None
        best_conf: float = -1.0

        for page in raw_results:
            if not page:
                continue
            for detection in page:
                if not detection or len(detection) < 2:
                    continue
                _, text_conf_pair = detection
                if not text_conf_pair or len(text_conf_pair) < 2:
                    continue
                text, confidence = text_conf_pair

                if confidence < self.min_confidence:
                    continue

                weight = self._parse_weight_text(text)
                if weight is None:
                    continue

                if weight < _MIN_WEIGHT_KG or weight > _MAX_WEIGHT_KG:
                    continue

                if confidence > best_conf:
                    best_conf = confidence
                    best_weight = weight

        return best_weight

    @staticmethod
    def _parse_weight_text(text: str) -> float | None:
        """Parse a text string into a weight float.

        Handles:
          - Integer formats: "100", "45"
          - Decimal dot format: "20.5"
          - Decimal comma format (European): "20,5"

        Args:
            text: Raw OCR text string.

        Returns:
            Parsed weight as ``float``, or ``None`` if not parseable.
        """
        if not text:
            return None

        # Normalise European decimal comma to dot
        normalised = text.strip().replace(",", ".")

        try:
            return float(normalised)
        except ValueError:
            return None
