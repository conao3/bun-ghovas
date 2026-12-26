import { describe, expect, it } from "vitest";
import { isWorkspaceLayout } from "../../src/shared/workspaceValidation";

function layout() {
  const config = { uiMode: "horizontal-tabs", visible: true };
  return {
    l3: [{ id: "top" }],
    l2: [{ id: "team", parentL3: "top" }],
    l1: [{ id: "project", parentL2: "team" }],
    l0: [
      {
        id: "canvas",
        parentL1: "project",
        viewport: { x: -5, y: 0, zoom: 1 },
        nodes: [
          {
            type: "window",
            id: "terminal",
            position: { x: 10, y: 20 },
            width: 120,
            height: 32,
            data: {
              id: "terminal",
              kind: "terminal",
              title: "Demo",
              x: 0,
              y: 0,
              width: 120,
              height: 32,
              minimized: true,
            },
          },
        ],
      },
    ],
    layerConfig: { 0: config, 1: config, 2: config, 3: config },
  };
}

describe("workspace layout validation", () => {
  it("accepts an older layout with no layer projection and stale mirrored coordinates", () => {
    expect(isWorkspaceLayout(layout())).toBe(true);
  });

  it("rejects invalid body types, layer settings, and empty or orphaned branches", () => {
    const input = layout();
    expect(isWorkspaceLayout(null)).toBe(false);
    expect(isWorkspaceLayout({ ...input, layerConfig: { 0: input.layerConfig[0] } })).toBe(false);
    expect(isWorkspaceLayout({ ...input, l0: [] })).toBe(false);
    expect(isWorkspaceLayout({ ...input, l2: [{ id: "team", parentL3: "absent" }] })).toBe(false);
    expect(
      isWorkspaceLayout({ ...input, l1: [...input.l1, { id: "empty", parentL2: "team" }] }),
    ).toBe(false);
  });

  it("rejects non-finite viewport values, bad window sizes, and duplicate window IDs", () => {
    const input = layout();
    const canvas = input.l0[0]!;
    const node = canvas.nodes[0]!;
    expect(
      isWorkspaceLayout({
        ...input,
        l0: [{ ...canvas, viewport: { x: 0, y: 0, zoom: Infinity } }],
      }),
    ).toBe(false);
    expect(
      isWorkspaceLayout({ ...input, l0: [{ ...canvas, nodes: [{ ...node, width: 0 }] }] }),
    ).toBe(false);
    expect(isWorkspaceLayout({ ...input, l0: [{ ...canvas, nodes: [node, node] }] })).toBe(false);
  });
});

it("persists only HTTP stream sources without terminal bindings", () => {
  const input = layout();
  const data = input.l0[0]!.nodes[0]!.data;
  data.kind = "stream";
  for (const url of [undefined, "", 5, "file:///tmp/events", "https://user:pass@example.com"]) {
    Object.assign(data, { url });
    expect(isWorkspaceLayout(input)).toBe(false);
  }
  Object.assign(data, { url: "https://example.com/events" });
  expect(isWorkspaceLayout(input)).toBe(true);
  Object.assign(data, { sessionId: "pty" });
  expect(isWorkspaceLayout(input)).toBe(false);
});
