import time

from fastapi import APIRouter, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.analytics import capture
from app.api.auth import CurrentUser
from app.api.deps import AppServices, Services
from app.api.errors import ApiError
from app.schemas.api import ProfileUpdate, ResumeResponse, ResumeSummary
from app.schemas.resume import ResumeTree, SectionCorrection
from app.services.parsing import parse_docx
from app.services.profile import CorrectionError, apply_corrections
from app.services.uploads import UploadRejected, normalize_upload
from app.storage.repository import ResumeRecord

router = APIRouter(prefix="/resumes", tags=["resumes"])


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_resume(file: UploadFile, user: CurrentUser, services: Services) -> ResumeResponse:
    original_name = file.filename or "resume.docx"
    file_type = "pdf" if original_name.lower().endswith(".pdf") else "docx"
    data = await file.read(services.max_upload_bytes + 1)  # one byte over is enough to reject
    start = time.perf_counter()
    record = await run_in_threadpool(_store_resume, services, user.id, original_name, data)
    capture(
        user.id,
        "resume_uploaded",
        {"resume_id": record.id, "file_type": file_type, "duration_ms": round((time.perf_counter() - start) * 1000)},
    )
    return _response(record)


@router.get("")
def list_resumes(user: CurrentUser, services: Services) -> list[ResumeSummary]:
    return [
        ResumeSummary(id=r.id, filename=r.filename, created_at=r.created_at)
        for r in services.repo.resumes_for_owner(user.id)
    ]


@router.get("/{resume_id}")
def get_resume(resume_id: str, user: CurrentUser, services: Services) -> ResumeResponse:
    return _response(services.repo.resume(user.id, resume_id))


@router.patch("/{resume_id}/profile")
def update_profile(resume_id: str, body: ProfileUpdate, user: CurrentUser, services: Services) -> ResumeResponse:
    """Corrections accumulate: later ones for the same section or line replace earlier ones."""
    record = services.repo.resume(user.id, resume_id)
    updated = record.model_copy(
        update={
            "corrections": _merge_corrections(record.corrections, body.sections),
            "block_moves": {**record.block_moves, **body.moves},
        }
    )
    try:
        effective_tree(updated)
    except CorrectionError as exc:
        raise ApiError(422, "invalid_correction", str(exc)) from None
    saved = services.repo.update_resume(updated)
    capture(user.id, "parse_corrected", {"resume_id": resume_id, "correction_count": len(body.sections) + len(body.moves)})
    return _response(saved)


def _merge_corrections(
    current: dict[str, SectionCorrection], incoming: dict[str, SectionCorrection]
) -> dict[str, SectionCorrection]:
    """Only fields the client sent are replaced: confirming a section keeps an earlier type change."""
    merged = dict(current)
    for section_id, correction in incoming.items():
        base = merged.get(section_id, SectionCorrection())
        merged[section_id] = base.model_copy(update=correction.model_dump(exclude_unset=True))
    return merged


def effective_tree(record: ResumeRecord) -> ResumeTree:
    return apply_corrections(record.parsed_tree, record.corrections, record.block_moves)


def _store_resume(services: AppServices, owner_id: str, filename: str, data: bytes) -> ResumeRecord:
    try:
        data = normalize_upload(data, services.max_upload_bytes)
    except UploadRejected as exc:
        raise ApiError(exc.status_code, exc.code, exc.message) from None
    if filename.lower().endswith(".pdf"):
        filename = filename[: -len(".pdf")] + ".docx"
    key = services.blobs.put(data)
    tree = parse_docx(services.blobs.path(key))
    return services.repo.add_resume(ResumeRecord(owner_id=owner_id, filename=filename, blob_key=key, parsed_tree=tree))


def _response(record: ResumeRecord) -> ResumeResponse:
    return ResumeResponse(id=record.id, filename=record.filename, tree=effective_tree(record))
