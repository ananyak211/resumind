"""File storage on local disk until Supabase Storage is wired up. Files are write-once."""

import uuid
from pathlib import Path


class LocalBlobStore:
    def __init__(self, root: Path) -> None:
        self._root = root

    def put(self, data: bytes, suffix: str = ".docx") -> str:
        key, path = self.new_path(suffix)
        path.write_bytes(data)
        return key

    def new_path(self, suffix: str = ".docx") -> tuple[str, Path]:
        """Reserve a key for a file someone else will write (e.g. an export)."""
        self._root.mkdir(parents=True, exist_ok=True)
        key = f"{uuid.uuid4().hex}{suffix}"
        return key, self.path(key)

    def path(self, key: str) -> Path:
        if "/" in key or "\\" in key or key.startswith("."):
            raise ValueError("invalid blob key")
        return self._root / key

    def delete(self, key: str) -> None:
        """Removes the file. Not an error if it's already gone (deletion must be idempotent)."""
        self.path(key).unlink(missing_ok=True)
