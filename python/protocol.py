"""HomeLift Python Sidecar - JSON Protocol Types

Defines the Request/Response types for stdin/stdout JSON communication
between the Tauri Rust backend and this Python sidecar.

Protocol:
  - Each line on stdin is a JSON-encoded Request
  - Each line on stdout is a JSON-encoded Response
  - One request per line, one response per line
  - Lines are newline-delimited (\n)
"""

import time
from typing import Any, Optional
from pydantic import BaseModel, Field


class Request(BaseModel):
    """Incoming request from Tauri Rust backend via stdin."""

    request_id: str = Field(..., description="Unique request identifier")
    command: str = Field(..., description="Command name to execute")
    timestamp: int = Field(..., description="Unix timestamp in milliseconds")
    payload: dict[str, Any] = Field(
        default_factory=dict, description="Command-specific parameters"
    )


class Response(BaseModel):
    """Outgoing response to Tauri Rust backend via stdout."""

    request_id: str = Field(..., description="Echoed request_id from the matching request")
    status: str = Field(..., description="'success' or 'error'")
    timestamp: int = Field(..., description="Unix timestamp in milliseconds when response was created")
    data: Optional[dict[str, Any]] = Field(
        default=None, description="Response payload on success"
    )
    error_code: Optional[str] = Field(
        default=None, description="Machine-readable error code on failure"
    )
    error_message: Optional[str] = Field(
        default=None, description="Human-readable error message on failure"
    )


def make_success(request_id: str, data: dict[str, Any]) -> Response:
    """Create a success response."""
    return Response(
        request_id=request_id,
        status="success",
        timestamp=int(time.time() * 1000),
        data=data,
    )


def make_error(
    request_id: str,
    error_code: str,
    error_message: str,
) -> Response:
    """Create an error response."""
    return Response(
        request_id=request_id,
        status="error",
        timestamp=int(time.time() * 1000),
        error_code=error_code,
        error_message=error_message,
    )


def parse_request(line: str) -> Request:
    """Parse a JSON line into a Request. Raises ValidationError on bad input."""
    return Request.model_validate_json(line)


def serialize_response(response: Response) -> str:
    """Serialize a Response to a single JSON line (no trailing newline)."""
    return response.model_dump_json()
