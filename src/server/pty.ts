import { createRequire } from "module";
import path from "path";
import fs from "fs";
import { StringDecoder } from "node:string_decoder";
import { type RingBuffer, createRingBuffer } from "./ringBuffer.js";
import { type WriteQueue, createWriteQueue } from "./writeQueue.js";
import { setCloseOnExec } from "./closeOnExec.js";
import type { SessionMeta } from "../shared/types.js";

const req = createRequire(import.meta.url);

// Use node-pty's native module directly to work around Bun's tty.ReadStream EAGAIN issue.
// In Bun, tty.ReadStream closes itself on EAGAIN, causing SIGHUP to the child shell.
// Direct fs.readSync polling correctly retries on EAGAIN without closing the fd.
const { loadNativeModule } = req("node-pty/lib/utils") as {
  loadNativeModule: (name: string) => { module: NativePty; dir: string };
};
const native = loadNativeModule("pty");
const ptyNative = native.module;
const helperPath = path.resolve(native.dir, "spawn-helper");

interface NativePty {
  fork(
    file: string,
    args: string[],
    env: string[],
    cwd: string,
    cols: number,
    rows: number,
    uid: number,
    gid: number,
    utf8: boolean,
    helperPath: string,
    onExit: (code: number, signal: number) => void,
  ): { fd: number; pid: number; pty: string };
  resize(fd: number, cols: number, rows: number): void;
}

export type ClientMessage =
  | {
      type: "open";
      sessionId: string;
      shell?: string;
      cwd?: string;
      scrollbackMiB?: number;
      env?: Record<string, string>;
      cols: number;
      rows: number;
    }
  | { type: "acquire" | "release"; sessionId: string }
  | { type: "transfer"; sessionId: string; target: string }
  | { type: "input"; sessionId: string; data: string }
  | { type: "resize"; sessionId: string; cols: number; rows: number }
  | { type: "close"; sessionId: string };

export interface ControlState {
  viewer: string;
  owner: string | null;
  viewers: string[];
}

export type ServerMessage =
  | ({ type: "open" | "control"; sessionId: string } & ControlState)
  | { type: "error"; sessionId?: string; message: string }
  | { type: "output"; sessionId: string; data: string }
  | { type: "exit"; sessionId: string; exitCode: number | null; signal?: string };

interface WsSend {
  send(data: string): void;
  getBufferedAmount(): number;
}

const MAX_PENDING_INPUT_BYTES = 16 * 1024 * 1024;
// Bun drops messages once a socket buffers 16 MiB, so stop reading the PTY well before that.
const MAX_BUFFERED_OUTPUT_BYTES = 1024 * 1024;

interface Session {
  fd: number;
  pid: number;
  viewers: Map<WsSend, string>;
  owner: WsSend | null;
  scrollback: RingBuffer;
  input: WriteQueue;
  createdAt: number;
}

function buildEnv(extra: Partial<Record<string, string>> = {}): string[] {
  return Object.entries({ ...process.env, ...extra }).map(([k, v]) => `${k}=${v ?? ""}`);
}

function readOutput(
  fd: number,
  buffer: Buffer,
  onData: (chunk: Buffer) => void,
): "more" | "wait" | "done" {
  // Yield on sustained output as well as EAGAIN so one terminal cannot block the others.
  for (let i = 0; i < 16; i++) {
    try {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (n === 0) return "done";
      onData(buffer.subarray(0, n));
    } catch (error) {
      switch ((error as NodeJS.ErrnoException).code) {
        case "EINTR":
          continue;
        case "EAGAIN":
        case "EWOULDBLOCK":
          return "wait";
        default:
          return "done";
      }
    }
  }
  return "more";
}

function validSize(cols: unknown, rows: unknown): boolean {
  return [cols, rows].every(
    (n) => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 32767,
  );
}

