"""pytest configuration for python/tests.

Pre-loads cv2 and numpy into sys.modules before any test patches run.
This prevents patch.dict("sys.modules", ...) from evicting cv2 on context
exit and triggering the cv2.gapi.wip.draw.Text AttributeError on re-import
(a known issue with opencv-python 4.10.x).
"""

import cv2  # noqa: F401 - keep cv2 anchored in sys.modules for all tests
import numpy  # noqa: F401
import pytest


@pytest.fixture(autouse=True)
def reset_camera_cache():
    """Clear the camera discovery cache before and after each test.

    Without this, the first test that calls enumerate_cameras() caches an
    empty list (no real camera in CI), and subsequent tests that mock cv2
    still get the cached empty list instead of exercising their mock.
    """
    from camera import discovery
    discovery.clear_cache()
    yield
    discovery.clear_cache()
