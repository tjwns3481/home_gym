"""HomeLift ML Pipeline - Python Sidecar Entry Point

Communicates with Tauri via stdin/stdout JSON protocol.
Each line on stdin is a JSON request, each line on stdout is a JSON response.
"""

import sys
import json
from pydantic import BaseModel
from typing import Optional


class Request(BaseModel):
    request_id: str
    command: str
    timestamp: int
    payload: dict = {}


class Response(BaseModel):
    request_id: str
    status: str  # "success" | "error"
    timestamp: int
    data: Optional[dict] = None
    error_code: Optional[str] = None
    error_message: Optional[str] = None


def handle_command(request: Request) -> Response:
    """Route commands to handlers."""
    import time

    handlers = {
        "ping": lambda r: Response(
            request_id=r.request_id,
            status="success",
            timestamp=int(time.time() * 1000),
            data={"message": "pong"},
        ),
        # TODO: Add handlers in P4
        # "init_camera": handle_init_camera,
        # "process_frame": handle_process_frame,
        # "close_camera": handle_close_camera,
        # "list_cameras": handle_list_cameras,
    }

    handler = handlers.get(request.command)
    if handler:
        return handler(request)

    return Response(
        request_id=request.request_id,
        status="error",
        timestamp=int(time.time() * 1000),
        error_code="UNKNOWN_COMMAND",
        error_message=f"Unknown command: {request.command}",
    )


def main():
    """Main loop: read JSON from stdin, write JSON to stdout."""
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue

        try:
            request = Request.model_validate_json(line)
            response = handle_command(request)
        except Exception as e:
            import time

            response = Response(
                request_id="unknown",
                status="error",
                timestamp=int(time.time() * 1000),
                error_code="PARSE_ERROR",
                error_message=str(e),
            )

        sys.stdout.write(response.model_dump_json() + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
