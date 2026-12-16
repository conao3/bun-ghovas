import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectPtySession } from "../../src/web/lib/ptyClient";

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static instance: FakeSocket;
  readyState = 0;
  sent: unknown[] = [];

  constructor() {
    super();
    FakeSocket.instance = this;
  }

  send(message: string) {
    this.sent.push(JSON.parse(message));
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  message(message: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }

  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
}

function connect() {
  const opts = {
    sessionId: "demo",
    cols: 80,
    rows: 24,
    onOpen: vi.fn(),
    onOutput: vi.fn(),
    onExit: vi.fn(),
    onError: vi.fn(),
    onDisconnect: vi.fn(),
  };
  const handle = connectPtySession(opts);
  return { handle, opts, socket: FakeSocket.instance };
}

describe("terminal connection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("location", { protocol: "http:", host: "127.0.0.1" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uses the latest dimensions and waits for PTY acknowledgement before accepting input", () => {
    const { handle, opts, socket } = connect();
    handle.resize(90, 30);
    socket.open();
    expect(socket.sent).toEqual([{ type: "open", sessionId: "demo", cols: 90, rows: 30 }]);
    handle.resize(100, 40);
    handle.sendInput("ignored before acknowledgement");
    socket.message({ type: "open", sessionId: "other" });
    expect(opts.onOpen).not.toHaveBeenCalled();
    socket.message({ type: "open", sessionId: "demo" });
    handle.sendInput("ready");
    expect(opts.onOpen).toHaveBeenCalledOnce();
    expect(socket.sent.slice(1)).toEqual([
      { type: "resize", sessionId: "demo", cols: 100, rows: 40 },
      { type: "input", sessionId: "demo", data: "ready" },
    ]);
    handle.close();
    expect(opts.onDisconnect).not.toHaveBeenCalled();
  });

  it("reports an unexpected disconnect once even when error precedes close", () => {
    const { handle, opts, socket } = connect();
    socket.open();
    socket.message({ type: "open", sessionId: "demo" });
    socket.dispatchEvent(new Event("error"));
    socket.close();
    handle.close();
    expect(opts.onDisconnect).toHaveBeenCalledOnce();
    expect(socket.sent).not.toContainEqual({ type: "close", sessionId: "demo" });
  });

  it("distinguishes process exit from loss of the socket", () => {
    const { opts, socket } = connect();
    socket.open();
    socket.message({ type: "open", sessionId: "demo" });
    socket.message({ type: "exit", sessionId: "demo", exitCode: 17 });
    expect(opts.onExit).toHaveBeenCalledWith(17, undefined);
    expect(opts.onDisconnect).not.toHaveBeenCalled();
  });

  it("times out when the server never acknowledges the terminal", () => {
    const { opts, socket } = connect();
    socket.open();
    vi.advanceTimersByTime(10000);
    expect(opts.onError).toHaveBeenCalledWith("timed out opening the terminal session");
    expect(opts.onDisconnect).not.toHaveBeenCalled();
  });
});
