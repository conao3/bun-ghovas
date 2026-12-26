import { isStreamUrl } from "../../shared/workspaceValidation";

export interface StreamEvent {
  id: number;
  label: string;
  text: string;
  malformed: boolean;
}

export function filterEvents(events: StreamEvent[], filter: string) {
  const query = filter.trim().toLowerCase();
  if (!query) return events;
  return events.filter(({ label, text }) => (label + " " + text).toLowerCase().includes(query));
}

const limit = 65536;
export const MAX_EVENTS = 500;

function parseEvent(id: number, raw: string, name: string, sse: boolean): StreamEvent {
  let value: unknown;
  let text: string;
  try {
    value = JSON.parse(raw);
    text = JSON.stringify(value);
  } catch {
    const malformed = !sse || /^(?:\{|\[)/.test(raw.trimStart());
    return { id, label: malformed ? "Invalid JSON" : name || "message", text: raw, malformed };
  }
  const record = value as Record<string, unknown> | null;
  const kind = [record?.type, record?.event, record?.level].find((v) => typeof v === "string");
  return { id, label: name || kind || "event", text, malformed: false };
}

export async function tailStream(
  url: string,
  signal: AbortSignal,
  onBatch: (events: StreamEvent[]) => void,
) {
  if (!isStreamUrl(url)) throw new Error("Invalid stream URL");
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/x-ndjson, text/event-stream, application/json" },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error("Stream unavailable (HTTP " + response.status + ")");
  }
  if (signal.aborted) {
    await response.body.cancel();
    return;
  }
  onBatch([]);
  const sse =
    response.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream") ?? false;
  let line = "";
  let name = "";
  let data: string[] = [];
  let size = 0;
  let id = 0;
  let skipLF = false;
  let batch: StreamEvent[] = [];

  function dispatch() {
    if (size > limit) {
      batch.push({
        id: ++id,
        label: "Oversized event",
        text: "Skipped record over 65,536 characters",
        malformed: true,
      });
    } else if (data.length) {
      batch.push(parseEvent(++id, data.join("\n"), name, sse));
    }
    name = "";
    data = [];
    size = 0;
  }

  function endLine() {
    if (!sse) {
      if (line.trim()) data.push(line);
      dispatch();
    } else if (!line) {
      dispatch();
    } else if (size <= limit) {
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "data") data.push(value);
      if (field === "event") name = value;
    }
    line = "";
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (signal.aborted) return;
      if (done) {
        if (line) endLine();
        dispatch();
      } else {
        for (const char of value) {
          if (skipLF && char === "\n") {
            skipLF = false;
            continue;
          }
          skipLF = char === "\r";
          if (skipLF || char === "\n") {
            endLine();
          } else {
            size += char.length;
            // Keep a nonempty marker until the next record boundary.
            if (size <= limit || !line) line += char;
          }
        }
      }
      if (batch.length) onBatch(batch.slice(-MAX_EVENTS));
      batch = [];
      if (done) return;
    }
  } finally {
    await reader.cancel();
  }
}