function isClientMessage(value: unknown): value is ClientMessage {
  if (!value || typeof value !== "object") return false;
  const msg = value as Record<string, unknown>;
  if (typeof msg.sessionId !== "string" || !msg.sessionId) return false;
  switch (msg.type) {
    case "open":
      return (
        validSize(msg.cols, msg.rows) &&
        (msg.shell === undefined || typeof msg.shell === "string") &&
        (msg.cwd === undefined || typeof msg.cwd === "string") &&
        (msg.scrollbackMiB === undefined ||
          (typeof msg.scrollbackMiB === "number" &&
            Number.isFinite(msg.scrollbackMiB) &&
            msg.scrollbackMiB > 0)) &&
        (msg.env === undefined ||
          (msg.env !== null &&
            typeof msg.env === "object" &&
            !Array.isArray(msg.env) &&
            Object.values(msg.env).every((item) => typeof item === "string")))
      );
    case "resize":
      return validSize(msg.cols, msg.rows);
    case "input":
      return typeof msg.data === "string";
    case "transfer":
      return typeof msg.target === "string" && msg.target.length > 0;
    case "acquire":
    case "release":
    case "close":
      return true;
    default:
      return false;
  }
}

export function createPtyManager() {
  const sessions = new Map<string, Session>();

  let nextViewer = 1;

  function send(ws: WsSend, msg: ServerMessage) {
    ws.send(JSON.stringify(msg));
  }

  function broadcast(session: Session, msg: ServerMessage) {
    const frame = JSON.stringify(msg);
    for (const ws of session.viewers.keys()) ws.send(frame);
  }

  function announce(sessionId: string, session: Session, opening?: WsSend) {
    const viewers = Array.from(session.viewers.values());
    const owner = session.owner ? session.viewers.get(session.owner)! : null;
    for (const [ws, viewer] of session.viewers) {
      send(ws, { type: ws === opening ? "open" : "control", sessionId, viewer, owner, viewers });
    }
  }

  function detach(id: string, session: Session, ws: WsSend) {
    if (!session.viewers.delete(ws)) return;
    if (session.owner === ws) session.owner = null;
    announce(id, session);
  }

  function removeSession(id: string, session: Session) {
    sessions.delete(id);
    try {
      fs.closeSync(session.fd);
    } catch {}
  }

  function resize(session: Session, cols: number, rows: number) {
    try {
      ptyNative.resize(session.fd, cols, rows);
    } catch {}
  }

  function openSession(ws: WsSend, msg: Extract<ClientMessage, { type: "open" }>) {
    const { sessionId, shell, cwd, scrollbackMiB, env, cols, rows } = msg;

    if (sessions.has(sessionId)) {
      const session = sessions.get(sessionId)!;
      if (session.viewers.has(ws)) return;
      if (!session.viewers.size) {
        session.owner = ws;
        resize(session, cols, rows);
      }
      session.viewers.set(ws, String(nextViewer++));
      announce(sessionId, session, ws);
      if (session.scrollback.byteLength() > 0) {
        const data = Buffer.concat(session.scrollback.snapshot()).toString("utf8");
        send(ws, { type: "output", sessionId, data });
      }
      return;
    }

    const shellPath = shell ?? process.env.SHELL ?? "/bin/sh";
    const cwdPath = cwd && cwd.length > 0 ? cwd : process.cwd();
    const scrollbackBytes = Math.max(1, Math.floor(Math.min(scrollbackMiB ?? 1, 64) * 1024 * 1024));

    let session: Session;
    const buffer = Buffer.allocUnsafe(65536);
    const decoder = new StringDecoder("utf8");
    function publish(data: string) {
      if (!data) return;
      session.scrollback.append(Buffer.from(data, "utf8"));
      broadcast(session, { type: "output", sessionId, data });
    }
    const readChunk = (chunk: Buffer) => publish(decoder.write(chunk));
    async function poll() {
      while (sessions.get(sessionId) === session) {
        session.input.flush();
        const congested = Array.from(session.viewers.keys()).some(
          (ws) => ws.getBufferedAmount() > MAX_BUFFERED_OUTPUT_BYTES,
        );
        const result = congested ? "wait" : readOutput(session.fd, buffer, readChunk);
        if (result === "done") return;
        const idleMs = session.input.byteLength() > 0 ? 1 : 8;
        await Bun.sleep(result === "wait" ? idleMs : 0);
      }
    }

    try {
      const result = ptyNative.fork(
        shellPath,
        [],
        buildEnv({ TERM: "xterm-256color", ...(env ?? {}) }),
        cwdPath,
        cols,
        rows,
        -1,
        -1,
        true,
        helperPath,
        (code: number, signal: number) => {
          // A closing session can be replaced before its native exit callback runs.
          if (sessions.get(sessionId) !== session) return;
          try {
            readOutput(session.fd, buffer, readChunk);
            publish(decoder.end());
          } finally {
            removeSession(sessionId, session);
          }
          broadcast(session, {
            type: "exit",
            sessionId,
            exitCode: code,
            signal: signal !== 0 ? String(signal) : undefined,
          });
        },
      );

      const { fd } = result;
      setCloseOnExec(fd);
      session = {
        fd,
        pid: result.pid,
        owner: ws,
        viewers: new Map([[ws, String(nextViewer++)]]),
        scrollback: createRingBuffer(scrollbackBytes),
        input: createWriteQueue(
          (data) => fs.writeSync(fd, data, 0, data.length, null),
          MAX_PENDING_INPUT_BYTES,
        ),
        createdAt: Date.now(),
      };
      sessions.set(sessionId, session);

      announce(sessionId, session, ws);
      void poll();
    } catch (err) {
      send(ws, { type: "error", sessionId, message: String(err) });
    }
  }

  function handleMessage(ws: WsSend, raw: string | Buffer) {
    const text = typeof raw === "string" ? raw : raw.toString("utf8");
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      send(ws, { type: "error", message: "invalid JSON" });
      return;
    }

    if (!isClientMessage(msg)) {
      send(ws, { type: "error", message: "invalid PTY message" });
      return;
    }

    switch (msg.type) {
      case "open":
        openSession(ws, msg);
        break;
      case "acquire":
      case "release":
      case "transfer": {
        const s = sessions.get(msg.sessionId);
        if (!s?.viewers.has(ws)) break;
        if (msg.type === "acquire" && !s.owner) s.owner = ws;
        if (s.owner === ws) {
          if (msg.type === "release") s.owner = null;
          if (msg.type === "transfer") {
            for (const [target, id] of s.viewers) {
              if (id === msg.target) s.owner = target;
            }
          }
        }
        announce(msg.sessionId, s);
        break;
      }
      case "input": {
        const s = sessions.get(msg.sessionId);
        if (s?.owner === ws && !s.input.push(Buffer.from(msg.data, "utf8"))) {
          send(ws, {
            type: "error",
            sessionId: msg.sessionId,
            message: "terminal input buffer is full",
          });
        }
        break;
      }
      case "resize": {
        const s = sessions.get(msg.sessionId);
        if (s?.owner === ws) resize(s, msg.cols, msg.rows);
        break;
      }
      case "close": {
        const s = sessions.get(msg.sessionId);
        if (!s?.viewers.has(ws)) break;
        detach(msg.sessionId, s, ws);
        if (!s.viewers.size) {
          try {
            process.kill(s.pid, "SIGHUP");
          } catch {}
          removeSession(msg.sessionId, s);
        }
        break;
      }
    }
  }

  function cleanup(ws: WsSend) {
    for (const [id, session] of sessions) detach(id, session, ws);
  }

  function listSessions(): SessionMeta[] {
    return Array.from(sessions.entries()).map(([id, s]) => ({
      id,
      alive: true,
      createdAt: s.createdAt,
    }));
  }

  return { handleMessage, cleanup, listSessions };
}
