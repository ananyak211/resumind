from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.auth import User, get_token_verifier
from app.api.deps import AppServices
from app.main import create_app
from app.storage.blobs import LocalBlobStore
from app.storage.repository import InMemoryRepository
from tests.scripted_llm import ScriptedLLM

TOKENS = {"token-a": User(id="user-a"), "token-b": User(id="user-b")}
AUTH_A = {"Authorization": "Bearer token-a"}
AUTH_B = {"Authorization": "Bearer token-b"}


class FakeVerifier:
    def verify(self, token: str) -> User | None:
        return TOKENS.get(token)


def fake_pdf_converter(docx_path: Path) -> bytes:
    """A real DOCX -> PDF conversion shells out to LibreOffice (slow, an external dependency
    that may not be installed wherever tests run). Tests only need to verify the right bytes
    reach the "converter", not that LibreOffice itself works, so this stands in for it by
    passing the DOCX bytes through unchanged - good enough for assertions that parse the
    "exported" file with python-docx, which is what every test here actually cares about."""
    return docx_path.read_bytes()


@pytest.fixture
def llm() -> ScriptedLLM:
    return ScriptedLLM()


@pytest.fixture
def services(tmp_path: Path, llm: ScriptedLLM) -> AppServices:
    return AppServices(
        repo=InMemoryRepository(),
        blobs=LocalBlobStore(tmp_path / "blobs"),
        transport=llm.client,
        pdf_converter=fake_pdf_converter,
    )


@pytest.fixture
def client(services: AppServices) -> TestClient:
    app = create_app(services)
    app.dependency_overrides[get_token_verifier] = FakeVerifier
    return TestClient(app)
