from pathlib import Path
from typing import Any

from fastapi import APIRouter, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

from app.analytics import capture
from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.errors import ApiError
from app.api.views import library_version
from app.schemas.api import ApplicationStatusUpdate, LibraryVersion, VersionCreate, VersionResponse
from app.services.pdf_export import PdfExportError, docx_to_pdf
from app.services.writing import apply_changes
from app.storage.repository import ResumeRecord, VersionRecord

router = APIRouter(prefix="/versions", tags=["versions"])

PDF_MEDIA_TYPE = "application/pdf"


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_version(body: VersionCreate, user: CurrentUser, services: Services) -> VersionResponse:
    resume = services.repo.resume(user.id, body.resume_id)
    services.repo.job(user.id, body.job_id)
    suggestions = services.repo.latest_suggestions(user.id, resume.id, body.job_id)
    if suggestions is None:
        raise ApiError(409, "no_suggestions", "Generate suggestions for this resume and job first.")

    # Rule 7: every change must be one the user approved. A bullet with no suggestion is
    # never accepted. "ai" text must match the suggestion exactly; "user" text is the
    # user's own edit and is taken as given (apply_changes still applies its own safety checks).
    offered = {s.bullet_id: s.suggested for s in suggestions.suggestions}
    authorship: dict[str, str] = {}
    for bullet_id, text in body.changes.items():
        if bullet_id not in offered:
            raise ApiError(422, "change_not_suggested", f"{bullet_id} was never suggested for this resume and job.")
        author = body.authorship.get(bullet_id, "ai")
        if author == "ai" and text != offered[bullet_id]:
            raise ApiError(
                422,
                "change_not_suggested",
                f"Change for {bullet_id} does not match the suggestion. Mark edited text as user-authored.",
            )
        authorship[bullet_id] = author

    export_key, warnings = await _export(services, resume, body.changes)
    version = services.repo.add_version(
        VersionRecord(
            owner_id=user.id,
            resume_id=resume.id,
            job_id=body.job_id,
            original_blob_key=resume.blob_key,
            change_set=dict(body.changes),
            authorship=authorship,
            export_blob_key=export_key,
            export_warnings=warnings,
        )
    )
    for bullet_id in offered:
        event = "suggestion_accepted" if bullet_id in body.changes else "suggestion_rejected"
        capture(user.id, event, {"resume_id": resume.id, "job_id": body.job_id, "bullet_id": bullet_id})
    capture(
        user.id,
        "version_saved",
        {"version_id": version.id, "resume_id": resume.id, "job_id": body.job_id, "accepted_count": len(body.changes)},
    )
    return _response(version)


@router.get("")
def list_versions(user: CurrentUser, services: Services) -> list[LibraryVersion]:
    """Every tailored version the user has created, newest first."""
    rows = []
    for version in services.repo.versions_for_owner(user.id):
        resume = services.repo.resume(user.id, version.resume_id)
        job = services.repo.job(user.id, version.job_id)
        rows.append(library_version(version, resume.filename, job))
    return rows


@router.get("/{version_id}")
def get_version(version_id: str, user: CurrentUser, services: Services) -> VersionResponse:
    return _response(services.repo.version(user.id, version_id))


@router.post("/{version_id}/duplicate", status_code=status.HTTP_201_CREATED)
async def duplicate_version(version_id: str, user: CurrentUser, services: Services) -> VersionResponse:
    """A fresh, independent copy of a version: same changes, re-applied to the master file.

    Useful to keep working from a version that's already linked to a submitted application
    (rule 5: that version itself is never edited), or just to branch off in a new direction.
    """
    original = services.repo.version(user.id, version_id)
    resume = services.repo.resume(user.id, original.resume_id)
    export_key, warnings = await _export(services, resume, original.change_set)
    copy = services.repo.add_version(
        VersionRecord(
            owner_id=user.id,
            resume_id=original.resume_id,
            job_id=original.job_id,
            original_blob_key=resume.blob_key,
            change_set=dict(original.change_set),
            authorship=dict(original.authorship),
            export_blob_key=export_key,
            export_warnings=warnings,
        )
    )
    return _response(copy)


@router.put("/{version_id}/application-status")
def set_application_status(
    version_id: str, body: ApplicationStatusUpdate, user: CurrentUser, services: Services
) -> VersionResponse:
    version = services.repo.version(user.id, version_id)
    if version.locked:
        # Rule 5: once linked to a submitted application, the record is frozen for good,
        # including its own application_status — there's no path back to "none" that lets
        # someone pretend it was never submitted. Duplicate it to keep working.
        raise ApiError(
            423,
            "version_locked",
            "This version is locked because it's linked to a submitted application. "
            "Duplicate it to make further changes.",
        )
    if body.status != version.application_status:
        updated = services.repo.update_version(version.model_copy(update={"application_status": body.status}))
        capture(user.id, "status_changed", {"version_id": version.id, "status": body.status})
        if body.status == "submitted":
            # Interim proxy for "an application now exists" - see VersionRecord.locked's
            # docstring. There's no separate application record until the real tracker lands.
            capture(user.id, "application_created", {"version_id": version.id})
    else:
        updated = version
    return _response(updated)


async def _export(
    services: AppServices, resume: ResumeRecord, changes: dict[str, str]
) -> tuple[str, list[dict[str, Any]]]:
    """Writes a tailored DOCX (rule 4: edited in place, see apply_changes), then converts that
    exact file to PDF for download - the DOCX itself is never offered to the user or kept
    around once the conversion succeeds, so the blob store only has to hold one export file."""
    original = services.blobs.path(resume.blob_key)
    _, docx_path = services.blobs.new_path(suffix=".docx")
    warnings = await run_in_threadpool(apply_changes, original, changes, docx_path)
    converter = services.pdf_converter or docx_to_pdf
    try:
        pdf_bytes = await run_in_threadpool(converter, docx_path)
    except PdfExportError:
        raise ApiError(502, "export_failed", "Could not prepare your résumé as a PDF. Please try again.") from None
    finally:
        docx_path.unlink(missing_ok=True)
    export_key = services.blobs.put(pdf_bytes, suffix=".pdf")
    return export_key, [w.model_dump() for w in warnings]


def _response(version: VersionRecord) -> VersionResponse:
    return VersionResponse(
        id=version.id,
        resume_id=version.resume_id,
        job_id=version.job_id,
        change_set=version.change_set,
        authorship=version.authorship,
        export_warnings=version.export_warnings,
        application_status=version.application_status,
        locked=version.locked,
        download_url=f"/versions/{version.id}/download",
        created_at=version.created_at,
    )


@router.get("/{version_id}/download")
def download_version(version_id: str, user: CurrentUser, services: Services) -> FileResponse:
    version = services.repo.version(user.id, version_id)
    resume = services.repo.resume(user.id, version.resume_id)
    filename = f"{Path(resume.filename).stem}-tailored.pdf"
    capture(
        user.id,
        "resume_exported",
        {"version_id": version.id, "resume_id": version.resume_id, "job_id": version.job_id, "file_type": "pdf"},
    )
    return FileResponse(services.blobs.path(version.export_blob_key), media_type=PDF_MEDIA_TYPE, filename=filename)
