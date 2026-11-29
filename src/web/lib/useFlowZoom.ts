import { useViewportStore } from "@xyflow/react";

export function useFlowZoom(): number {
  return useViewportStore((s) => s.transform[2]);
}
