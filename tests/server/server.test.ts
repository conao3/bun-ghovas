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
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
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

async function openShell(sessionId: string, script: string, ready: string) {
  const shell = path.join(dir, `${sessionId}.sh`);
  await fs.writeFile(shell, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  let output = "";
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data as string);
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
  return { ws, send, contains };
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
