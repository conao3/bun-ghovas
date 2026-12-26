import type { WorkspaceState } from "./types";

export function isStreamUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositive(value: unknown): value is number {
  return isNumber(value) && value > 0;
}

function canvasIds(
  canvases: unknown,
  parentKey: string | null,
  parents: Set<string>,
): Set<string> | null {
  if (!Array.isArray(canvases) || canvases.length === 0) return null;
  const ids = new Set<string>();
  const seenParents = new Set<string>();
  for (const canvas of canvases) {
    if (
      !isRecord(canvas) ||
      !isId(canvas.id) ||
      ids.has(canvas.id) ||
      (canvas.name !== undefined && typeof canvas.name !== "string")
    )
      return null;
    ids.add(canvas.id);
    if (parentKey) {
      const parent = canvas[parentKey];
      if (!isId(parent) || !parents.has(parent)) return null;
      seenParents.add(parent);
    }
  }
  return seenParents.size === parents.size ? ids : null;
}

function validNodes(nodes: unknown): boolean {
  if (!Array.isArray(nodes)) return false;
  const ids = new Set<string>();
  for (const node of nodes) {
    if (
      !isRecord(node) ||
      !isId(node.id) ||
      ids.has(node.id) ||
      node.type !== "window" ||
      !isRecord(node.position) ||
      !isNumber(node.position.x) ||
      !isNumber(node.position.y) ||
      !isPositive(node.width) ||
      !isPositive(node.height)
    )
      return false;
    ids.add(node.id);
    const data = node.data;
    if (
      !isRecord(data) ||
      data.id !== node.id ||
      typeof data.title !== "string" ||
      (data.kind !== "terminal" && data.kind !== "iframe" && data.kind !== "stream") ||
      (data.kind === "stream" && (!isStreamUrl(data.url) || data.sessionId !== undefined)) ||
      !isNumber(data.x) ||
      !isNumber(data.y) ||
      !isPositive(data.width) ||
      !isPositive(data.height) ||
      (data.sessionId !== undefined && typeof data.sessionId !== "string") ||
      (data.url !== undefined && typeof data.url !== "string") ||
      (data.minimized !== undefined && typeof data.minimized !== "boolean") ||
      (data.heightBeforeMinimize !== undefined && !isPositive(data.heightBeforeMinimize))
    )
      return false;
  }
  return true;
}

export function isWorkspaceLayout(value: unknown): value is Omit<WorkspaceState, "layers"> {
  if (!isRecord(value) || !isRecord(value.layerConfig)) return false;
  for (const level of [0, 1, 2, 3]) {
    const config = value.layerConfig[level];
    if (
      !isRecord(config) ||
      typeof config.visible !== "boolean" ||
      (config.uiMode !== "floating" &&
        config.uiMode !== "vertical-tabs" &&
        config.uiMode !== "horizontal-tabs")
    )
      return false;
  }
  const l3 = canvasIds(value.l3, null, new Set());
  const l2 = l3 && canvasIds(value.l2, "parentL3", l3);
  const l1 = l2 && canvasIds(value.l1, "parentL2", l2);
  const l0 = l1 && canvasIds(value.l0, "parentL1", l1);
  return Boolean(
    l0 &&
    (value.l0 as Record<string, unknown>[]).every((canvas) => {
      const { viewport, nodes, statusHint } = canvas;
      return (
        !("windows" in canvas) &&
        isRecord(viewport) &&
        isNumber(viewport.x) &&
        isNumber(viewport.y) &&
        isPositive(viewport.zoom) &&
        validNodes(nodes) &&
        (statusHint === undefined ||
          statusHint === "ok" ||
          statusHint === "warn" ||
          statusHint === "err")
      );
    }),
  );
}
