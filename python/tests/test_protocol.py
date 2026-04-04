"""Tests for python/protocol.py - JSON Request/Response protocol.

TDD Phase: RED → GREEN → REFACTOR
Run with: pytest python/tests/test_protocol.py
"""

import json
import sys
import os

# Ensure the python/ directory is on sys.path so we can import protocol
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from pydantic import ValidationError

from protocol import (
    Request,
    Response,
    make_success,
    make_error,
    parse_request,
    serialize_response,
)


# ---------------------------------------------------------------------------
# Request parsing
# ---------------------------------------------------------------------------

class TestRequestParsing:
    def test_parse_valid_request(self):
        """A well-formed JSON line is parsed into a Request."""
        line = json.dumps({
            "request_id": "req-001",
            "command": "ping",
            "timestamp": 1700000000000,
            "payload": {},
        })
        request = parse_request(line)
        assert request.request_id == "req-001"
        assert request.command == "ping"
        assert request.timestamp == 1700000000000
        assert request.payload == {}

    def test_parse_request_with_payload(self):
        """Payload fields are preserved as-is."""
        line = json.dumps({
            "request_id": "req-002",
            "command": "init_camera",
            "timestamp": 1700000001000,
            "payload": {"device_id": 0, "width": 640, "height": 480},
        })
        request = parse_request(line)
        assert request.payload["device_id"] == 0
        assert request.payload["width"] == 640

    def test_parse_request_defaults_payload_to_empty_dict(self):
        """If payload is omitted, it defaults to {}."""
        line = json.dumps({
            "request_id": "req-003",
            "command": "ping",
            "timestamp": 1700000002000,
        })
        request = parse_request(line)
        assert request.payload == {}

    def test_parse_request_missing_required_fields_raises(self):
        """Missing required fields raise a ValidationError."""
        line = json.dumps({"command": "ping"})
        with pytest.raises(ValidationError):
            parse_request(line)

    def test_parse_request_invalid_json_raises(self):
        """Non-JSON input raises an error."""
        with pytest.raises(Exception):
            parse_request("not valid json {{{")


# ---------------------------------------------------------------------------
# Response construction
# ---------------------------------------------------------------------------

class TestResponseConstruction:
    def test_make_success_sets_status(self):
        """make_success produces a response with status='success'."""
        response = make_success("req-010", {"message": "pong"})
        assert response.status == "success"
        assert response.request_id == "req-010"
        assert response.data == {"message": "pong"}
        assert response.error_code is None
        assert response.error_message is None

    def test_make_success_timestamp_is_positive(self):
        """Timestamp is a positive integer (milliseconds)."""
        response = make_success("req-011", {})
        assert response.timestamp > 0

    def test_make_error_sets_status(self):
        """make_error produces a response with status='error'."""
        response = make_error("req-020", "UNKNOWN_COMMAND", "Unknown command: foo")
        assert response.status == "error"
        assert response.request_id == "req-020"
        assert response.error_code == "UNKNOWN_COMMAND"
        assert response.error_message == "Unknown command: foo"
        assert response.data is None

    def test_make_error_timestamp_is_positive(self):
        """Timestamp is a positive integer (milliseconds)."""
        response = make_error("req-021", "ERR", "msg")
        assert response.timestamp > 0


# ---------------------------------------------------------------------------
# Serialization
# ---------------------------------------------------------------------------

class TestResponseSerialization:
    def test_serialize_response_is_valid_json(self):
        """serialize_response returns a valid JSON string."""
        response = make_success("req-030", {"key": "value"})
        line = serialize_response(response)
        parsed = json.loads(line)
        assert parsed["request_id"] == "req-030"
        assert parsed["status"] == "success"

    def test_serialize_response_no_trailing_newline(self):
        """The returned string does NOT include a newline."""
        response = make_success("req-031", {})
        line = serialize_response(response)
        assert "\n" not in line

    def test_serialize_error_response(self):
        """Error responses are serialized with error fields."""
        response = make_error("req-032", "PARSE_ERROR", "bad input")
        line = serialize_response(response)
        parsed = json.loads(line)
        assert parsed["status"] == "error"
        assert parsed["error_code"] == "PARSE_ERROR"
        assert parsed["error_message"] == "bad input"
        assert parsed["data"] is None

    def test_round_trip_request(self):
        """A Request can be serialized and reparsed losslessly."""
        original = json.dumps({
            "request_id": "req-040",
            "command": "ping",
            "timestamp": 1700000005000,
            "payload": {"foo": "bar"},
        })
        request = parse_request(original)
        assert request.command == "ping"
        assert request.payload == {"foo": "bar"}


# ---------------------------------------------------------------------------
# Full pipeline integration
# ---------------------------------------------------------------------------

class TestCommandDispatch:
    """Integration tests using ml_pipeline's handle_command."""

    def setup_method(self):
        from ml_pipeline import handle_command
        self.handle_command = handle_command

    def test_ping_command_returns_pong(self):
        """The 'ping' command returns data={'message': 'pong'}."""
        request = Request(
            request_id="req-100",
            command="ping",
            timestamp=1700000010000,
            payload={},
        )
        response = self.handle_command(request)
        assert response.status == "success"
        assert response.data == {"message": "pong"}
        assert response.request_id == "req-100"

    def test_unknown_command_returns_error(self):
        """An unrecognised command returns status='error' with UNKNOWN_COMMAND."""
        request = Request(
            request_id="req-101",
            command="does_not_exist",
            timestamp=1700000011000,
            payload={},
        )
        response = self.handle_command(request)
        assert response.status == "error"
        assert response.error_code == "UNKNOWN_COMMAND"
        assert "does_not_exist" in (response.error_message or "")
