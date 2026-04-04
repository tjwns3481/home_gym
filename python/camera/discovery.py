"""Camera device enumeration via OpenCV.

Probes VideoCapture indices 0-9 to discover connected camera devices.
Each discovered device is returned as a dict with id, name, and resolution.

Caching
-------
enumerate_cameras() caches the result after the first call.  Pass
refresh=True to discard the cache and re-probe (used when the user
navigates to the Settings screen).
"""

import cv2

_MAX_PROBE_INDEX = 10  # exclusive upper bound; probe indices 0..9

# Module-level cache; None means "not yet populated"
_camera_cache: list[dict] | None = None


def _probe_cameras() -> list[dict]:
    """Perform the actual OpenCV probe without touching the cache."""
    devices: list[dict] = []

    for index in range(_MAX_PROBE_INDEX):
        cap = cv2.VideoCapture(index)
        if cap.isOpened():
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            cap.release()
            devices.append(
                {
                    "id": str(index),
                    "name": f"Camera {index}",
                    "resolution": f"{width}x{height}",
                }
            )
        else:
            # Release even if not opened to be safe with some backends
            cap.release()

    return devices


def enumerate_cameras(*, refresh: bool = False) -> list[dict]:
    """Return a list of available camera devices detected by OpenCV.

    Probes VideoCapture indices 0 through 9. For each index that opens
    successfully, reads the reported frame resolution and appends an entry.
    The capture handle is released immediately after probing.

    Args:
        refresh: When True, discard the in-memory cache and re-probe all
                 indices. Intended for Settings-screen entry. Defaults to
                 False (use cached result when available).

    Returns:
        A list of dicts, each containing:
            id         (str) - index as string, e.g. "0"
            name       (str) - human-readable label, e.g. "Camera 0"
            resolution (str) - "WIDTHxHEIGHT", e.g. "640x480"

        Returns an empty list when no cameras are available.
    """
    global _camera_cache

    if refresh or _camera_cache is None:
        _camera_cache = _probe_cameras()

    return _camera_cache


def clear_cache() -> None:
    """Reset the module-level camera cache (useful in tests)."""
    global _camera_cache
    _camera_cache = None
