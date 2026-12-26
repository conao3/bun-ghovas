import { useRef, useCallback, useMemo, useEffect, useLayoutEffect } from "react";
import type { RefObject, KeyboardEvent as ReactKeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { ReactFlow, Background, Controls, MiniMap, useReactFlow } from "@xyflow/react";
import type { NodeChangeset, NodeProps, Viewport } from "@xyflow/react";
import type { L0Canvas, WindowState, WorkspaceNode } from "../shared/types";
import { Window } from "./Window";
import type { WindowCallbacks } from "./Window";
import { CreateWindowFab } from "./CreateWindowFab";
import {
  applyWindowChanges,
  fitWindowViewport,
  MIN_ZOOM,
  MAX_ZOOM,
  MIN_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
} from "./lib/canvasGeometry";

function ZoomController({
  setZoomRef,
  containerRef,
}: {
  setZoomRef: RefObject<((zoom: number) => void) | null>;
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const { setViewport, getViewport } = useReactFlow();
  const zoomFn = useCallback(
    (newZoom: number) => {
      const cw = containerRef.current?.clientWidth ?? 800;
      const ch = containerRef.current?.clientHeight ?? 600;
      const cx = cw / 2;
      const cy = ch / 2;
      const { x, y, zoom } = getViewport();
      const newX = cx + (x - cx) * (newZoom / zoom);
      const newY = cy + (y - cy) * (newZoom / zoom);
      setViewport({ x: newX, y: newY, zoom: newZoom }, { duration: 200 });
    },
    [setViewport, getViewport, containerRef],
  );
  useLayoutEffect(() => {
    setZoomRef.current = zoomFn;
    return () => {
      setZoomRef.current = null;
    };
  }, [setZoomRef, zoomFn]);
  return null;
}

type KeyboardActions = {
  getViewport: () => Viewport;
  setViewport: (viewport: Viewport, options?: { duration: number }) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitView: () => void;
};

function KeyboardController({
  keyboardActionsRef,
}: {
  keyboardActionsRef: RefObject<KeyboardActions | null>;
}) {
  const { getViewport, setViewport, zoomIn, zoomOut, fitView } = useReactFlow();
  useLayoutEffect(() => {
    keyboardActionsRef.current = { getViewport, setViewport, zoomIn, zoomOut, fitView };
    return () => {
      keyboardActionsRef.current = null;
    };
  }, [keyboardActionsRef, getViewport, setViewport, zoomIn, zoomOut, fitView]);
  return null;
}

interface WindowNodeData {
  win: WindowState;
  isFocused: boolean;
  callbacks: WindowCallbacks;
}

function WindowNode({ data }: NodeProps) {
  const { win, isFocused, callbacks } = data as unknown as WindowNodeData;
  return (
    <Window
      win={win}
      isFocused={isFocused}
      onFocus={callbacks.onFocus}
      onClose={callbacks.onClose}
      onMinimize={callbacks.onMinimize}
      onUrlChange={callbacks.onUrlChange}
      onRename={callbacks.onRename}
      onDuplicate={callbacks.onDuplicate}
    />
  );
}

const nodeTypes = { window: WindowNode };

function MinimapKeyboardController({
  containerRef,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  const { fitView, setViewport, getViewport } = useReactFlow();

  useEffect(() => {
    const minimap = containerRef.current?.querySelector<HTMLDivElement>(".react-flow__minimap");
    if (!minimap) return;

    minimap.setAttribute("tabindex", "0");
    minimap.setAttribute("role", "button");
    minimap.setAttribute(
      "aria-label",
      "Canvas overview minimap. Press Enter to fit view, arrow keys to pan.",
    );

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        void fitView({ duration: reducedMotion ? 0 : 300 });
        return;
      }
      if (e.key === "Escape") {
        minimap.blur();
        containerRef.current?.querySelector<HTMLElement>(".react-flow")?.focus();
        return;
      }
      const step = e.shiftKey ? 200 : 50;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = step;
      else if (e.key === "ArrowRight") dx = -step;
      else if (e.key === "ArrowUp") dy = step;
      else if (e.key === "ArrowDown") dy = -step;
      else return;
      e.preventDefault();
      const { x, y, zoom } = getViewport();
      void setViewport({ x: x + dx, y: y + dy, zoom }, { duration: reducedMotion ? 0 : 100 });
    };

    minimap.addEventListener("keydown", onKeyDown);
    return () => minimap.removeEventListener("keydown", onKeyDown);
  }, [fitView, setViewport, getViewport, containerRef]);

  return null;
}

interface CanvasProps {
  canvasState: L0Canvas;
  onCanvasChange: (next: L0Canvas) => void;
  onUrlChange: (id: string, url: string) => void;
  onAddWindow: (node: WorkspaceNode) => void;
  focusedWindowId: string | null;
  onFocusWindow: (id: string) => void;
  stackOrder: ReadonlyMap<string, number>;
  setZoomRef?: RefObject<((zoom: number) => void) | null>;
  zoomToWindowRef: RefObject<((node: WorkspaceNode) => void) | null>;
}

export function Canvas({
  canvasState,
  onCanvasChange,
  onUrlChange,
  onAddWindow,
  focusedWindowId,
  onFocusWindow,
  stackOrder,
  setZoomRef,
  zoomToWindowRef,
}: CanvasProps) {
  const stateRef = useRef(canvasState);
  useLayoutEffect(() => {
    stateRef.current = canvasState;
  }, [canvasState]);
  const containerRef = useRef<HTMLDivElement>(null);
  const keyboardActionsRef = useRef<KeyboardActions | null>(null);

  useLayoutEffect(() => {
    zoomToWindowRef.current = (node) => {
      const container = containerRef.current;
      if (!container) return;
      const target = fitWindowViewport(node, {
        width: container.clientWidth,
        height: container.clientHeight,
      });
      if (!target) return;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      keyboardActionsRef.current?.setViewport(target, { duration: reducedMotion ? 0 : 250 });
    };
    return () => {
      zoomToWindowRef.current = null;
    };
  }, [zoomToWindowRef]);

  const updateCanvas = useCallback(
    (next: L0Canvas) => {
      stateRef.current = next;
      onCanvasChange(next);
    },
    [onCanvasChange],
  );

  const handleCanvasKeyDown = useCallback((e: ReactKeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
    const target = e.target as HTMLElement;
    if (
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.getAttribute("role") === "textbox"
    ) {
      return;
    }
    if (target.closest(".react-flow__node-window")) {
      return;
    }
    const actions = keyboardActionsRef.current;
    if (!actions) return;
    const step = e.shiftKey ? 200 : 50;
    switch (e.key) {
      case "ArrowLeft": {
        e.preventDefault();
        const vp = actions.getViewport();
        actions.setViewport({ x: vp.x + step, y: vp.y, zoom: vp.zoom });
        break;
      }
      case "ArrowRight": {
        e.preventDefault();
        const vp = actions.getViewport();
        actions.setViewport({ x: vp.x - step, y: vp.y, zoom: vp.zoom });
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        const vp = actions.getViewport();
        actions.setViewport({ x: vp.x, y: vp.y + step, zoom: vp.zoom });
        break;
      }
      case "ArrowDown": {
        e.preventDefault();
        const vp = actions.getViewport();
        actions.setViewport({ x: vp.x, y: vp.y - step, zoom: vp.zoom });
        break;
      }
      case "+":
      case "=":
        e.preventDefault();
        actions.zoomIn();
        break;
      case "-":
        e.preventDefault();
        actions.zoomOut();
        break;
      case "0":
        e.preventDefault();
        actions.fitView();
        break;
      case "Home":
        e.preventDefault();
        actions.setViewport({ x: 0, y: 0, zoom: 1 });
        break;
    }
  }, []);

  const handleWindowClose = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      onCanvasChange({ ...prev, nodes: prev.nodes.filter((n) => n.id !== id) });
    },
    [onCanvasChange],
  );

  const handleWindowMinimize = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const minimizedHeight = 32;
      onCanvasChange({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== id) return n;
          if (n.data.minimized) {
            const restored = n.data.heightBeforeMinimize ?? 300;
            return {
              ...n,
              height: restored,
              data: {
                ...n.data,
                height: restored,
                minimized: false,
                heightBeforeMinimize: undefined,
              },
            };
          }
          return {
            ...n,
            height: minimizedHeight,
            data: {
              ...n.data,
              height: minimizedHeight,
              minimized: true,
              heightBeforeMinimize: n.height,
            },
          };
        }),
      });
    },
    [onCanvasChange],
  );

  const handleWindowRename = useCallback(
    (id: string, title: string) => {
      const prev = stateRef.current;
      onCanvasChange({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, title } } : n)),
      });
    },
    [onCanvasChange],
  );

  const handleWindowDuplicate = useCallback(
    (id: string) => {
      const prev = stateRef.current;
      const src = prev.nodes.find((n) => n.id === id);
      if (!src) return;
      const newId = crypto.randomUUID();
      const newX = src.position.x + 30;
      const newY = src.position.y + 30;
      const copy: WorkspaceNode =
        src.data.kind === "terminal"
          ? {
              ...src,
              id: newId,
              position: { x: newX, y: newY },
              data: {
                ...src.data,
                id: newId,
                x: newX,
                y: newY,
                sessionId: crypto.randomUUID(),
                title: `${src.data.title} (copy)`,
              },
            }
          : {
              ...src,
              id: newId,
              position: { x: newX, y: newY },
              data: {
                ...src.data,
                id: newId,
                x: newX,
                y: newY,
                title: `${src.data.title} (copy)`,
              },
            };
      onCanvasChange({ ...prev, nodes: [...prev.nodes, copy] });
      onFocusWindow(copy.id);
    },
    [onCanvasChange, onFocusWindow],
  );

  const handleNodesChange = useCallback(
    (changes: NodeChangeset) => {
      const prev = stateRef.current;
      const nodes = applyWindowChanges(prev.nodes, changes);
      if (nodes !== prev.nodes) updateCanvas({ ...prev, nodes });
    },
    [updateCanvas],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
      const active = e.target as HTMLElement | null;
      if (!active?.classList.contains("react-flow__node-window")) return;

      const nodeId = active.dataset["id"];
      if (!nodeId) return;

      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        onFocusWindow(nodeId);
        const contentArea = active.querySelector<HTMLElement>("[data-window-content]");
        const focusable = contentArea?.querySelector<HTMLElement>(
          "iframe, textarea, canvas[tabindex]",
        );
        focusable?.focus();
        return;
      }

      const isArrow =
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown";
      if (!isArrow) return;

      e.preventDefault();
      e.stopPropagation();
      onFocusWindow(nodeId);

      const prev = stateRef.current;
      const updatedNodes = prev.nodes.map((n) => {
        if (n.id !== nodeId) return n;

        if (e.altKey) {
          if (n.data.minimized) return n;
          const delta = e.shiftKey ? 10 : 1;
          let w = n.width;
          let h = n.height;

          if (e.key === "ArrowRight") w = Math.max(MIN_WINDOW_WIDTH, w + delta);
          else if (e.key === "ArrowLeft") w = Math.max(MIN_WINDOW_WIDTH, w - delta);
          else if (e.key === "ArrowDown") h = Math.max(MIN_WINDOW_HEIGHT, h + delta);
          else if (e.key === "ArrowUp") h = Math.max(MIN_WINDOW_HEIGHT, h - delta);

          return {
            ...n,
            width: w,
            height: h,
            data: { ...n.data, width: w, height: h },
          };
        } else {
          const delta = e.shiftKey ? 50 : 5;
          let x = n.position.x;
          let y = n.position.y;

          if (e.key === "ArrowLeft") x -= delta;
          else if (e.key === "ArrowRight") x += delta;
          else if (e.key === "ArrowUp") y -= delta;
          else if (e.key === "ArrowDown") y += delta;

          return { ...n, position: { x, y }, data: { ...n.data, x, y } };
        }
      });

      updateCanvas({ ...prev, nodes: updatedNodes });
    };

    container.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => container.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [updateCanvas, onFocusWindow]);

  const handleViewportChange = useCallback(
    (viewport: Viewport) => {
      const prev = stateRef.current.viewport;
      if (prev.x === viewport.x && prev.y === viewport.y && prev.zoom === viewport.zoom) return;
      updateCanvas({
        ...stateRef.current,
        viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom },
      });
    },
    [updateCanvas],
  );

  const handleCreateUrlWindow = useCallback(
    (url: string, kind: "stream" | "iframe") => {
      const containerW = containerRef.current?.clientWidth ?? 800;
      const containerH = containerRef.current?.clientHeight ?? 600;
      const width = 480;
      const height = 320;
      const { viewport } = stateRef.current;
      const x = (containerW / 2 - viewport.x) / viewport.zoom - width / 2;
      const y = (containerH / 2 - viewport.y) / viewport.zoom - height / 2;
      let title = "Browser";
      try {
        title = new URL(url).host;
      } catch {}
      const id = crypto.randomUUID();
      const node: WorkspaceNode = {
        id,
        type: "window",
        position: { x, y },
        width,
        height,
        data: {
          id,
          kind,
          url,
          title: kind === "stream" ? "Stream: " + title : title,
          x,
          y,
          width,
          height,
        },
      };
      onAddWindow(node);
      onFocusWindow(id);
    },
    [onAddWindow, onFocusWindow],
  );

  const handleCreateTerminalWindow = useCallback(
    (sessionId?: string) => {
      const containerW = containerRef.current?.clientWidth ?? 800;
      const containerH = containerRef.current?.clientHeight ?? 600;
      const width = 560;
      const height = 360;
      const { viewport } = stateRef.current;
      const x = (containerW / 2 - viewport.x) / viewport.zoom - width / 2;
      const y = (containerH / 2 - viewport.y) / viewport.zoom - height / 2;
      const id = crypto.randomUUID();
      const node: WorkspaceNode = {
        id,
        type: "window",
        position: { x, y },
        width,
        height,
        data: {
          id,
          kind: "terminal",
          sessionId: sessionId ?? crypto.randomUUID().slice(0, 8),
          title: "Terminal",
          x,
          y,
          width,
          height,
        },
      };
      onAddWindow(node);
      onFocusWindow(id);
    },
    [onAddWindow, onFocusWindow],
  );

  const windowTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of canvasState.nodes) {
      if (node.data.kind === "terminal" && node.data.sessionId != null) {
        map.set(node.data.sessionId, node.data.title);
      }
    }
    return map;
  }, [canvasState.nodes]);

  const callbacks = useMemo(
    () => ({
      onFocus: onFocusWindow,
      onClose: handleWindowClose,
      onMinimize: handleWindowMinimize,
      onUrlChange,
      onRename: handleWindowRename,
      onDuplicate: handleWindowDuplicate,
    }),
    [
      onFocusWindow,
      handleWindowClose,
      handleWindowMinimize,
      onUrlChange,
      handleWindowRename,
      handleWindowDuplicate,
    ],
  );

  const nodes = useMemo(
    () =>
      canvasState.nodes.map((node) => ({
        id: node.id,
        type: "window" as const,
        position: node.position,
        width: node.width,
        height: node.height,
        className: "focus:outline-none focus-visible:outline-none",
        zIndex: stackOrder.get(node.id) ?? 0,
        ariaLabel:
          node.data.kind === "terminal"
            ? `Terminal: ${node.data.sessionId ?? "new session"}`
            : `${node.data.kind}: ${node.data.url ?? "(no url)"}`,
        data: {
          win: node.data,
          isFocused: focusedWindowId === node.id,
          callbacks,
        },
        dragHandle: ".drag-handle",
      })),
    [canvasState.nodes, focusedWindowId, stackOrder, callbacks],
  );

  return (
    <div
      data-tutorial="canvas"
      ref={containerRef}
      className="absolute inset-0 overflow-hidden bg-dark-canvas"
    >
      <h2 className="sr-only">Workspace canvas</h2>
      <ReactFlow
        aria-label="Window manager canvas"
        tabIndex={0}
        onKeyDown={handleCanvasKeyDown}
        nodes={nodes}
        nodeTypes={nodeTypes}
        edges={[]}
        onNodesChange={handleNodesChange}
        onViewportChange={handleViewportChange}
        defaultViewport={{
          x: canvasState.viewport.x,
          y: canvasState.viewport.y,
          zoom: canvasState.viewport.zoom,
        }}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        elevateNodesOnSelect={false}
        proOptions={{ hideAttribution: true }}
        ariaLabelConfig={{ "controls.interactive.ariaLabel": "Toggle pan and zoom" }}
        style={
          {
            "--xy-background-color-default": "var(--color-dark-canvas)",
            "--xy-background-pattern-dots-color-default": "var(--color-dark-canvas-grid)",
            "--xy-background-pattern-lines-color-default": "var(--color-dark-canvas-grid)",
            "--xy-background-pattern-cross-color-default": "var(--color-dark-canvas-grid)",
            "--xy-controls-button-background-color-default": "var(--color-surface-dark)",
            "--xy-controls-button-background-color-hover-default": "var(--color-surface-dark-soft)",
            "--xy-controls-button-color-default": "var(--color-on-dark-soft)",
            "--xy-controls-button-color-hover-default": "var(--color-on-dark)",
            "--xy-controls-button-border-color-default": "var(--color-dark-hairline)",
            "--xy-minimap-background-color-default": "var(--color-surface-dark-elevated)",
            "--xy-node-background-color-default": "var(--color-surface-dark)",
            "--xy-node-border-default": "1px solid var(--color-dark-hairline)",
          } as React.CSSProperties
        }
      >
        <Background />
        <Controls />
        {setZoomRef && <ZoomController setZoomRef={setZoomRef} containerRef={containerRef} />}
        <MinimapKeyboardController containerRef={containerRef} />
        <KeyboardController keyboardActionsRef={keyboardActionsRef} />
        <MiniMap
          aria-label="Canvas overview minimap"
          style={{
            width: 156,
            height: 96,
            bottom: 36,
            right: 16,
          }}
          nodeColor={(node) =>
            node.id === focusedWindowId ? "var(--color-primary)" : "var(--color-on-dark-soft)"
          }
          nodeStrokeWidth={0}
          nodeBorderRadius={1}
          maskColor="color-mix(in srgb, var(--color-surface-dark) 70%, transparent)"
          maskStrokeColor="var(--color-primary)"
          maskStrokeWidth={1.5}
          className="!bg-surface-dark/85 backdrop-blur-md border border-dark-hairline rounded-md"
        />
        {canvasState.nodes.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-on-dark-muted font-mono text-[13px] pointer-events-none z-[5]">
            <Plus size={32} aria-hidden />
            <div className="font-medium text-on-dark-strong">No windows yet</div>
            <div className="max-w-[280px] text-center text-on-dark-muted text-[12px] leading-relaxed">
              Click the <span className="text-primary">+</span> button (right bottom) to add a
              terminal or browser window,
              <br />
              or press{" "}
              <kbd className="bg-surface-dark-elevated border border-dark-hairline px-1 rounded text-[11px]">
                Mod+K
              </kbd>{" "}
              for the command palette.
            </div>
          </div>
        )}
      </ReactFlow>
      <CreateWindowFab
        onCreateUrlWindow={handleCreateUrlWindow}
        onCreateTerminalWindow={handleCreateTerminalWindow}
        windowTitles={windowTitles}
      />
    </div>
  );
}
