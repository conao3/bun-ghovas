import { afterEach, expect, it, vi } from "vitest";
import { filterEvents, tailStream, type StreamEvent } from "../../src/web/lib/stream";

afterEach(() => vi.unstubAllGlobals());

const url = "https://example.com/events";
async function read(input: string, type = "application/x-ndjson") {
  const bytes = new TextEncoder().encode(input);
  const body = new ReadableStream({
    start(controller) {
      const step = bytes.length > 1000 ? 1024 : 1;
      for (let i = 0; i < bytes.length; i += step) controller.enqueue(bytes.slice(i, i + step));
      controller.close();
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "Content-Type": type } })),
  );
  const events: StreamEvent[] = [];
  await tailStream(url, new AbortController().signal, (batch) => events.push(...batch));
  return events;
}

it("decodes split UTF-8, marks malformed lines and includes the final unterminated event", async () => {
  const rows = await read('{"type":"tool","message":"café"}\r\n\nbad\n{"level":"info"}');
  expect(rows.map((e) => e.label)).toEqual(["tool", "Invalid JSON", "info"]);
  expect(rows[1].malformed).toBe(true);
  expect(filterEvents(rows, " CAFÉ ")).toEqual([rows[0]]);
  expect(filterEvents(rows, "INFO")).toEqual([rows[2]]);
});

it("handles named multiline SSE, heartbeats, text and malformed JSON across chunks", async () => {
  const rows = await read(
    ': ping\r\n\r\nevent: tool\r\ndata: {"x":\r\ndata: 1}\r\n\r\ndata: {oops\n\ndata: hello\n\n',
    "text/event-stream; charset=utf-8",
  );
  expect(rows.map((e) => [e.label, e.text])).toEqual([
    ["tool", '{"x":1}'],
    ["Invalid JSON", "{oops"],
    ["message", "hello"],
  ]);
});

it("discards oversized records and recovers at the next boundary", async () => {
  const rows = await read("x".repeat(70000) + '\n{"event":"done"}\n');
  expect(rows.map((e) => e.label)).toEqual(["Oversized event", "done"]);
});

it("cancels a live subscription on teardown", async () => {
  const controller = new AbortController();
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode("1\n"));
    },
    cancel,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body)),
  );
  await tailStream(url, controller.signal, (batch) => {
    if (batch.length) controller.abort();
  });
  expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ signal: controller.signal }));
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
});

it("reports HTTP failures and refuses non-HTTP URLs", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("", { status: 503 })),
  );
  const signal = new AbortController().signal;
  await expect(tailStream(url, signal, vi.fn())).rejects.toThrow("503");
  await expect(tailStream("file:///tmp/events", signal, vi.fn())).rejects.toThrow("Invalid");
  expect(fetch).toHaveBeenCalledOnce();
});
