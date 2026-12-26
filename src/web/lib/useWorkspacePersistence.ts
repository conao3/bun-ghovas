import { useEffect, useRef, useState } from "react";
import type { WorkspaceState } from "../../shared/types";
import { BLANK_WORKSPACE } from "./blankWorkspace";
import { loadWorkspace, saveWorkspace } from "./workspaceClient";
import { useToast } from "./toast";

const CURRENT_KEY = "ghovas.workspace-current";

function getCurrentWorkspaceName(): string {
  try {
    return localStorage.getItem(CURRENT_KEY) ?? "default";
  } catch {
    return "default";
  }
}

function setCurrentWorkspaceName(name: string): void {
  try {
    localStorage.setItem(CURRENT_KEY, name);
  } catch {
    // The in-memory selection still works without storage.
  }
}

export function useWorkspacePersistence(
  workspace: WorkspaceState,
  setWorkspace: (next: WorkspaceState) => void,
) {
  const hydratedRef = useRef(workspace === BLANK_WORKSPACE);
  const toast = useToast();
  const [currentName, setCurrentName] = useState<string>(() => getCurrentWorkspaceName());

  useEffect(() => {
    if (workspace === BLANK_WORKSPACE) return;
    let cancelled = false;

    loadWorkspace(currentName)
      .then((loaded) => {
        if (cancelled || hydratedRef.current) return;
        if (loaded !== null) setWorkspace(loaded);
        hydratedRef.current = true;
      })
      .catch((err) => {
        if (cancelled || hydratedRef.current) return;
        console.warn("Failed to load workspace:", err);
        toast.show("warning", "workspace load failed: " + (err as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Startup and workspace switches are selections, not edits.
  const previous = useRef({ workspace, currentName });
  useEffect(() => {
    const last = previous.current;
    previous.current = { workspace, currentName };
    if (!hydratedRef.current || last.workspace === workspace || last.currentName !== currentName)
      return;
    const timer = setTimeout(() => {
      saveWorkspace(workspace, currentName).catch((err) => {
        console.warn("Failed to save workspace:", err);
        toast.show("error", "workspace save failed: " + (err as Error).message);
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [workspace, currentName]);

  function switchCurrent(name: string) {
    hydratedRef.current = true;
    setCurrentWorkspaceName(name);
    setCurrentName(name);
  }

  return { currentName, switchCurrent };
}
