"""Errors returned as {"error": {"code": ..., "message": ...}}. Messages never contain resume text.

Two deliberate protections beyond the obvious ApiError handler, both found by testing rather
than assumption (see docs/privacy-audit.md):

1. FastAPI's default handler for a request-body validation failure echoes the submitted field
   value back in the response (pydantic's `input`). If a client ever sent resume or JD text in
   a field that failed type validation, that text would come back in the error body. We install
   our own handler that reports only the field path and error type, never the value.

2. Starlette always re-raises an unhandled exception after any exception handler runs, "to
   allow servers to log the error" (see starlette.middleware.errors.ServerErrorMiddleware) —
   registering `@app.exception_handler(Exception)` controls the HTTP response but does not stop
   that re-raise, so a real deployment's ASGI server would still log the raw exception, message
   and all. A `BaseHTTPMiddleware` sits a layer further out and can swallow the exception before
   Starlette's own handling ever sees it, so nothing escapes to be logged uncontrolled. We log
   only the exception's type and the request path, the same rule `app/api/tasks.py` already
   applies to background task failures.
"""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.storage.base import NotFoundError

logger = logging.getLogger(__name__)


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class _SanitizeUnhandledErrorsMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        try:
            return await call_next(request)
        except Exception as exc:
            logger.error("request.failed method=%s path=%s error=%s", request.method, request.url.path, type(exc).__name__)
            return JSONResponse(
                status_code=500,
                content={"error": {"code": "internal_error", "message": "Something went wrong. Try again."}},
            )


def install_error_handlers(app: FastAPI) -> None:
    app.add_middleware(_SanitizeUnhandledErrorsMiddleware)

    @app.exception_handler(ApiError)
    async def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"error": {"code": exc.code, "message": exc.message}})

    @app.exception_handler(NotFoundError)
    async def handle_not_found(request: Request, exc: NotFoundError) -> JSONResponse:
        # Also raised for records owned by someone else, so ids cannot be probed.
        return JSONResponse(status_code=404, content={"error": {"code": "not_found", "message": str(exc)}})

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        # Never echo back `exc.errors()`'s "input" field: it holds exactly what the client sent,
        # which could be resume or JD text submitted in the wrong shape.
        fields = sorted({".".join(str(p) for p in e["loc"] if p != "body") for e in exc.errors()})
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "invalid_request",
                    "message": f"Check these fields and try again: {', '.join(fields)}.",
                }
            },
        )
