import type { WorkspaceState } from "../../shared/types";
import { computeLayers } from "./layerTree";

const BLANK_WORKSPACE_BASE: Omit<WorkspaceState, "layers"> = {
  l3: [{ id: "default-l3", name: "L3" }],
  l2: [{ id: "default-l2", name: "L2", parentL3: "default-l3" }],
  l1: [{ id: "default-l1", name: "L1", parentL2: "default-l2" }],
  l0: [
    {
      id: "canvas-1",
      parentL1: "default-l1",
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [],
    },
    { id: "canvas-2", parentL1: "default-l1", viewport: { x: 0, y: 0, zoom: 1 }, nodes: [] },
  ],
  layerConfig: {
    0: { uiMode: "horizontal-tabs", visible: true },
    1: { uiMode: "horizontal-tabs", visible: true },
    2: { uiMode: "horizontal-tabs", visible: true },
    3: { uiMode: "horizontal-tabs", visible: true },
  },
};

export const BLANK_WORKSPACE: WorkspaceState = {
  ...BLANK_WORKSPACE_BASE,
  layers: computeLayers(BLANK_WORKSPACE_BASE),
};
