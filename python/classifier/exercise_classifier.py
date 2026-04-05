"""Exercise classification using 3-D joint angle analysis.

Classifies barbell exercises from MediaPipe 33 pose landmarks into:
  - Bench Press
  - Squat
  - Deadlift
  - OHP (Overhead Press)
  - Unknown (when geometry is ambiguous or landmarks are missing)

Algorithm:
  Uses world_landmarks (3-D metric, hip-centred) as the primary feature
  source for view-invariant angle computation, falling back to normalised
  landmarks when world_landmarks are unavailable.

  12 joint angles are computed via 3-D dot-product (view-invariant).
  Time-axis smoothing is applied via EMA (alpha=0.35) over a rolling
  buffer, and exercise transitions require _MIN_SWITCH_FRAMES consecutive
  frames of agreement before the label changes.

  Partial-body support: when lower-body landmarks have low visibility the
  classifier falls back to upper-body features alone.

Usage:
    from classifier.exercise_classifier import ExerciseClassifier, calculate_angle

    clf = ExerciseClassifier()
    name, confidence = clf.classify(landmarks)               # backward-compat
    name, confidence = clf.classify(landmarks, world_landmarks)  # preferred
"""

from __future__ import annotations

import math

import numpy as np

# ---------------------------------------------------------------------------
# MediaPipe landmark indices
# ---------------------------------------------------------------------------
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
LEFT_HEEL = 29
RIGHT_HEEL = 30

_REQUIRED_LANDMARKS = 33

# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------


