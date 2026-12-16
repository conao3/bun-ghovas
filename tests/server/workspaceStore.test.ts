import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { loadWorkspace, saveWorkspace, saveNamedWorkspace } from "../../src/server/workspaceStore";
import type { WorkspaceState } from "../../src/shared/types";

const STATE_A: WorkspaceState = {
  layers: {
    0: {
      canvases: [{ id: "c1", viewport: { x: 0, y: 0, zoom: 1 }, nodes: [] }],
      uiMode: "floating",
      visible: true,
    },
    1: { canvases: [], uiMode: "horizontal-tabs", visible: false },
    2: { canvases: [], uiMode: "horizontal-tabs", visible: false },
    3: { canvases: [], uiMode: "horizontal-tabs", visible: false },
  },
};

const STATE_B: WorkspaceState = {
  layers: {
    0: {
      canvases: [{ id: "c2", viewport: { x: 10, y: 20, zoom: 2 }, nodes: [] }],
      uiMode: "horizontal-tabs",
      visible: true,
    },
    1: { canvases: [], uiMode: "floating", visible: false },
    2: { canvases: [], uiMode: "horizontal-tabs", visible: false },
    3: { canvases: [], uiMode: "horizontal-tabs", visible: false },
  },
};

let originalCwd: string;

beforeEach(async () => {
  originalCwd = process.cwd();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "ghovas-store-"));
  process.chdir(tmpDir);
});

afterEach(async () => {
  const tmpDir = process.cwd();
  process.chdir(originalCwd);
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("workspaceStore", () => {
  it("returns null when data/workspaces/default.json does not exist", async () => {
    const result = await loadWorkspace();
    expect(result).toBeNull();
  });

  it("saves and loads state with deep equality", async () => {
    await saveWorkspace(STATE_A);
    const result = await loadWorkspace();
    expect(result).toEqual(STATE_A);
  });

  it("overwrites with second save", async () => {
    await saveWorkspace(STATE_A);
    await saveWorkspace(STATE_B);
    const result = await loadWorkspace();
    expect(result).toEqual(STATE_B);
  });

  it("publishes complete files when saves run concurrently", async () => {
    await Promise.all([saveWorkspace(STATE_A), saveWorkspace(STATE_B)]);
    expect([STATE_A, STATE_B]).toContainEqual(await loadWorkspace());
    expect(await fs.readdir("data/workspaces")).toEqual(["default.json"]);
  });

  it("lets only one concurrent create win without leaving temporary files", async () => {
    const results = await Promise.allSettled([
      saveNamedWorkspace("demo", STATE_A, true),
      saveNamedWorkspace("demo", STATE_B, true),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "EEXIST" },
    });
    expect(await fs.readdir("data/workspaces")).toEqual(["demo.json"]);
  });

  it("throws on malformed JSON", async () => {
    await fs.mkdir("data/workspaces", { recursive: true });
    await fs.writeFile("data/workspaces/default.json", "not json");
    await expect(loadWorkspace()).rejects.toThrow();
  });
});
