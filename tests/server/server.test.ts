import type { ControlState } from "../../src/server/pty";
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import type { Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const entry = path.resolve("src/server/index.ts");
let dir: string;
let port: number;
let server: ChildProcess;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "ghovas-server-"));
  server = spawn("bun", ["run", entry], {
    cwd: dir,
    env: { ...process.env, PORT: "0", HOST: undefined },
    stdio: ["ignore", "pipe", "inherit"],
  });
  port = await new Promise<number>((resolve, reject) => {
    let output = "";
    server.once("error", reject);
    server.once("exit", (code) => reject(new Error(`server exited with ${code}`)));
    server.stdout!.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/listening on http:\/\/localhost:(\d+)/);
      if (match) resolve(Number(match[1]));
    });
  });
}, 30000);

afterAll(async () => {
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await exited;
  }
  await fs.rm(dir, { recursive: true, force: true });
});

function handshake(origin: string): Promise<{ status: number; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const req = http.get({
      host: "127.0.0.1",
      port,
      path: "/ws",
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        origin,
        "sec-websocket-version": "13",
        "sec-websocket-key": Buffer.from("the sample nonce").toString("base64"),
      },
    });
    req.on("upgrade", (res, socket) => resolve({ status: res.statusCode!, socket }));
    req.on("response", (res) => {
      res.resume();
      resolve({ status: res.statusCode!, socket: res.socket });
    });
    req.on("error", reject);
  });
}

async function openShell(sessionId: string, script: string | null, ready: string) {
  const shell = path.join(dir, `${sessionId}.sh`);
  if (script !== null) await fs.writeFile(shell, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  let output = "";
  let control: ControlState | undefined;
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data as string);
    if (msg.type === "open" || msg.type === "control") control = msg;
    if (msg.type === "output") output += msg.data;
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  const send = (msg: object) => ws.send(JSON.stringify({ sessionId, ...msg }));
  send({ type: "open", shell, cols: 80, rows: 24 });
  const contains = (text: string) =>
    expect.poll(() => output.includes(text), { timeout: 8000 }).toBe(true);
  await contains(ready);
  return { ws, send, contains, control: () => control!, output: () => output };
}

describe("server", () => {
  it("rejects cross-origin WebSocket handshakes and writes", async () => {
    const results = await Promise.all(
      ["https://evil.example", `http://127.0.0.1:${port}`].map(handshake),
    );
    for (const { socket } of results) socket.destroy();
    expect(results.map(({ status }) => status)).toEqual([403, 101]);

    const response = await fetch(`http://127.0.0.1:${port}/workspaces`, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "text/plain" },
      body: "{}",
    });
    expect(response.status).toBe(403);
  });

  it("saves, restores and removes stream windows through the workspace API", async () => {
    const endpoint = "http://127.0.0.1:" + port + "/workspace?name=streams";
    const config = { uiMode: "horizontal-tabs", visible: true };
    const rect = { x: 0, y: 0, width: 480, height: 320 };
    const data = {
      ...rect,
      id: "log",
      kind: "stream",
      title: "Agent",
      url: "https://example.com/events",
    };
    const nodes = [
      {
        id: data.id,
        type: "window",
        position: { x: 0, y: 0 },
        width: rect.width,
        height: rect.height,
        data,
      },
    ];
    const workspace = {
      l3: [{ id: "a" }],
      l2: [{ id: "b", parentL3: "a" }],
      l1: [{ id: "c", parentL2: "b" }],
      l0: [{ id: "d", parentL1: "c", viewport: { x: 0, y: 0, zoom: 1 }, nodes }],
      layerConfig: { 0: config, 1: config, 2: config, 3: config },
    };
    const save = async () =>
      (await fetch(endpoint, { method: "PUT", body: JSON.stringify({ workspace }) })).status;
    const load = async () => (await fetch(endpoint)).json();
    expect(await save()).toBe(200);
    expect(await load()).toEqual({ workspace });
    data.url = "file:///invalid";
    expect(await save()).toBe(400);
    nodes.pop();
    expect(await save()).toBe(200);
    expect(await load()).toEqual({ workspace });
  });

  it("shares output and enforces ownership through transfer, release and disconnect", async () => {
    const script = "stty -echo; echo READY; while read line; do echo got:$line; stty size; done";
    const a = await openShell("shared", script, "READY");
    const b = await openShell("shared", null, "READY");
    try {
      const first = a.control().viewer;
      const second = b.control().viewer;
      expect(b.control().owner).toBe(first);
      expect(b.control().viewers).toEqual([first, second]);
      b.send({ type: "acquire" });
      b.send({ type: "release" });
      b.send({ type: "transfer", target: second });
      b.send({ type: "input", data: "denied\n" });
      b.send({ type: "resize", cols: 70, rows: 15 });
      a.send({ type: "transfer", target: "absent" });
      a.send({ type: "input", data: "first\n" });
      await b.contains("got:first");
      await b.contains("24 80");
      a.send({ type: "transfer", target: second });
      a.send({ type: "input", data: "stale\n" });
      await expect.poll(() => b.control().owner).toBe(second);
      b.send({ type: "input", data: "second\n" });
      await a.contains("got:second");
      b.send({ type: "release" });
      await expect.poll(() => a.control().owner).toBeNull();
      a.send({ type: "acquire" });
      await expect.poll(() => b.control().owner).toBe(first);
      a.ws.close();
      await expect.poll(() => b.control().owner).toBeNull();
      b.send({ type: "acquire" });
      b.send({ type: "input", data: "alone\n" });
      await b.contains("got:alone");
      expect(b.output()).not.toMatch(/denied|stale/);
    } finally {
      a.ws.close();
      b.send({ type: "close" });
      b.ws.close();
    }
  }, 15000);

  it("delivers input larger than the PTY buffer in order", async () => {
    const received = path.join(dir, "received");
    const { ws, send, contains } = await openShell(
      "large-input",
      `stty raw -echo; echo READY; head -c 300000 > '${received}'; echo DONE; sleep 5`,
      "READY",
    );
    const lines = Array.from({ length: 30000 }, (_, i) => String(i).padStart(9, "0") + "\n").join(
      "",
    );
    send({ type: "input", data: lines.slice(0, 200000) });
    send({ type: "input", data: lines.slice(200000) });
    await contains("DONE");
    expect((await fs.readFile(received, "utf8")) === lines).toBe(true);
    send({ type: "close" });
    ws.close();
  }, 15000);

  it("hangs up a closed terminal while a later one is still running", async () => {
    const marker = path.join(dir, "hangup");
    const first = await openShell(
      "first",
      `trap '' HUP; stty raw -echo; echo READY; cat > /dev/null; echo gone > '${marker}'`,
      "READY",
    );
    const second = await openShell("second", "echo READY; sleep 20", "READY");
    first.send({ type: "close" });
    await expect
      .poll(() => fs.readFile(marker, "utf8").catch(() => ""), { timeout: 5000 })
      .toBe("gone\n");
    second.send({ type: "close" });
    first.ws.close();
    second.ws.close();
  }, 15000);
});
