import { useEffect, useRef, useState } from "react";
import { MAX_EVENTS, filterEvents, tailStream, type StreamEvent } from "../lib/stream";
import { Button } from "./Button";
import { TextField } from "./TextField";

export function Stream({ url }: { url: string }) {
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [filter, setFilter] = useState("");
  const [paused, setPaused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Connecting...");
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void tailStream(url, signal, (batch) => {
      setStatus("Live");
      setEvents((prev) => prev.concat(batch).slice(-MAX_EVENTS));
    })
      .then(() => {
        if (!signal.aborted) setStatus("Ended");
      })
      .catch((error: unknown) => {
        if (!signal.aborted) setStatus(String(error));
      });
    return () => controller.abort();
  }, [url, attempt]);

  useEffect(() => {
    if (!paused && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [events, filter, paused]);

  const visible = filterEvents(events, filter);
  return (
    <div className="flex flex-col h-full font-mono text-xs text-on-dark-strong">
      <div className="flex flex-wrap gap-1 items-center p-1 bg-surface-dark-elevated">
        <TextField
          aria-label="Filter events"
          className="min-w-20 flex-1"
          value={filter}
          onChange={setFilter}
          label="Filter events"
        />
        <Button onPress={() => setPaused(!paused)}>
          {paused ? "Resume scroll" : "Pause scroll"}
        </Button>
        <Button onPress={() => setEvents([])}>Clear</Button>
        <Button
          onPress={() => {
            setEvents([]);
            setStatus("Connecting...");
            setAttempt((a) => a + 1);
          }}
        >
          Reconnect
        </Button>
      </div>
      <div role="status" className="px-2 py-1 text-on-dark-muted truncate" title={url}>
        {status} | {visible.length}/{events.length} | {url}
      </div>
      <div
        ref={log}
        className="flex-1 overflow-auto select-text nowheel nodrag"
        aria-label="Stream events"
        role="region"
        tabIndex={0}
      >
        {visible.map((event) => (
          <div
            key={event.id}
            className="border-t border-white/10 px-2 py-1 whitespace-pre-wrap break-all"
          >
            <strong className={event.malformed ? "text-error" : "text-primary"}>
              {event.label}
            </strong>{" "}
            {event.text}
          </div>
        ))}
      </div>
    </div>
  );
}
