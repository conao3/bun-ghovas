import { useEffect, useRef, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import type { ControlState } from "../../server/pty";
import { init, Terminal as GhosttyTerminal, FitAddon } from "ghostty-web";
import { connectPtySession, type PtyHandle } from "../lib/ptyClient";
import { useAnnounce } from "../lib/LiveAnnouncer";
import { useToast } from "../lib/toast";
import { Button } from "./Button";

const wasmReady: Promise<void> = init();

interface TerminalProps {
  sessionId: string;
  shell?: string;
  cwd?: string;
  scrollbackMiB?: number;
  env?: Record<string, string>;
}

export function Terminal({ sessionId, shell, cwd, scrollbackMiB, env }: TerminalProps) {
  const client = useRef<PtyHandle | null>(null);
  const [control, setControl] = useState<ControlState | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [overlay, setOverlay] = useState<string | null>("Connecting…");
  const [reconnectKey, setReconnectKey] = useState(0);
  const announce = useAnnounce();
  const toast = useToast();
  const prevOverlayRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let disposed = false;
    let term: GhosttyTerminal | null = null;
    let handle: PtyHandle | null = null;

    wasmReady
      .then(() => {
        if (disposed) return;
        const rootStyle = getComputedStyle(document.documentElement);
        term = new GhosttyTerminal({
          fontSize: 13,
          fontFamily: "monospace",
          theme: {
            background: rootStyle.getPropertyValue("--color-surface-dark").trim(),
            foreground: rootStyle.getPropertyValue("--color-on-dark-strong").trim(),
          },
        });

        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);
        term.open(el);
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
        fitAddon.fit();

        const dims = fitAddon.proposeDimensions();
        const cols = dims?.cols ?? 80;
        const rows = dims?.rows ?? 24;

        handle = connectPtySession({
          sessionId,
          cols,
          rows,
          shell,
          cwd,
          scrollbackMiB,
          env,
          onControl: setControl,
          onOpen: () => setOverlay(null),
          onDisconnect: () => setOverlay("Disconnected"),
          onOutput: (data) => term?.write(data),
          onExit: (code, signal) => {
            const msg = signal ? `exited (signal ${signal})` : `exited (code ${code ?? "?"})`;
            setOverlay(msg);
            if (signal || (typeof code === "number" && code !== 0)) {
              toast.show("error", `terminal ${sessionId}: ${msg}`);
            }
          },
          onError: (message) => {
            setOverlay(`error: ${message}`);
            toast.show("error", `terminal ${sessionId}: error: ${message}`);
          },
        });

        client.current = handle;
        term.onData((data) => handle?.sendInput(data));
        term.onResize(({ cols: c, rows: r }) => handle?.resize(c, r));
        fitAddon.observeResize();
      })
      .catch((err: unknown) => {
        if (!disposed) setOverlay(`init error: ${String(err)}`);
      });

    return () => {
      disposed = true;
      client.current = null;
      handle?.close();
      term?.dispose();
    };
  }, [sessionId, shell, cwd, scrollbackMiB, env, reconnectKey]);

  useEffect(() => {
    const prev = prevOverlayRef.current;
    prevOverlayRef.current = overlay;
    if (prev === undefined) return;
    if (overlay === "Reconnecting…") {
      announce("Terminal reconnecting.", "polite");
    } else if (overlay === null && prev === "Reconnecting…") {
      announce("Terminal reconnected.", "polite");
    } else if (overlay === "Disconnected") {
      announce("Terminal disconnected. Press Reconnect to retry.", "assertive");
    } else if (overlay && overlay !== "Connecting…") {
      announce("Terminal " + overlay + ".", "assertive");
    }
  }, [overlay, sessionId, announce]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F6" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        document.querySelector<HTMLElement>(".react-flow")?.focus();
      }
    };
    el.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => el.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, []);

  const showReconnect =
    overlay !== null &&
    !overlay.startsWith("init error:") &&
    overlay !== "Reconnecting…" &&
    overlay !== "Connecting…";

  return (
    <div
      ref={wrapperRef}
      className="relative flex flex-col w-full h-full"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
      }}
    >
      {control && !overlay && (
        <div className="flex items-center gap-2 px-2 py-1 bg-surface-dark-elevated text-on-dark-strong text-xs overflow-x-auto whitespace-nowrap shrink-0">
          <span>Viewer {control.viewer}</span>
          {control.owner === control.viewer ? (
            <>
              <span role="status" className="flex items-center gap-1">
                <LockOpen size={13} /> In control
              </span>
              <Button variant="ghost" onPress={() => client.current?.release()}>
                Release
              </Button>
              {control.viewers.length > 1 && (
                <select
                  aria-label="Transfer terminal control"
                  className="bg-surface-dark"
                  value=""
                  onChange={(e) => client.current?.transfer(e.target.value)}
                >
                  <option value="" disabled>
                    Transfer to...
                  </option>
                  {control.viewers
                    .filter((id) => id !== control.viewer)
                    .map((id) => (
                      <option key={id} value={id}>
                        Viewer {id}
                      </option>
                    ))}
                </select>
              )}
            </>
          ) : (
            <>
              <span role="status" className="flex items-center gap-1">
                <Lock size={13} />{" "}
                {control.owner ? "Controlled by viewer " + control.owner : "Read only"}
              </span>
              {!control.owner && (
                <Button variant="ghost" onPress={() => client.current?.acquire()}>
                  Acquire control
                </Button>
              )}
            </>
          )}
        </div>
      )}
      <div ref={containerRef} className="w-full flex-1 min-h-0" />
      {overlay && (
        <div className="absolute bottom-0 left-0 right-0 py-1 px-2 bg-black/75 text-error font-mono text-[12px] flex items-center gap-2">
          <span>{overlay}</span>
          {showReconnect && (
            <Button
              variant="secondary"
              onPress={() => {
                setOverlay("Reconnecting…");
                setReconnectKey((k) => k + 1);
              }}
            >
              Reconnect
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
