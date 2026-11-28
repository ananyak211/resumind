import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.deps import AppServices, default_services
from app.api.errors import install_error_handlers
from app.api.routes import account, health, jobs, resumes, roles, suggestions, tailoring, tasks, versions
from app.config import get_settings
from app.services.retention import purge_expired

logger = logging.getLogger(__name__)


def create_app(services: AppServices | None = None) -> FastAPI:
    settings = get_settings()
    if settings.auth_mode == "dev":
        logger.warning("AUTH_MODE=dev: any 'dev-<name>' token is accepted. Never use this outside local development.")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Best-effort: there's no scheduler yet (storage is in-memory, not Supabase), so this
        # only runs when the server starts. A real deployment should call purge_expired from a
        # scheduled job instead of relying on restarts — see app/services/retention.py.
        app_services: AppServices = app.state.services
        try:
            purge_expired(app_services.repo, app_services.blobs, retention_days=settings.retention_days)
        except Exception as exc:
            logger.error("retention.startup_sweep_failed error=%s", type(exc).__name__)
        yield

    app = FastAPI(title="Resume & Career Assistant", lifespan=lifespan)
    app.state.services = services or default_services()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    install_error_handlers(app)
    for module in (health, resumes, jobs, tailoring, suggestions, versions, roles, account, tasks):
        app.include_router(module.router)
    return app


app = create_app()
