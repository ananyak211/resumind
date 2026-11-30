"""app/services/job_fetch.py: fetching a pasted job-posting link, and the SSRF guards that
make it safe to let an anonymous user ask the backend to fetch an arbitrary URL."""

from unittest.mock import patch

import httpx2
import pytest
from fastapi.testclient import TestClient

from app.services.job_fetch import JobFetchError, _validate_url, fetch_job_posting
from tests.conftest import AUTH_A

# example.com is IANA-reserved for documentation/testing and always resolves to a public
# address, so DNS resolution in _validate_url is real while the HTTP request itself is mocked.
URL = "https://example.com/careers/backend-engineer"


def _client(handler) -> httpx2.Client:
    return httpx2.Client(transport=httpx2.MockTransport(handler), follow_redirects=False)


def _html(body: str, headers: dict[str, str] | None = None) -> httpx2.Response:
    return httpx2.Response(200, headers={"content-type": "text/html", **(headers or {})}, content=body.encode())


# --- SSRF guards: these run before any network call, no mocking needed ------------------------


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",  # cloud metadata endpoint
        "http://192.168.1.1/",
        "http://10.0.0.5/",
        "http://[::1]/",
    ],
)
def test_private_and_loopback_addresses_are_blocked(url: str) -> None:
    with pytest.raises(JobFetchError) as excinfo:
        _validate_url(url)
    assert excinfo.value.code == "invalid_url"


@pytest.mark.parametrize("url", ["ftp://example.com/x", "file:///etc/passwd", "not a url", ""])
def test_non_http_schemes_are_rejected(url: str) -> None:
    with pytest.raises(JobFetchError) as excinfo:
        _validate_url(url)
    assert excinfo.value.code == "invalid_url"


def test_a_real_public_hostname_passes_validation() -> None:
    _validate_url("https://example.com/careers")  # must not raise


# --- fetching and extracting --------------------------------------------------------------


def test_extracts_readable_text_and_a_suggested_company() -> None:
    client = _client(
        lambda request: _html(
            """<html><head><title>Acme Careers</title>
            <meta property="og:site_name" content="Acme Corp"></head>
            <body><nav>Skip to content</nav><h1>Senior Backend Engineer</h1>
            <p>We need Python and SQL experience.</p><script>evil()</script></body></html>"""
        )
    )

    text, company = fetch_job_posting(URL, client=client)

    assert "Senior Backend Engineer" in text
    assert "We need Python and SQL experience." in text
    assert "Skip to content" not in text  # nav is stripped
    assert "evil()" not in text  # script is stripped
    assert company == "Acme Corp"


def test_missing_og_site_name_gives_no_suggested_company() -> None:
    client = _client(lambda request: _html("<html><body><p>Some job text here.</p></body></html>"))

    _, company = fetch_job_posting(URL, client=client)

    assert company is None


def test_follows_a_redirect_and_revalidates_the_new_target() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        if "example.com" in str(request.url) and "/careers" in str(request.url) and "redirected" not in str(request.url):
            return httpx2.Response(302, headers={"location": "https://example.com/redirected-job"})
        return _html("<html><body><p>Final destination page.</p></body></html>")

    client = _client(handler)

    text, _ = fetch_job_posting(URL, client=client)

    assert "Final destination page." in text


def test_a_redirect_to_a_private_address_is_blocked() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})

    client = _client(handler)

    with pytest.raises(JobFetchError) as excinfo:
        fetch_job_posting(URL, client=client)
    assert excinfo.value.code == "invalid_url"


def test_too_many_redirects_fails_cleanly() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(302, headers={"location": "https://example.com/next"})

    client = _client(handler)

    with pytest.raises(JobFetchError) as excinfo:
        fetch_job_posting(URL, client=client)
    assert excinfo.value.code == "fetch_failed"


def test_a_non_200_response_is_reported_cleanly() -> None:
    client = _client(lambda request: httpx2.Response(404))

    with pytest.raises(JobFetchError) as excinfo:
        fetch_job_posting(URL, client=client)
    assert excinfo.value.code == "fetch_failed"


def test_non_html_content_is_rejected() -> None:
    client = _client(lambda request: httpx2.Response(200, headers={"content-type": "application/pdf"}, content=b"x"))

    with pytest.raises(JobFetchError) as excinfo:
        fetch_job_posting(URL, client=client)
    assert excinfo.value.code == "unsupported_content"


def test_a_response_over_the_size_cap_is_rejected() -> None:
    huge = ("<html><body>" + ("word " * 2_000_000) + "</body></html>").encode()
    client = _client(lambda request: httpx2.Response(200, headers={"content-type": "text/html"}, content=huge))

    with pytest.raises(JobFetchError) as excinfo:
        fetch_job_posting(URL, client=client)
    assert excinfo.value.code == "fetch_failed"


# --- POST /jobs/fetch-url --------------------------------------------------------------------


def test_fetch_url_endpoint_returns_extracted_text_and_company(client: TestClient) -> None:
    with patch("app.api.routes.jobs.fetch_job_posting", return_value=("Senior Backend Engineer role.", "Acme Corp")):
        response = client.post("/jobs/fetch-url", json={"url": "https://example.com/careers/job"}, headers=AUTH_A)

    assert response.status_code == 200
    assert response.json() == {"text": "Senior Backend Engineer role.", "suggested_company": "Acme Corp"}


def test_fetch_url_endpoint_maps_a_fetch_error_to_422(client: TestClient) -> None:
    with patch("app.api.routes.jobs.fetch_job_posting", side_effect=JobFetchError("invalid_url", "bad address")):
        response = client.post("/jobs/fetch-url", json={"url": "http://169.254.169.254/"}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_url"


def test_fetch_url_endpoint_rejects_an_empty_url(client: TestClient) -> None:
    response = client.post("/jobs/fetch-url", json={"url": "   "}, headers=AUTH_A)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_url"


def test_fetch_url_endpoint_requires_auth(client: TestClient) -> None:
    assert client.post("/jobs/fetch-url", json={"url": "https://example.com"}).status_code == 401


def test_fetch_url_endpoint_truncates_to_the_jd_length_cap(client: TestClient) -> None:
    from app.schemas.api import MAX_JD_CHARACTERS

    with patch("app.api.routes.jobs.fetch_job_posting", return_value=("x" * (MAX_JD_CHARACTERS + 500), None)):
        response = client.post("/jobs/fetch-url", json={"url": "https://example.com/careers/job"}, headers=AUTH_A)

    assert len(response.json()["text"]) == MAX_JD_CHARACTERS
