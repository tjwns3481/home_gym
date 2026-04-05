"""Tests for python/camera/discovery.py - OpenCV camera device enumeration.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_camera_discovery.py
"""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from unittest.mock import patch, MagicMock


# ---------------------------------------------------------------------------
# Unit tests for enumerate_cameras (pure logic, mocked OpenCV)
# ---------------------------------------------------------------------------

class TestEnumerateCameras:
    """Tests for camera.discovery.enumerate_cameras."""

    def test_returns_list(self):
        """enumerate_cameras always returns a list."""
        from camera.discovery import enumerate_cameras

        with patch("camera.discovery.cv2") as mock_cv2:
            # Simulate no cameras available
            cap = MagicMock()
            cap.isOpened.return_value = False
            mock_cv2.VideoCapture.return_value = cap

            result = enumerate_cameras()
            assert isinstance(result, list)

    def test_empty_list_when_no_cameras(self):
        """Returns empty list when no camera indices open successfully."""
        from camera.discovery import enumerate_cameras

        with patch("camera.discovery.cv2") as mock_cv2:
            cap = MagicMock()
            cap.isOpened.return_value = False
            mock_cv2.VideoCapture.return_value = cap

            result = enumerate_cameras()
            assert result == []

    def test_single_camera_returned(self):
        """Returns one entry when only index 0 opens."""
        from camera.discovery import enumerate_cameras

        def fake_video_capture(index):
            cap = MagicMock()
            cap.isOpened.return_value = (index == 0)
            cap.get.side_effect = lambda prop: {
                3: 640.0,  # CAP_PROP_FRAME_WIDTH
                4: 480.0,  # CAP_PROP_FRAME_HEIGHT
            }.get(prop, 0.0)
            return cap

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.side_effect = fake_video_capture
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            result = enumerate_cameras()

        assert len(result) == 1
        assert result[0]["id"] == "0"
        assert result[0]["name"] == "Camera 0"
        assert result[0]["resolution"] == "640x480"

    def test_multiple_cameras_returned(self):
        """Returns multiple entries when indices 0 and 1 open successfully."""
        from camera.discovery import enumerate_cameras

        def fake_video_capture(index):
            cap = MagicMock()
            cap.isOpened.return_value = (index in (0, 1))
            cap.get.side_effect = lambda prop: {
                3: 1280.0,
                4: 720.0,
            }.get(prop, 0.0)
            return cap

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.side_effect = fake_video_capture
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            result = enumerate_cameras()

        assert len(result) == 2
        ids = [d["id"] for d in result]
        assert "0" in ids
        assert "1" in ids

    def test_each_device_has_required_fields(self):
        """Each device dict contains id, name, and resolution."""
        from camera.discovery import enumerate_cameras

        def fake_video_capture(index):
            cap = MagicMock()
            cap.isOpened.return_value = (index == 0)
            cap.get.side_effect = lambda prop: {3: 320.0, 4: 240.0}.get(prop, 0.0)
            return cap

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.side_effect = fake_video_capture
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            result = enumerate_cameras()

        assert len(result) == 1
        device = result[0]
        assert "id" in device
        assert "name" in device
        assert "resolution" in device

    def test_camera_is_released_after_probe(self):
        """VideoCapture.release() is called for each opened camera."""
        from camera.discovery import enumerate_cameras

        caps = []

        def fake_video_capture(index):
            cap = MagicMock()
            cap.isOpened.return_value = (index == 0)
            cap.get.side_effect = lambda prop: {3: 640.0, 4: 480.0}.get(prop, 0.0)
            caps.append(cap)
            return cap

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.side_effect = fake_video_capture
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            enumerate_cameras()

        for cap in caps:
            if cap.isOpened.return_value:
                cap.release.assert_called_once()

    def test_resolution_format(self):
        """Resolution string is formatted as WIDTHxHEIGHT."""
        from camera.discovery import enumerate_cameras

        def fake_video_capture(index):
            cap = MagicMock()
            cap.isOpened.return_value = (index == 0)
            cap.get.side_effect = lambda prop: {3: 1920.0, 4: 1080.0}.get(prop, 0.0)
            return cap

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.side_effect = fake_video_capture
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            result = enumerate_cameras()

        assert result[0]["resolution"] == "1920x1080"

    def test_probes_indices_zero_through_nine(self):
        """enumerate_cameras probes exactly indices 0-9."""
        from camera.discovery import enumerate_cameras

        with patch("camera.discovery.cv2") as mock_cv2:
            cap = MagicMock()
            cap.isOpened.return_value = False
            mock_cv2.VideoCapture.return_value = cap

            enumerate_cameras()

        calls = [c.args[0] for c in mock_cv2.VideoCapture.call_args_list]
        assert calls == list(range(10))


# ---------------------------------------------------------------------------
# Integration: list_cameras command dispatched via handle_command
# ---------------------------------------------------------------------------

