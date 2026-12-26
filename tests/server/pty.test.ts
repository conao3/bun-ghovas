import fs from "fs";
import { expect, it, vi } from "vitest";
import { createPtyManager } from "../../src/server/pty";

vi.mock("module", () => ({
  createRequire: () => () => ({
    loadNativeModule: () => ({
      dir: ".",
      module: { fork: () => ({ fd: 42, pid: 123 }) },
    }),
  }),
}));
vi.mock("../../src/server/closeOnExec", () => ({ setCloseOnExec: vi.fn() }));
vi.mock("fs", () => ({ default: { readSync: vi.fn(() => 0) } }));

it("pauses PTY reads above 1 MiB of buffered output and resumes at the limit", async () => {
  const limit = 1024 * 1024;
  let buffered = limit + 1;
  const ws = { send: vi.fn(), getBufferedAmount: () => buffered };
  const tick = Promise.withResolvers<void>();
  const sleep = vi
    .fn()
    .mockReturnValueOnce(tick.promise)
    .mockReturnValue(new Promise(() => {}));
  vi.stubGlobal("Bun", { sleep });
  try {
    const manager = createPtyManager();
    manager.handleMessage(ws, JSON.stringify({ type: "open", sessionId: "s", cols: 80, rows: 24 }));
    expect(fs.readSync).not.toHaveBeenCalled();
    expect(sleep).toHaveBeenCalledWith(8);

    buffered = limit;
    tick.resolve();
    await tick.promise;
    expect(fs.readSync).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
