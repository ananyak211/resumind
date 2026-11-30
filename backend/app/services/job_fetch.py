"""Fetch a job posting's text from a URL the user pastes, so they don't have to copy it in
by hand. This is the only place the backend makes an outbound request to a URL supplied by
the user, so it carries its own, stricter safety rules than the rest of the app:

- Only http/https, and only to a hostname that resolves to a public IP address - never a
  private, loopback, link-local, or otherwise reserved address (SSRF protection). Every
  redirect hop is re-checked the same way, not just the first URL.
- A capped timeout and a capped response size.
- The result is plain extracted text, handed to the exact same length and content checks
  (MIN/MAX_JD_CHARACTERS, "does this look like a job description") as text pasted by hand -
  fetching a URL is not a trusted shortcut around those checks.

Many job boards (LinkedIn, Indeed, and others) render their posting with JavaScript or block
non-browser requests outright; this only reliably works for plain server-rendered pages
(company career sites, Greenhouse, Lever, and similar).
"""

import ipaddress
import socket
from urllib.parse import urljoin, urlparse

import httpx2
from bs4 import BeautifulSoup

MAX_RESPONSE_BYTES = 3 * 1024 * 1024
MAX_REDIRECTS = 5
TIMEOUT_SECONDS = 10.0
USER_AGENT = "Mozilla/5.0 (compatible; ResumindJobFetcher/1.0; +https://resumind.app)"
_DROP_TAGS = ("script", "style", "noscript", "svg", "nav", "header", "footer", "form", "iframe")


class JobFetchError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def fetch_job_posting(url: str, *, client: httpx2.Client | None = None) -> tuple[str, str | None]:
    """Returns (extracted_text, suggested_company). Raises JobFetchError on any failure -
    callers never see the raw exception, which could carry the remote site's own content."""
    owns_client = client is None
    client = client or httpx2.Client(timeout=TIMEOUT_SECONDS, follow_redirects=False)
    try:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            _validate_url(current)
            try:
                with client.stream("GET", current, headers={"User-Agent": USER_AGENT, "Accept": "text/html"}) as response:
                    if response.is_redirect:
                        location = response.headers.get("location")
                        if not location:
                            raise JobFetchError("fetch_failed", "That page redirected without a destination.")
                        current = urljoin(current, location)
                        continue

                    if response.status_code != 200:
                        raise JobFetchError("fetch_failed", f"That page returned an error (status {response.status_code}).")

                    content_type = response.headers.get("content-type", "")
                    if "html" not in content_type.lower():
                        raise JobFetchError("unsupported_content", "That link doesn't point to a web page we can read.")

                    chunks: list[bytes] = []
                    total = 0
                    for chunk in response.iter_bytes():
                        total += len(chunk)
                        if total > MAX_RESPONSE_BYTES:
                            raise JobFetchError("fetch_failed", "That page is too large to read.")
                        chunks.append(chunk)
                    return _extract(b"".join(chunks))
            except httpx2.HTTPError:
                raise JobFetchError("fetch_failed", "Couldn't reach that page. Check the link and try again.") from None

        raise JobFetchError("fetch_failed", "That link redirected too many times.")
    finally:
        if owns_client:
            client.close()


def _validate_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise JobFetchError("invalid_url", "Paste a full link starting with http:// or https://.")

    try:
        addrinfo = socket.getaddrinfo(parsed.hostname, None)
    except OSError:
        raise JobFetchError("invalid_url", "Couldn't resolve that address.") from None

    for *_rest, sockaddr in addrinfo:
        ip = ipaddress.ip_address(sockaddr[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise JobFetchError("invalid_url", "That address isn't a public web page.")


def _extract(html_bytes: bytes) -> tuple[str, str | None]:
    soup = BeautifulSoup(html_bytes, "html.parser")
    for tag in soup.find_all(_DROP_TAGS):
        tag.decompose()

    text = soup.get_text("\n")
    lines = [line.strip() for line in text.splitlines()]
    cleaned = "\n".join(line for line in lines if line)

    company = None
    site_name = soup.find("meta", attrs={"property": "og:site_name"})
    if site_name and site_name.get("content"):
        company = site_name["content"].strip()[:200]

    return cleaned, company
