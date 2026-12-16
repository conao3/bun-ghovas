import { describe, expect, it } from "vitest";
import type { WorkspaceNode } from "../../src/shared/types";
import { applyWindowChanges, fitWindowViewport } from "../../src/web/lib/canvasGeometry";

const node: WorkspaceNode = {
  id: "demo",
  type: "window",
  position: { x: -300, y: 500 },
  width: 400,
  height: 300,
  data: { id: "demo", kind: "terminal", title: "Demo", x: -300, y: 500, width: 400, height: 300 },
};

describe("canvas geometry", () => {
  it("centers a window at negative coordinates and reserves padding", () => {
    const viewport = fitWindowViewport(node, { width: 800, height: 600 })!;
    expect(viewport.zoom).toBeCloseTo(1.68);
    expect(viewport.x + (node.position.x + node.width / 2) * viewport.zoom).toBeCloseTo(400);
    expect(viewport.y + (node.position.y + node.height / 2) * viewport.zoom).toBeCloseTo(300);
  });

  it("clamps wide and tiny windows to the canvas zoom limits", () => {
    const frame = { width: 800, height: 600 };
    expect(fitWindowViewport({ ...node, width: 10000 }, frame)?.zoom).toBe(0.25);
    expect(fitWindowViewport({ ...node, width: 50, height: 50 }, frame)?.zoom).toBe(2);
    expect(fitWindowViewport(node, { width: 0, height: 600 })).toBeNull();
  });

  it("updates both saved positions throughout a drag", () => {
    const moved = applyWindowChanges(
      [node],
      [
        {
          id: node.id,
          type: "position",
          dragging: true,
          position: { x: 5, y: -15 },
        },
      ],
    );
    expect(moved[0]?.position).toEqual({ x: 5, y: -15 });
    expect(moved[0]?.data).toMatchObject({ x: 5, y: -15 });
    expect(
      applyWindowChanges(moved, [
        {
          id: node.id,
          type: "position",
          dragging: false,
          position: { x: 5, y: -15 },
        },
      ]),
    ).toBe(moved);
  });

  it("persists explicit resize changes but ignores observed and minimized dimensions", () => {
    const nodes = [node];
    const dimensions = { width: 100, height: 20 };
    expect(applyWindowChanges(nodes, [{ id: node.id, type: "dimensions", dimensions }])).toBe(
      nodes,
    );
    const resized = applyWindowChanges(nodes, [
      {
        id: node.id,
        type: "dimensions",
        dimensions,
        resizing: true,
        setAttributes: "width",
      },
    ]);
    expect(resized[0]).toMatchObject({
      width: 120,
      height: 300,
      data: { width: 120, height: 300 },
    });
    const minimized = [
      { ...node, height: 32, data: { ...node.data, height: 32, minimized: true } },
    ];
    expect(
      applyWindowChanges(minimized, [
        {
          id: node.id,
          type: "dimensions",
          dimensions,
          resizing: false,
        },
      ]),
    ).toBe(minimized);
  });
});
