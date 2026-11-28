# Privacy audit: resume and JD text in logs, analytics, and error reports

Date: 2026-11-23. Scope: the whole backend (`backend/app/`) and the frontend's handling of
server errors. Re-run this whenever a new log line, exception message, or error response is
added — "no resume text leaves the request/response cycle it belongs to" is a standing rule,
not a one-time fix.

## What was checked

- Every `logger.*` and `print(` call in the codebase (3 total, all in the backend; the frontend
  has none that touch resume/JD content).
- Every `raise ...Error(...)` / `ApiError(...)` call site, for f-strings that might embed a
  bullet's, section's, or JD's actual text rather than an id or a category label.
- What FastAPI/Starlette does by default with (a) a request body that fails pydantic validation
  and (b) an exception a route doesn't catch — verified by causing each and inspecting the
  actual response body and the actual log output, not by reading documentation alone.
- Analytics: there is no analytics integration anywhere in this codebase (no Segment, Mixpanel,
  PostHog, or similar). Nothing to audit there yet; if one is added later, this file should gain
  a section for it and the same rule applies — never send resume/JD content as an event property.

## Findings and fixes

### 1. Confirmed clean: application-level logging and exception messages

The only three `logger.*` calls in the codebase:

- `app/llm/client.py` — logs the prompt **name** (e.g. `"jd_analysis"`), not the rendered prompt,
  on a retry.
- `app/api/tasks.py` — logs a background task's `kind`, `id`, and the failing exception's **type
  name** only, never `str(exc)`.
- `app/main.py` — a static startup warning about `AUTH_MODE=dev`, no request data.

Every `ApiError`/service exception message was checked; all of them embed only ids (bullet ids,
section ids, requirement ids), counts, or fixed category labels (e.g. "a run contains a field,
image or other non-text element") — never a block's, bullet's, or JD's actual text. This was
true before this audit and remains true; see `tests/test_llm_client.py` and `tests/test_fact_check.py`
for the tests that already covered the LLM client specifically.

### 2. Fixed: FastAPI's default validation-error response echoed the submitted value

`RequestValidationError`'s default handler returns pydantic's `errors()` output as-is, which
includes an `"input"` field holding exactly what the client sent for the field that failed
validation. Reproduced directly: a `POST /jobs` whose `company` field was the wrong JSON type
returned that field's full value, verbatim, in the 422 body. In principle a client bug (not
server code) would have to send resume/JD text in a field of the wrong shape for this to surface
real content, but the server had no control over it either way — a defense-in-depth gap.

**Fix:** `app/api/errors.py` now installs a `RequestValidationError` handler that reports only
the field path and a generic message, never the value. Covered by
`tests/test_privacy.py::test_validation_error_never_echoes_the_submitted_value`.

### 3. Fixed: an unhandled exception in a synchronous route was logged by the ASGI server, uncontrolled

This was the more structural finding. Starlette's `ServerErrorMiddleware` always re-raises an
unhandled exception after giving any registered handler a chance to respond — specifically "to
allow servers to log the error" (its own comment). That means even a registered
`@app.exception_handler(Exception)` only controls the **HTTP response**; the raw exception
(message and traceback) still propagates out to whatever is running the app — in production,
uvicorn's own exception logging, which is uncontrolled and would include the exception's full
message. Verified directly: with only an `exception_handler(Exception)` registered, a deliberately
raised exception still propagated past it to the caller; the client response was fine, but
nothing stopped the raw exception from reaching a server-side logger.

Routes that call services synchronously — upload, profile correction, version creation,
duplication — are the ones this could matter for, since they touch resume content directly and
don't have the same "log type-name only" wrapper `app/api/tasks.py` gives background work.

**Fix:** `app/api/errors.py` adds `_SanitizeUnhandledErrorsMiddleware`, a `BaseHTTPMiddleware`
that catches any exception a route doesn't handle, logs only its **type name** and the request
path (the same rule as the background-task path), and returns a generic 500 — before Starlette's
own layer ever sees an exception to re-raise. Verified directly: with the middleware installed,
nothing propagates past it at all. Covered by
`tests/test_privacy.py::test_an_unhandled_exception_never_logs_its_message`.

## What this doesn't cover

- A third-party library (python-docx, lxml) could in principle raise an exception whose message
  embeds file content on some malformed input we haven't seen. Finding #3's fix means that, even
  so, nothing escapes to an uncontrolled log sink — but the type-name-only log line won't tell a
  developer *what* went wrong, only that something did. That's an intentional trade-off for
  privacy over debuggability; if it becomes a problem, the right fix is a redaction function
  applied to the exception message before logging it, not logging the message as-is.
- This audit is backend-only. If the frontend ever logs to a browser error-reporting service
  (Sentry, etc.), it would need the same review before resume/JD content could reach it; today it
  doesn't send anything anywhere except this app's own API.
