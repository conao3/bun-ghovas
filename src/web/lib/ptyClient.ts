import type { ClientMessage, ServerMessage } from "../../server/pty";

export interface PtyHandle {
  sendInput(data: string): void;
  resize(cols: number, rows: number): void;
  close(): void;
}

export interface ConnectPtySessionOpts {
  sessionId: string;
  cols: number;
  rows: number;
  shell?: string;
  cwd?: string;
  scrollbackMiB?: number;
  env?: Record<string, string>;
  onOpen: () => void;
  onOutput: (data: string) => void;
  onExit: (code: number | null, signal?: string) => void;
  onError: (message: string) => void;
  onDisconnect: () => void;
}

export function connectPtySession(opts: ConnectPtySessionOpts): PtyHandle {
  const {
    sessionId,
    shell,
    cwd,
    scrollbackMiB,
    env,
    onOpen,
    onOutput,
    onExit,
    onError,
    onDisconnect,
  } = opts;
  let { cols, rows } = opts;
  let state: "connecting" | "opening" | "open" | "finished" = "connecting";

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(proto + "//" + location.host + "/ws");

  function send(msg: ClientMessage) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function finish(notify?: () => void) {
    if (state === "finished") return;
    state = "finished";
    clearTimeout(openTimeout);
    ws.close();
    notify?.();
  }

  const openTimeout = setTimeout(() => {
    finish(() => onError("timed out opening the terminal session"));
  }, 10000);

  ws.addEventListener("open", () => {
    if (state !== "connecting") return;
    state = "opening";
    send({
      type: "open",
      sessionId,
      cols,
      rows,
      ...(shell ? { shell } : {}),
      ...(cwd ? { cwd } : {}),
      ...(scrollbackMiB !== undefined ? { scrollbackMiB } : {}),
      ...(env && Object.keys(env).length > 0 ? { env } : {}),
    });
  });

  ws.addEventListener("message", (ev) => {
    if (state === "finished" || state === "connecting") return;
    let msg: ServerMessage;
    try {
      msg = JSON.parse(ev.data as string) as ServerMessage;
    } catch {
      finish(() => onError("invalid terminal response"));
      return;
    }
    if (
      !msg ||
      (msg.sessionId !== sessionId && !(msg.type === "error" && msg.sessionId === undefined))
    )
      return;
    switch (msg.type) {
      case "open":
        if (state !== "opening") break;
        state = "open";
        clearTimeout(openTimeout);
        send({ type: "resize", sessionId, cols, rows });
        onOpen();
        break;
      case "output":
        if (state === "open") onOutput(msg.data);
        break;
      case "exit":
        finish(() => onExit(msg.exitCode, msg.signal));
        break;
      case "error":
        finish(() => onError(msg.message));
        break;
    }
  });

  ws.addEventListener("error", () => finish(onDisconnect));
  ws.addEventListener("close", () => finish(onDisconnect));

  return {
    sendInput(data) {
      if (state === "open") send({ type: "input", sessionId, data });
    },
    resize(c, r) {
      if (![c, r].every((n) => Number.isInteger(n) && n > 0 && n <= 32767)) return;
      cols = c;
      rows = r;
      if (state === "open") send({ type: "resize", sessionId, cols, rows });
    },
    close() {
      if (state === "open" || state === "opening") send({ type: "close", sessionId });
      finish();
    },
  };
}
