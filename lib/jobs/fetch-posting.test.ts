import { describe, expect, it, vi } from "vitest";

import { extractPosting, fetchJobPosting, isPublicAddress, type FetchLike } from "@/lib/jobs/fetch-posting";

const PUBLIC_LOOKUP = async () => [{ address: "93.184.216.34", family: 4 }];

function htmlResponse(html: string, init: ResponseInit = {}): Response {
  return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

describe("isPublicAddress", () => {
  it("rejects private, loopback, link-local and reserved addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });

  it("accepts public addresses", () => {
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
  });
});

describe("fetchJobPosting", () => {
  it("rejects non-http links", async () => {
    expect(await codeOf(fetchJobPosting("ftp://example.com/job", { lookup: PUBLIC_LOOKUP }))).toBe("invalid_url");
    expect(await codeOf(fetchJobPosting("not a url", { lookup: PUBLIC_LOOKUP }))).toBe("invalid_url");
  });

  it("refuses a host that resolves to a private address, without fetching", async () => {
    const fetch = vi.fn<FetchLike>();
    const lookup = async () => [{ address: "10.0.0.5", family: 4 }];
    expect(await codeOf(fetchJobPosting("https://intranet.example/job", { lookup, fetch }))).toBe("invalid_url");
    expect(await codeOf(fetchJobPosting("http://127.0.0.1/admin", { lookup, fetch }))).toBe("invalid_url");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("re-checks every redirect hop", async () => {
    const fetch = vi.fn<FetchLike>(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch }))).toBe("invalid_url");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("follows a public redirect and gives up after too many", async () => {
    let calls = 0;
    const fetch: FetchLike = async () => {
      calls++;
      return new Response(null, { status: 301, headers: { location: `/hop-${calls}` } });
    };
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch }))).toBe("fetch_failed");
    expect(calls).toBe(6);
  });

  it("rejects non-HTML content and error statuses", async () => {
    const pdf: FetchLike = async () => new Response("%PDF", { status: 200, headers: { "content-type": "application/pdf" } });
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch: pdf }))).toBe("unsupported_content");
    const notFound: FetchLike = async () => new Response("nope", { status: 404, headers: { "content-type": "text/html" } });
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch: notFound }))).toBe("fetch_failed");
  });

  it("caps the response size", async () => {
    const huge: FetchLike = async () => htmlResponse("x".repeat(3 * 1024 * 1024 + 10));
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch: huge }))).toBe("fetch_failed");
  });

  it("turns a network failure into a friendly error", async () => {
    const failing: FetchLike = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await codeOf(fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch: failing }))).toBe("fetch_failed");
  });

  it("returns the page text and a company hint", async () => {
    const page: FetchLike = async () =>
      htmlResponse(`<html><head><meta property="og:site_name" content="Acme Corp"><style>.x{}</style></head>
        <body><nav>Home | Careers</nav><h1>Senior Analyst</h1><p>You will own &amp; improve dashboards.</p>
        <ul><li>3+ years of SQL</li><li>Looker</li></ul><script>track()</script><footer>© Acme</footer></body></html>`);
    const result = await fetchJobPosting("https://jobs.example.com/1", { lookup: PUBLIC_LOOKUP, fetch: page });
    expect(result.company).toBe("Acme Corp");
    expect(result.raw_text).toContain("Senior Analyst");
    expect(result.raw_text).toContain("You will own & improve dashboards.");
    expect(result.raw_text).toContain("3+ years of SQL");
    expect(result.raw_text).not.toContain("track()");
    expect(result.raw_text).not.toContain("Careers");
    expect(result.raw_text).not.toContain("© Acme");
  });
});

describe("extractPosting", () => {
  it("keeps one non-empty line per block", () => {
    expect(extractPosting("<body><div>One</div>\n\n<div>  Two  words </div></body>").text).toBe("One\nTwo words");
  });
});
