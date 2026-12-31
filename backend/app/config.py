from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    frontend_origin: str = "http://localhost:3000"

    # "dev" accepts any "dev-<name>" token as that user: local development only, never deploy it.
    # "anonymous" is the public, no-signup product mode: the client generates its own
    # session id and that id is the owner id - there is no account and no password.
    auth_mode: Literal["supabase", "dev", "anonymous"] = "supabase"

    # Supabase. The anon key is sent with token checks to Supabase Auth.
    supabase_url: str | None = None
    supabase_anon_key: SecretStr | None = None

    # Local file storage until Supabase Storage is wired up.
    storage_dir: Path = REPO_ROOT / ".data"
    max_upload_bytes: int = 5 * 1024 * 1024

    # Retention: a resume or job with no version created from it (nothing the user chose to
    # keep) is deleted after this many days, along with everything derived from it.
    retention_days: int = 30

    # LLM (used only by app/llm/client.py). Routed through OpenRouter's OpenAI-compatible
    # API, not called directly against any one provider. llm_model is an OpenRouter model
    # id, e.g. "anthropic/claude-opus-5" - see https://openrouter.ai/models for others.
    openrouter_api_key: SecretStr | None = None
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    llm_model: str = "openai/gpt-4o-mini"
    llm_timeout_seconds: float = 60.0
    llm_max_retries: int = 2
    llm_max_concurrency: int = 4  # parallel LLM calls per suggestion run
    prompts_dir: Path = REPO_ROOT / "prompts"

    # DOCX -> PDF export (app/services/pdf_export.py). Downloads are served as PDF so the
    # user never has to open the file in Word/LibreOffice themselves; the tailored DOCX is
    # still what apply_changes edits in place, this only renders the final copy. Set this if
    # soffice isn't on PATH or at the default macOS app bundle location.
    libreoffice_path: str | None = None

    # Analytics (app/analytics.py). With no key set, events are dropped, not queued or sent.
    posthog_api_key: SecretStr | None = None
    posthog_host: str = "https://us.i.posthog.com"


@lru_cache
def get_settings() -> Settings:
    return Settings()
