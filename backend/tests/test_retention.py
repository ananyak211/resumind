"""purge_expired: resumes and jobs nobody kept (no version made from them) are deleted after
RETENTION_DAYS. See app/services/retention.py for what 'kept' means and why."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.services.parsing import parse_docx
from app.services.retention import purge_expired
from app.storage.blobs import LocalBlobStore
from app.storage.repository import InMemoryRepository, JobRecord, ResumeRecord, VersionRecord
from tests import docx_builders
from tests.scripted_llm import JD_TEXT

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
OWNER = "user-a"
NOW = datetime(2026, 11, 23, tzinfo=UTC)
OLD = NOW - timedelta(days=31)
RECENT = NOW - timedelta(days=5)


def _repo_and_blobs(tmp_path: Path) -> tuple[InMemoryRepository, LocalBlobStore]:
    return InMemoryRepository(), LocalBlobStore(tmp_path / "blobs")


def _resume(repo: InMemoryRepository, blobs: LocalBlobStore, tmp_path: Path, created_at: datetime) -> ResumeRecord:
    data = docx_builders.build_styled_resume(tmp_path / f"{created_at.timestamp()}.docx").read_bytes()
    key = blobs.put(data)
    tree = parse_docx(blobs.path(key))
    record = ResumeRecord(owner_id=OWNER, filename="resume.docx", blob_key=key, parsed_tree=tree, created_at=created_at)
    return repo.add_resume(record)


def _job(repo: InMemoryRepository, created_at: datetime) -> JobRecord:
    record = JobRecord(owner_id=OWNER, resume_id="unrelated-resume", text=JD_TEXT, company="Acme", created_at=created_at)
    return repo.add_job(record)


def test_purge_expired_deletes_an_old_resume_with_no_version(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    old_resume = _resume(repo, blobs, tmp_path, OLD)
    blob_path = blobs.path(old_resume.blob_key)
    assert blob_path.exists()

    counts = purge_expired(repo, blobs, retention_days=30, now=NOW)

    assert counts.resumes == 1
    assert not blob_path.exists()
    assert repo.resumes_for_owner(OWNER) == []


def test_purge_expired_leaves_a_recent_resume_alone(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    _resume(repo, blobs, tmp_path, RECENT)

    counts = purge_expired(repo, blobs, retention_days=30, now=NOW)

    assert counts.resumes == 0
    assert len(repo.resumes_for_owner(OWNER)) == 1


def test_purge_expired_never_deletes_a_resume_with_a_version_no_matter_how_old(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    resume = _resume(repo, blobs, tmp_path, OLD)
    job = _job(repo, OLD)
    repo.add_version(
        VersionRecord(
            owner_id=OWNER,
            resume_id=resume.id,
            job_id=job.id,
            original_blob_key=resume.blob_key,
            change_set={},
            authorship={},
            export_blob_key=blobs.put(b"export"),
            export_warnings=[],
            created_at=OLD,
        )
    )

    counts = purge_expired(repo, blobs, retention_days=30, now=NOW)

    assert counts.resumes == 0
    assert counts.jobs == 0
    assert len(repo.resumes_for_owner(OWNER)) == 1


def test_purge_expired_deletes_an_old_job_with_no_version(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    _job(repo, OLD)

    counts = purge_expired(repo, blobs, retention_days=30, now=NOW)

    assert counts.jobs == 1


def test_purge_expired_respects_a_custom_retention_period(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    _job(repo, NOW - timedelta(days=8))

    assert purge_expired(repo, blobs, retention_days=30, now=NOW).jobs == 0
    assert purge_expired(repo, blobs, retention_days=7, now=NOW).jobs == 1


def test_purge_expired_reports_zero_counts_when_nothing_is_due(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)

    counts = purge_expired(repo, blobs, retention_days=30, now=NOW)

    assert counts.resumes == 0 and counts.jobs == 0 and counts.versions == 0
    assert counts.blob_keys == set()


def test_purge_expired_defaults_now_to_the_current_time(tmp_path: Path) -> None:
    repo, blobs = _repo_and_blobs(tmp_path)
    _resume(repo, blobs, tmp_path, datetime.now(UTC) - timedelta(days=31))

    counts = purge_expired(repo, blobs, retention_days=30)

    assert counts.resumes == 1


def test_a_failing_retention_sweep_does_not_crash_app_startup(
    tmp_path: Path, monkeypatch: Any
) -> None:
    """app/main.py's lifespan swallows this; here we pin that purge_expired itself can raise
    without the caller needing special handling beyond a plain try/except."""
    repo, blobs = _repo_and_blobs(tmp_path)

    def _boom(cutoff: datetime) -> list[ResumeRecord]:
        raise RuntimeError("boom")

    monkeypatch.setattr(repo, "resumes_without_versions_older_than", _boom)

    try:
        purge_expired(repo, blobs, retention_days=30, now=NOW)
        raised = False
    except RuntimeError:
        raised = True
    assert raised  # purge_expired itself doesn't swallow errors; app/main.py's lifespan does
