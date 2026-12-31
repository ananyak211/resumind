from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request

from app.config import get_settings
from app.llm.client import LLMTransport
from app.storage.blobs import LocalBlobStore
from app.storage.repository import InMemoryRepository


@dataclass
class AppServices:
    repo: InMemoryRepository
    blobs: LocalBlobStore
    transport: LLMTransport | None = None  # None means the real LLM client
    pdf_converter: Callable[[Path], bytes] | None = None  # None means the real docx_to_pdf (shells out to LibreOffice)
    max_upload_bytes: int = 5 * 1024 * 1024


def default_services() -> AppServices:
    settings = get_settings()
    return AppServices(
        repo=InMemoryRepository(),
        blobs=LocalBlobStore(settings.storage_dir),
        max_upload_bytes=settings.max_upload_bytes,
    )


def get_services(request: Request) -> AppServices:
    return request.app.state.services


Services = Annotated[AppServices, Depends(get_services)]
