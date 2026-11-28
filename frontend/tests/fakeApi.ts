import { vi } from "vitest";

type Reply = { status?: number; body: unknown; headers?: Record<string, string>; raw?: boolean };
type Handler = Reply | ((init: RequestInit) => Reply);

/** Stub fetch with handlers keyed by "METHOD /path". Unhandled requests fail the test. */
export function mockApi(handlers: Record<string, Handler | Handler[]>) {
  const calls: { key: string; init: RequestInit }[] = [];
  const queues = Object.fromEntries(
    Object.entries(handlers).map(([key, h]) => [key, Array.isArray(h) ? [...h] : h]),
  );
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${new URL(url).pathname}`;
    calls.push({ key, init });
    const entry = queues[key];
    if (!entry) throw new Error(`Unexpected request: ${key}`);
    const handler = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]) : entry;
    const reply = typeof handler === "function" ? handler(init) : handler;
    const body = reply.raw ? (reply.body as BodyInit) : JSON.stringify(reply.body);
    return new Response(body, { status: reply.status ?? 200, headers: reply.headers });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, bodyOf: (key: string) => JSON.parse(String(calls.find((c) => c.key === key)?.init.body)) };
}

export function accepted(taskId: string, extra: Record<string, unknown> = {}): Reply {
  return { status: 202, body: { task_id: taskId, status: "pending", status_url: `/tasks/${taskId}`, ...extra } };
}

export function task(taskId: string, result: unknown): Reply {
  return { body: { id: taskId, kind: "x", status: "succeeded", result, error: null } };
}

export function failedTask(taskId: string, code: string): Reply {
  return { body: { id: taskId, kind: "x", status: "failed", result: null, error: { code, message: "server text" } } };
}