def calculate_angle(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
) -> float:
    """Compute the angle (in degrees) at point *b* formed by the ray b->a
    and the ray b->c.

    Signature is intentionally kept 2-D so that existing callers and tests
    that pass (x, y) tuples continue to work unchanged.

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


def _angle3d(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
) -> float:
    """3-D joint angle at vertex *b* using dot product.  View-invariant.

    Args:
        a: (x, y, z) of the first point.
        b: (x, y, z) of the vertex (joint centre).
        c: (x, y, z) of the third point.

    Returns:
        Angle in degrees in [0, 180].
    """
    ba = np.array(a, dtype=float) - np.array(b, dtype=float)
    bc = np.array(c, dtype=float) - np.array(b, dtype=float)
    cos_val = np.dot(ba, bc) / (np.linalg.norm(ba) * np.linalg.norm(bc) + 1e-9)
    return float(np.degrees(np.arccos(np.clip(cos_val, -1.0, 1.0))))


# ---------------------------------------------------------------------------
# Feature extraction
# ---------------------------------------------------------------------------


def _extract_features(
    lms: list[dict],
    wlms: list[dict] | None,
) -> dict:
    """Extract a feature dict from normalised and optional world landmarks.

    Args:
        lms:  33 normalised landmark dicts (x, y, z, visibility).
        wlms: 33 world-space landmark dicts or ``None``.

    Returns:
        Feature dict consumed by :func:`_classify_features`.
    """
    # Decide which coordinate source to use for angle computation.
    # World landmarks give view-invariant 3-D angles; fall back to normalised
    # when they are absent or degenerate (all z == 0).
    use_world = (
        wlms is not None
        and len(wlms) == 33
        and any(wlms[i]["z"] != 0.0 for i in range(33))
    )
    src = wlms if use_world else lms

    def pt(idx: int) -> tuple[float, float, float]:
        return (src[idx]["x"], src[idx]["y"], src[idx]["z"])

    def vis(idx: int) -> float:
        return float(lms[idx].get("visibility", 1.0))

    # ---- Visibility flags ----
    lower_body_visible = (
        vis(LEFT_KNEE) > 0.3 or vis(RIGHT_KNEE) > 0.3
        or vis(LEFT_ANKLE) > 0.3 or vis(RIGHT_ANKLE) > 0.3
    )
    upper_body_visible = vis(LEFT_SHOULDER) > 0.3 and vis(RIGHT_SHOULDER) > 0.3

    # ---- Joint angles (3-D) ----
    # Elbow: shoulder-elbow-wrist
    l_elbow = _angle3d(pt(LEFT_SHOULDER), pt(LEFT_ELBOW), pt(LEFT_WRIST))
    r_elbow = _angle3d(pt(RIGHT_SHOULDER), pt(RIGHT_ELBOW), pt(RIGHT_WRIST))
    avg_elbow = (l_elbow + r_elbow) / 2.0

    # Shoulder: hip-shoulder-elbow
    l_shoulder_angle = _angle3d(pt(LEFT_HIP), pt(LEFT_SHOULDER), pt(LEFT_ELBOW))
    r_shoulder_angle = _angle3d(pt(RIGHT_HIP), pt(RIGHT_SHOULDER), pt(RIGHT_ELBOW))
    avg_shoulder_angle = (l_shoulder_angle + r_shoulder_angle) / 2.0

    # Lower-body angles (only when visible)
    avg_hip_angle = None
    avg_knee_angle = None
    avg_trunk_angle = None

    if lower_body_visible:
        # Hip: shoulder-hip-knee
        l_hip_angle = _angle3d(pt(LEFT_SHOULDER), pt(LEFT_HIP), pt(LEFT_KNEE))
        r_hip_angle = _angle3d(pt(RIGHT_SHOULDER), pt(RIGHT_HIP), pt(RIGHT_KNEE))
        avg_hip_angle = (l_hip_angle + r_hip_angle) / 2.0

        # Knee: hip-knee-ankle
        l_knee_angle = _angle3d(pt(LEFT_HIP), pt(LEFT_KNEE), pt(LEFT_ANKLE))
        r_knee_angle = _angle3d(pt(RIGHT_HIP), pt(RIGHT_KNEE), pt(RIGHT_ANKLE))
        avg_knee_angle = (l_knee_angle + r_knee_angle) / 2.0

        # Trunk: shoulder-hip-ankle
        l_trunk = _angle3d(pt(LEFT_SHOULDER), pt(LEFT_HIP), pt(LEFT_ANKLE))
        r_trunk = _angle3d(pt(RIGHT_SHOULDER), pt(RIGHT_HIP), pt(RIGHT_ANKLE))
        avg_trunk_angle = (l_trunk + r_trunk) / 2.0

    # ---- Normalised-coordinate position features ----
    # (image-space: Y increases downward, so smaller Y = higher in frame)
    wrist_y = (lms[LEFT_WRIST]["y"] + lms[RIGHT_WRIST]["y"]) / 2.0
    shoulder_y = (lms[LEFT_SHOULDER]["y"] + lms[RIGHT_SHOULDER]["y"]) / 2.0
    elbow_y = (lms[LEFT_ELBOW]["y"] + lms[RIGHT_ELBOW]["y"]) / 2.0
    hip_y_raw = (lms[LEFT_HIP]["y"] + lms[RIGHT_HIP]["y"]) / 2.0
    nose_y = lms[NOSE]["y"]

    # Hip visibility: if hip is outside the frame MediaPipe still estimates
    # its position (often y > 1.0), making hip_y unreliable.
    hip_vis = (vis(LEFT_HIP) + vis(RIGHT_HIP)) / 2.0
    hip_in_frame = hip_vis > 0.25 and hip_y_raw < 1.05
    # When hip is off-screen, estimate its position below the shoulder
    hip_y = hip_y_raw if hip_in_frame else shoulder_y + 0.35

    wrist_above_shoulder = wrist_y < shoulder_y
    wrist_above_nose = wrist_y < nose_y
    # Only trust wrist_below_hip when hip landmark is actually in frame
    wrist_below_hip = wrist_y > hip_y if hip_in_frame else wrist_y > 0.70
    wrist_shoulder_diff = shoulder_y - wrist_y  # positive when wrist is higher

    # Elbow position relative to shoulder (image-space)
    # Negative = elbow above shoulder (typical in back-squat bar grip)
    elbow_vs_shoulder_y = elbow_y - shoulder_y  # positive = elbow lower

    # Torso horizontality: small value = more horizontal (bench press)
    body_horizontal_score = abs(shoulder_y - hip_y) if hip_in_frame else 1.0
    body_center_y = (shoulder_y + hip_y) / 2.0 if hip_in_frame else shoulder_y + 0.15

    # 2-D torso inclination using world landmarks when available,
    # falling back to normalised-coordinate approximation.
    if use_world and wlms is not None:
        # world_landmarks: y is negative upward (hip-centred, metres).
        # shoulder is above hip so wlm_shoulder.y < wlm_hip.y.
        wlm_shoulder_y = (wlms[LEFT_SHOULDER]["y"] + wlms[RIGHT_SHOULDER]["y"]) / 2.0
        wlm_hip_y = (wlms[LEFT_HIP]["y"] + wlms[RIGHT_HIP]["y"]) / 2.0
        wlm_shoulder_x = (wlms[LEFT_SHOULDER]["x"] + wlms[RIGHT_SHOULDER]["x"]) / 2.0
        wlm_hip_x = (wlms[LEFT_HIP]["x"] + wlms[RIGHT_HIP]["x"]) / 2.0
        wdx = wlm_shoulder_x - wlm_hip_x
        wdy = wlm_shoulder_y - wlm_hip_y  # negative when shoulder is above hip
        torso_incl_2d = math.degrees(math.atan2(abs(wdx), abs(wdy) + 1e-9))
    else:
        shoulder_x_mid = (lms[LEFT_SHOULDER]["x"] + lms[RIGHT_SHOULDER]["x"]) / 2.0
        hip_x_mid = (lms[LEFT_HIP]["x"] + lms[RIGHT_HIP]["x"]) / 2.0
        dx = shoulder_x_mid - hip_x_mid
        dy = shoulder_y - hip_y
        torso_incl_2d = math.degrees(math.atan2(abs(dx), abs(dy) + 1e-9))

    return {
        "lower_body_visible": lower_body_visible,
        "upper_body_visible": upper_body_visible,
        "hip_in_frame": hip_in_frame,
        "avg_elbow": avg_elbow,
        "avg_shoulder_angle": avg_shoulder_angle,
        "avg_hip_angle": avg_hip_angle,
        "avg_knee_angle": avg_knee_angle,
        "avg_trunk_angle": avg_trunk_angle,
        "wrist_above_shoulder": wrist_above_shoulder,
        "wrist_above_nose": wrist_above_nose,
        "wrist_below_hip": wrist_below_hip,
        "wrist_shoulder_diff": wrist_shoulder_diff,
        "elbow_vs_shoulder_y": elbow_vs_shoulder_y,
        "body_horizontal_score": body_horizontal_score,
        "body_center_y": body_center_y,
        "torso_incl_2d": torso_incl_2d,
    }


# ---------------------------------------------------------------------------
# Classification rules
# ---------------------------------------------------------------------------


def _classify_features(f: dict) -> tuple[str, float]:
    """Priority-ordered rule classifier.

    Priority:
      1. Bench Press  (most geometrically distinct - horizontal body)
      2. OHP          (wrists overhead)
      3. Deadlift / Squat using lower-body angles when visible
      4. Upper-body-only fallback when lower body is not visible

    Returns:
        (exercise_name, confidence) tuple.
    """

    # ------------------------------------------------------------------
    # 1. BENCH PRESS
    #    Lying-down: shoulder-to-hip Y distance very small AND body is
    #    centred in the frame vertically.
    # ------------------------------------------------------------------
    if f["body_horizontal_score"] < 0.12 and 0.3 < f["body_center_y"] < 0.7:
        conf = 0.9 - f["body_horizontal_score"] * 2
        return ("Bench Press", min(0.95, max(0.75, conf)))

    # ------------------------------------------------------------------
    # 2. OHP
    #    Wrists above shoulders with arms extended, or wrists above nose.
    # ------------------------------------------------------------------
    if f["wrist_above_shoulder"] and f["avg_elbow"] > 130:
        conf = 0.85 + f["wrist_shoulder_diff"] * 0.5
        return ("OHP", min(0.95, conf))

    if f["wrist_above_nose"] and f["avg_elbow"] > 110:
        return ("OHP", 0.80)

    # OHP start/descent: wrists near shoulders + elbows bent + upright torso
    if (
        abs(f["wrist_shoulder_diff"]) < 0.08
        and f["avg_elbow"] < 100
        and f["torso_incl_2d"] < 25
        and f["body_horizontal_score"] > 0.2
    ):
        return ("OHP", 0.72)

    # ------------------------------------------------------------------
    # 3. DEADLIFT / SQUAT with lower-body landmarks
    # ------------------------------------------------------------------
    if f["lower_body_visible"]:
        knee = f["avg_knee_angle"]
        torso = f["torso_incl_2d"]

        # Deadlift: wrists below hips + forward torso lean + knees not deep
        if f["wrist_below_hip"] and torso > 15 and knee > 120:
            conf = 0.75 + min(0.15, torso / 100)
            return ("Deadlift", min(0.92, conf))

        # Squat: deep knee bend
        if knee < 120:
            conf = 0.75 + (120 - knee) / 120 * 0.2
            return ("Squat", min(0.95, conf))

        # Deadlift lockout: standing but torso slightly inclined
        if 10 < torso < 70 and knee > 140:
            return ("Deadlift", 0.72)

        # Squat top position: knees moderately bent + upright torso
        hip = f["avg_hip_angle"] if f["avg_hip_angle"] is not None else 180
        if knee < 160 and hip < 160 and torso < 40:
            conf = 0.65 + (160 - knee) / 160 * 0.15
            return ("Squat", conf)

    # ------------------------------------------------------------------
    # 4. UPPER-BODY-ONLY FALLBACK (lower body not visible / cut off)
    #
    # When only the upper body is visible we infer exercise type from
    # arm position, elbow angle, torso inclination and wrist height.
    #
    #  Back-Squat bar grip:
    #    - Elbows point upward/backward (elbow_vs_shoulder_y <= 0)
    #    - Elbows bent (avg_elbow < 120)
    #    - Torso mostly upright (torso_incl_2d < 35)
    #    - Wrists near or behind shoulders (shoulder_angle large)
    #    - Wrists NOT above nose (not OHP)
    #
    #  Deadlift setup / pull:
    #    - Arms hang straight down (elbow_vs_shoulder_y > 0)
    #    - Elbows nearly straight (avg_elbow > 140)
    #    - Torso inclined forward (torso_incl_2d > 15)
    #    - Wrists low in frame (wrist_below_hip or wrist_y > 0.60)
    #
    # ------------------------------------------------------------------
    else:
        torso = f["torso_incl_2d"]
        elbow = f["avg_elbow"]
        shoulder_angle = f["avg_shoulder_angle"]
        elbow_drop = f["elbow_vs_shoulder_y"]  # positive = elbow below shoulder

        # --- Squat (back-squat bar grip) ---
        squat_score = 0.0
        if elbow_drop <= 0.0:              # elbow at or above shoulder level
            squat_score += 0.35
        elif elbow_drop < 0.05:            # elbow just below shoulder
            squat_score += 0.15
        if elbow < 110:                    # elbows clearly bent (bar on traps)
            squat_score += 0.30
        elif elbow < 130:                  # moderately bent
            squat_score += 0.15
        if torso < 30:                     # upright torso
            squat_score += 0.20
        elif torso < 45:
            squat_score += 0.08
        if shoulder_angle > 55:            # arms pulled back/up into bar
            squat_score += 0.15
        if not f["wrist_above_shoulder"]:  # wrists not overhead (rules out OHP)
            squat_score += 0.10
        if not f["wrist_above_nose"]:      # double-check not OHP
            squat_score += 0.05

        # --- Deadlift ---
        dl_score = 0.0
        if elbow_drop > 0.08:              # elbows clearly below shoulder (hanging)
            dl_score += 0.30
        elif elbow_drop > 0.02:
            dl_score += 0.15
        if elbow > 155:                    # arms nearly fully straight
            dl_score += 0.35
        elif elbow > 140:
            dl_score += 0.20
        if f["wrist_below_hip"]:           # wrists below hip (hanging grip)
            dl_score += 0.25
        if torso > 20:                     # forward lean
            dl_score += 0.15
        elif torso > 10:
            dl_score += 0.07

        # Strong squat signal
        if squat_score >= 0.55 and squat_score > dl_score + 0.10:
            conf = min(0.85, 0.55 + squat_score * 0.45)
            return ("Squat", conf)

        # Strong deadlift signal
        if dl_score >= 0.55 and dl_score > squat_score + 0.10:
            conf = min(0.85, 0.55 + dl_score * 0.45)
            return ("Deadlift", conf)

        # One clearly wins even without the margin
        if squat_score >= 0.45 and squat_score > dl_score:
            return ("Squat", min(0.72, 0.45 + squat_score * 0.40))

        if dl_score >= 0.45 and dl_score > squat_score:
            return ("Deadlift", min(0.72, 0.45 + dl_score * 0.40))

        # Weak signal
        if squat_score > 0.30 and squat_score >= dl_score:
            return ("Squat", 0.50)

        if dl_score > 0.30 and dl_score > squat_score:
            return ("Deadlift", 0.50)

    return ("Unknown", 0.0)


# ---------------------------------------------------------------------------
# Classifier class
# ---------------------------------------------------------------------------


class ExerciseClassifier:
    """Multi-angle barbell exercise classifier.

    Uses world_landmarks (3-D metric) for view-invariant angle features
    plus EMA time-axis smoothing and transition hysteresis.

    Supports partial-body inference (upper body only) when lower-body
    landmarks have low visibility.
    """

    _LABELS = ["Bench Press", "Deadlift", "OHP", "Squat", "Unknown"]
    _EMA_ALPHA = 0.35       # higher = more responsive to latest frame
    _MIN_SWITCH_FRAMES = 4  # consecutive frames needed before label change

    def __init__(self) -> None:
        self._smoothed_label = "Unknown"
        self._pending_label = "Unknown"
        self._pending_count = 0
        self._ema_scores: dict[str, float] = {k: 0.0 for k in self._LABELS}

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def classify(
        self,
        landmarks: list[dict],
        world_landmarks: list[dict] | None = None,
    ) -> tuple[str, float]:
        """Classify an exercise from pose landmarks.

        Args:
            landmarks: 33 normalised landmark dicts (x, y, z, visibility).
            world_landmarks: Optional 33 metric-space landmark dicts.
                When provided they are used for view-invariant 3-D angles.
                Passing ``None`` falls back to normalised coordinates.

        Returns:
            ``(exercise_name, confidence)`` where *exercise_name* is one of
            ``"Bench Press"``, ``"Squat"``, ``"Deadlift"``, ``"OHP"``,
            ``"Unknown"``; and *confidence* is a float in ``[0.0, 1.0]``.
        """
        if len(landmarks) != _REQUIRED_LANDMARKS:
            return ("Unknown", 0.0)

        try:
            features = _extract_features(landmarks, world_landmarks)
        except Exception:
            return (self._smoothed_label, 0.0)

        raw_label, raw_conf = _classify_features(features)

        # EMA update for each label
        for label in self._LABELS:
            score = raw_conf if label == raw_label else 0.0
            self._ema_scores[label] = (
                self._EMA_ALPHA * score
                + (1.0 - self._EMA_ALPHA) * self._ema_scores[label]
            )

        best_label = max(self._ema_scores, key=lambda k: self._ema_scores[k])
        best_conf = self._ema_scores[best_label]

        # Transition hysteresis
        if best_label != self._smoothed_label:
            if best_label == self._pending_label:
                self._pending_count += 1
            else:
                self._pending_label = best_label
                self._pending_count = 1

            if self._pending_count >= self._MIN_SWITCH_FRAMES:
                self._smoothed_label = best_label
                self._pending_count = 0
        else:
            self._pending_count = 0

        return (self._smoothed_label, min(0.95, best_conf * 1.2))

    def reset(self) -> None:
        """Reset internal state (call at session start)."""
        self._smoothed_label = "Unknown"
        self._pending_label = "Unknown"
        self._pending_count = 0
        self._ema_scores = {k: 0.0 for k in self._LABELS}