class TestListCamerasCommand:
    """Tests that ml_pipeline routes 'list_cameras' correctly."""

    def setup_method(self):
        from ml_pipeline import handle_command
        from protocol import Request
        self.handle_command = handle_command
        self.Request = Request

    def _make_request(self, command: str = "list_cameras") -> object:
        return self.Request(
            request_id="req-cam-001",
            command=command,
            timestamp=1700000020000,
            payload={},
        )

    def test_list_cameras_returns_success(self):
        """list_cameras command returns status='success'."""
        def fake_enumerate(*, refresh: bool = False):
            return []

        with patch("camera.discovery.enumerate_cameras", fake_enumerate):
            with patch("ml_pipeline.enumerate_cameras", fake_enumerate):
                response = self.handle_command(self._make_request())

        assert response.status == "success"

    def test_list_cameras_data_has_cameras_key(self):
        """Response data contains a 'cameras' key with a list."""
        fake_devices = [
            {"id": "0", "name": "Camera 0", "resolution": "640x480"}
        ]

        with patch("ml_pipeline.enumerate_cameras", return_value=fake_devices):
            response = self.handle_command(self._make_request())

        assert response.status == "success"
        assert "cameras" in (response.data or {})
        assert isinstance(response.data["cameras"], list)

    def test_list_cameras_returns_device_data(self):
        """Response cameras list contains expected device entries."""
        fake_devices = [
            {"id": "0", "name": "Camera 0", "resolution": "1280x720"},
            {"id": "1", "name": "Camera 1", "resolution": "640x480"},
        ]

        with patch("ml_pipeline.enumerate_cameras", return_value=fake_devices):
            response = self.handle_command(self._make_request())

        cameras = response.data["cameras"]
        assert len(cameras) == 2
        assert cameras[0]["id"] == "0"
        assert cameras[1]["id"] == "1"

    def test_list_cameras_empty_when_no_devices(self):
        """Response cameras list is empty when no cameras are found."""
        with patch("ml_pipeline.enumerate_cameras", return_value=[]):
            response = self.handle_command(self._make_request())

        assert response.data["cameras"] == []

    def test_list_cameras_passes_refresh_false_by_default(self):
        """list_cameras passes refresh=False when payload has no 'refresh' key."""
        calls = []

        def tracking_enumerate(*, refresh=False):
            calls.append(refresh)
            return []

        with patch("ml_pipeline.enumerate_cameras", tracking_enumerate):
            response = self.handle_command(self._make_request())

        assert response.status == "success"
        assert calls == [False]

    def test_list_cameras_passes_refresh_true_when_requested(self):
        """list_cameras passes refresh=True when payload contains refresh=true."""
        calls = []

        def tracking_enumerate(*, refresh=False):
            calls.append(refresh)
            return []

        request = self.Request(
            request_id="req-cam-002",
            command="list_cameras",
            timestamp=1700000030000,
            payload={"refresh": True},
        )

        with patch("ml_pipeline.enumerate_cameras", tracking_enumerate):
            response = self.handle_command(request)

        assert response.status == "success"
        assert calls == [True]


# ---------------------------------------------------------------------------
# Caching behaviour
# ---------------------------------------------------------------------------

class TestEnumerateCamerasCaching:
    """Tests for the module-level cache in camera.discovery."""

    def setup_method(self):
        """Reset cache before every test to guarantee isolation."""
        from camera.discovery import clear_cache
        clear_cache()

    def teardown_method(self):
        """Reset cache after every test."""
        from camera.discovery import clear_cache
        clear_cache()

    def _make_cap(self, opened: bool = True):
        cap = MagicMock()
        cap.isOpened.return_value = opened
        cap.get.side_effect = lambda prop: {3: 640.0, 4: 480.0}.get(prop, 0.0)
        return cap

    def test_second_call_uses_cache_not_opencv(self):
        """A second call without refresh=True must not call VideoCapture again."""
        from camera.discovery import enumerate_cameras

        cap = self._make_cap(opened=True)

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.return_value = cap
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            first = enumerate_cameras()
            call_count_after_first = mock_cv2.VideoCapture.call_count

            second = enumerate_cameras()
            call_count_after_second = mock_cv2.VideoCapture.call_count

        assert call_count_after_second == call_count_after_first, (
            "VideoCapture should not be called again on second call without refresh"
        )
        assert first == second

    def test_refresh_true_re_probes_opencv(self):
        """refresh=True must bypass the cache and call VideoCapture again."""
        from camera.discovery import enumerate_cameras

        cap = self._make_cap(opened=False)

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.return_value = cap
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            enumerate_cameras()
            call_count_after_first = mock_cv2.VideoCapture.call_count

            enumerate_cameras(refresh=True)
            call_count_after_refresh = mock_cv2.VideoCapture.call_count

        assert call_count_after_refresh > call_count_after_first, (
            "VideoCapture should be called again after refresh=True"
        )

    def test_clear_cache_forces_re_probe(self):
        """clear_cache() followed by enumerate_cameras() must probe again."""
        from camera.discovery import enumerate_cameras, clear_cache

        cap = self._make_cap(opened=False)

        with patch("camera.discovery.cv2") as mock_cv2:
            mock_cv2.VideoCapture.return_value = cap
            mock_cv2.CAP_PROP_FRAME_WIDTH = 3
            mock_cv2.CAP_PROP_FRAME_HEIGHT = 4

            enumerate_cameras()
            call_count_after_first = mock_cv2.VideoCapture.call_count

            clear_cache()
            enumerate_cameras()
            call_count_after_clear = mock_cv2.VideoCapture.call_count

        assert call_count_after_clear > call_count_after_first
