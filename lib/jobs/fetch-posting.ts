import "server-only";

import dns from "node:dns";
import { BlockList, isIP } from "node:net";

import { parse as parseHtml } from "node-html-parser";
import { Agent, fetch as undiciFetch } from "undici";

const MAX_RESPONSE_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;
const MAX_JD_CHARACTERS = 15_000;
const USER_AGENT = "Mozilla/5.0 (compatible; ResumindJobFetcher/1.0; +https://resumind.app)";
const DROP_TAGS = ["script", "style", "noscript", "svg", "nav", "header", "footer", "form", "iframe", "template"];

export class JobFetchError extends Error {
  constructor(
    readonly code: "invalid_url" | "fetch_failed" | "unsupported_content",
    message: string,
  ) {
    super(message);
  }
}

// Private, loopback, link-local, shared, documentation, multicast and reserved ranges.
const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 128], ["::1", 128], ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net, prefix, "ipv6");

/** True only for an address on the public internet. IPv4-mapped / NAT64 IPv6 forms are checked as the IPv4 they carry. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family !== 6) return false;
  const embedded = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (embedded) return !blocked.check(embedded, "ipv4");
  return !blocked.check(address, "ipv6");
}

type LookupFn = (hostname: string) => Promise<{ address: string; family: number }[]>;

const systemLookup: LookupFn = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

const NOT_PUBLIC = () => new JobFetchError("invalid_url", "That address isn't a public web page.");

async function assertPublicHost(url: URL, lookup: LookupFn): Promise<void> {
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) {
    throw new JobFetchError("invalid_url", "Paste a full link starting with http:// or https://.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: { address: string }[];
  try {
    addresses = isIP(host) ? [{ address: host }] : await lookup(host);
  } catch {
    throw new JobFetchError("invalid_url", "Couldn't resolve that address.");
  }
  if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) throw NOT_PUBLIC();
}

/** A dispatcher whose connections re-check the resolved address at connect time, so a host
 * can't pass the pre-check and then resolve to a private address (DNS rebinding). */
function guardedAgent(): Agent {
  return new Agent({
    connect: {
      lookup: (hostname, options, callback) => {
        dns.lookup(hostname, { ...options, all: true, verbatim: true }, (error, addresses) => {
          if (error) return callback(error, "", 0);
          const list = addresses as unknown as dns.LookupAddress[];
          if (list.length === 0 || !list.every((a) => isPublicAddress(a.address))) return callback(NOT_PUBLIC(), "", 0);
          if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
          callback(null, list[0].address, list[0].family);
        });
      },
    },
  });
}

async function readCapped(body: ReadableStream<Uint8Array> | null): Promise<Uint8Array> {
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new JobFetchError("fetch_failed", "That page is too large to read.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function decode(bytes: Uint8Array, contentType: string): string {
  const charset = /charset=([^;]+)/i.exec(contentType)?.[1]?.trim().replace(/"/g, "");
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** Visible page text, one non-empty line per line, plus the og:site_name as a company hint. */
export function extractPosting(html: string): { text: string; company: string | null } {
  const root = parseHtml(html, { comment: false });
  const company = root.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim().slice(0, 200) || null;
  for (const tag of DROP_TAGS) for (const el of root.querySelectorAll(tag)) el.remove();
  const body = root.querySelector("body") ?? root;
  const text = body.structuredText
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  return { text, company };
}

export type FetchLike = (url: string, init: { redirect: "manual"; signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;

/** Fetches a job posting page and returns its text, for pre-filling the JD form. Every failure
 * becomes a JobFetchError with a user-facing message - the remote page's content never leaks
 * into an error. */
export async function fetchJobPosting(
  rawUrl: string,
  deps: { lookup?: LookupFn; fetch?: FetchLike } = {},
): Promise<{ raw_text: string; company: string | null }> {
  const lookup = deps.lookup ?? systemLookup;
  let agent: Agent | null = null;
  const doFetch: FetchLike =
    deps.fetch ??
    ((url, init) => {
      agent ??= guardedAgent();
      return undiciFetch(url, { ...init, dispatcher: agent }) as unknown as Promise<Response>;
    });

  let current: URL;
  try {
    current = new URL(rawUrl.trim());
  } catch {
    throw new JobFetchError("invalid_url", "Paste a full link starting with http:// or https://.");
  }

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublicHost(current, lookup);
      let response: Response;
      try {
        response = await doFetch(current.toString(), { redirect: "manual", signal, headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
      } catch (error) {
        if (error instanceof JobFetchError) throw error;
        if ((error as { cause?: unknown })?.cause instanceof JobFetchError) throw (error as { cause: JobFetchError }).cause;
        if (signal.aborted) throw new JobFetchError("fetch_failed", "That page took too long to respond.");
        throw new JobFetchError("fetch_failed", "Couldn't reach that page. Check the link and try again.");
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => {});
        if (!location) throw new JobFetchError("fetch_failed", "That page redirected without a destination.");
        current = new URL(location, current);
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        throw new JobFetchError("fetch_failed", `That page returned an error (status ${response.status}).`);
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.toLowerCase().includes("html")) {
        await response.body?.cancel().catch(() => {});
        throw new JobFetchError("unsupported_content", "That link doesn't point to a web page we can read.");
      }

      let bytes: Uint8Array;
      try {
        bytes = await readCapped(response.body);
      } catch (error) {
        if (error instanceof JobFetchError) throw error;
        throw new JobFetchError("fetch_failed", signal.aborted ? "That page took too long to respond." : "Couldn't read that page.");
      }
      const { text, company } = extractPosting(decode(bytes, contentType));
      return { raw_text: text.slice(0, MAX_JD_CHARACTERS), company };
    }
    throw new JobFetchError("fetch_failed", "That link redirected too many times.");
  } finally {
    const opened = agent as Agent | null;
    if (opened) await opened.close().catch(() => {});
  }
}
