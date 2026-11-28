"""Authenticate requests with Supabase Auth access tokens."""

from functools import lru_cache
from typing import Annotated, Protocol

import re

import httpx2
from fastapi import Depends, Header
from pydantic import BaseModel

from app.api.errors import ApiError
from app.config import get_settings


class User(BaseModel):
    id: str


class TokenVerifier(Protocol):
    def verify(self, token: str) -> User | None:
        """The token's user, or None if the token is invalid or expired."""
        ...


class SupabaseTokenVerifier:
    """Asks Supabase Auth who the token belongs to.

    One request per call, but it works with either JWT signing scheme and honours
    revoked sessions. Swap for local JWT verification if latency matters.
    """

    def __init__(self, supabase_url: str, anon_key: str, client: httpx2.Client | None = None) -> None:
        self._url = supabase_url.rstrip("/") + "/auth/v1/user"
        self._anon_key = anon_key
        self._client = client or httpx2.Client(timeout=5.0)

    def verify(self, token: str) -> User | None:
        try:
            response = self._client.get(
                self._url, headers={"Authorization": f"Bearer {token}", "apikey": self._anon_key}
            )
        except httpx2.HTTPError:
            raise ApiError(503, "auth_unavailable", "Could not reach the authentication service") from None
        if response.status_code in (401, 403):
            return None
        if response.status_code != 200:
            raise ApiError(503, "auth_unavailable", "Could not reach the authentication service")
        user_id = response.json().get("id")
        return User(id=user_id) if isinstance(user_id, str) and user_id else None


class DevTokenVerifier:
    """AUTH_MODE=dev only: "dev-<name>" is accepted as user "dev-<name>" with no password."""

    TOKEN = re.compile(r"^dev-[a-z0-9-]{1,40}$")

    def verify(self, token: str) -> User | None:
        return User(id=token) if self.TOKEN.match(token) else None


class AnonymousTokenVerifier:
    """AUTH_MODE=anonymous: the public, no-signup product mode.

    There is no account and no password. The client generates its own session id (see
    frontend/lib/auth.ts) and sends it as the bearer token; that id *is* the owner id.
    Unlike DevTokenVerifier this is meant for real deployment - the only thing standing
    in for an account is the id itself, so whoever holds it can see that owner's data.
    The client is responsible for keeping it private (browser storage only) and for
    treating a lost id as lost data, the same tradeoff any local-only app makes.
    """

    TOKEN = re.compile(r"^[a-zA-Z0-9_-]{16,128}$")

    def verify(self, token: str) -> User | None:
        return User(id=f"anon-{token}") if self.TOKEN.match(token) else None


@lru_cache
def get_token_verifier() -> TokenVerifier | None:
    settings = get_settings()
    if settings.auth_mode == "dev":
        return DevTokenVerifier()
    if settings.auth_mode == "anonymous":
        return AnonymousTokenVerifier()
    if not settings.supabase_url or settings.supabase_anon_key is None:
        return None
    return SupabaseTokenVerifier(settings.supabase_url, settings.supabase_anon_key.get_secret_value())


def get_current_user(
    verifier: Annotated[TokenVerifier | None, Depends(get_token_verifier)],
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ApiError(401, "not_authenticated", "Sign in to continue")
    if verifier is None:
        raise ApiError(503, "auth_not_configured", "Authentication is not configured on the server")
    user = verifier.verify(token)
    if user is None:
        raise ApiError(401, "invalid_token", "Your session has expired; sign in again")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
