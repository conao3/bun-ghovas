import type { NodeChange, Viewport } from "@xyflow/react";
import type { WorkspaceNode } from "../../shared/types";

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2;
export const MIN_WINDOW_WIDTH = 120;
export const MIN_WINDOW_HEIGHT = 60;

type Frame = { width: number; height: number };

export function fitWindowViewport(node: WorkspaceNode, frame: Frame): Viewport | null {
  const { x, y } = node.position;
  const { width, height } = node;
  if (
    ![x, y, width, height, frame.width, frame.height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    frame.width <= 0 ||
    frame.height <= 0
  ) {
    return null;
  }
  const padding = Math.min(48, frame.width / 4, frame.height / 4);
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(MAX_ZOOM, (frame.width - 2 * padding) / width, (frame.height - 2 * padding) / height),
  );
  return {
    x: frame.width / 2 - (x + width / 2) * zoom,
    y: frame.height / 2 - (y + height / 2) * zoom,
    zoom,
  };
}

export function applyWindowChanges(
  nodes: WorkspaceNode[],
  changes: Iterable<NodeChange>,
): WorkspaceNode[] {
  let updated = nodes;
  for (const change of changes) {
    if (change.type !== "position" && change.type !== "dimensions") continue;
    const index = updated.findIndex((n) => n.id === change.id);
    if (index < 0) continue;
    const node = updated[index]!;
    let next: WorkspaceNode;
    if (change.type === "position") {
      if (!change.position) continue;
      const { x, y } = change.position;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (node.position.x === x && node.position.y === y && node.data.x === x && node.data.y === y)
        continue;
      next = { ...node, position: { x, y }, data: { ...node.data, x, y } };
    } else {
      if (
        !change.dimensions ||
        node.data.minimized ||
        (!change.setAttributes && change.resizing !== false)
      )
        continue;
      const { width, height } = change.dimensions;
      if (!Number.isFinite(width) || !Number.isFinite(height)) continue;
      const nextWidth =
        change.setAttributes === "height" ? node.width : Math.max(MIN_WINDOW_WIDTH, width);
      const nextHeight =
        change.setAttributes === "width" ? node.height : Math.max(MIN_WINDOW_HEIGHT, height);
      if (
        node.width === nextWidth &&
        node.height === nextHeight &&
        node.data.width === nextWidth &&
        node.data.height === nextHeight
      )
        continue;
      next = {
        ...node,
        width: nextWidth,
        height: nextHeight,
        data: { ...node.data, width: nextWidth, height: nextHeight },
      };
    }
    if (updated === nodes) updated = nodes.slice();
    updated[index] = next;
  }
  return updated;
}
