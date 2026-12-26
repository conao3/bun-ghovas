<p align="center"><img src="docs/assets/banner.png" alt="ghovas: Browser-native window manager that arranges terminal, stream and iframe windows on an infinite canvas" width="880"></p>
<p align="center"><strong>Browser-native window manager that arranges terminal, stream and iframe windows on an infinite canvas</strong></p>
<p align="center"><a href="https://github.com/conao3/bun-ghovas/actions/workflows/ci.yml"><img src="https://github.com/conao3/bun-ghovas/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/github/license/conao3/bun-ghovas" alt="License"></a> <a href="https://github.com/conao3/bun-ghovas/stargazers"><img src="https://img.shields.io/github/stars/conao3/bun-ghovas?style=flat" alt="GitHub stars"></a></p>
<p align="center"><a href="#features">Features</a> | <a href="#architecture">Architecture</a> | <a href="#development">Development</a> | <a href="#license">License</a></p>
<h1>ghovas</h1>

Arrange terminal, stream and iframe windows side by side on an infinite canvas in a multi-layer workspace.

The name `ghovas` contracts `ghostty` and `canvas`, from arranging `ghostty-web` terminal windows on an infinite canvas.

![Canvas with two terminal windows and an iframe window under the L1–L3 layer bars](images/canvas.png)

The screenshots in this README use dummy data.

## Features

- **L0 infinite canvas** — `@xyflow/react` ベースの無限キャンバス (pan / zoom / Background / built-in MiniMap / Controls)。Window は ReactFlow の custom node、drag は title bar の `.drag-handle`、resize は `NodeResizer` で 8 方位対応 (`src/web/Canvas.tsx`)
- **L1 / L2 / L3 layer switching** — per-layer UI mode (horizontal-tabs / vertical-tabs / floating capsule) and per-layer visibility (`src/web/LayerBar.tsx`, `src/web/LayerStripFloating.tsx`)
- **Terminal windows** — backed by ghostty-web and node-pty. The terminal distinguishes connection loss from process exit. Select **Reconnect** to retry; if the original session is still running, the terminal restores its scrollback. Minimizing leaves the session running.
  - To share a PTY, choose **Terminal** and attach to an existing session. Each viewer sees the shared output and a viewer number. The first viewer controls input and size. The lock indicator identifies the controller.
  - Choose **Transfer to...** to hand control directly to another viewer, or **Release** to let any viewer choose **Acquire control**. If the controller leaves, remaining viewers can acquire control. Closing the last window ends the session. An unexpected disconnect preserves it for reconnection.
- **Stream windows** display the latest 500 events from an HTTP or HTTPS URL. Choose **Stream** from the create menu. The browser fetches without credentials, so cross-origin sources must allow CORS. Workspace files store the URL. Avoid secrets in URLs.
  - Serve SSE with `Content-Type: text/event-stream` or send one JSON value per line. SSE event names and JSON fields such as `type`, `event` and `level` label each row. Invalid JSON and records over 65,536 characters produce warnings while reading continues.
  - Filter by label or payload. **Pause scroll** keeps receiving events and **Resume scroll** jumps to the latest match. **Clear** empties the local view. **Reconnect** starts a fresh request. Minimizing keeps the subscription active and closing cancels it.
- **Iframe windows** — with URL bar (`src/web/Window.tsx`)
- **Create window** opens a menu for iframe, stream and terminal windows (`src/web/CreateWindowFab.tsx`)
- **`Mod+K` command palette** — search for a window title and select **Zoom to …** to bring that window to the front and fit it in view on the current canvas.
- **Bottom status bar** — active L0/L1/L2/L3 IDs and zoom percentage (`src/web/StatusBar.tsx`)
- **Workspace persistence** — `GET` / `PUT /workspace`, debounce auto-save, boot load。保存形式は ReactFlow native `viewport` + `nodes`。旧形式からの client-side migration は `src/web/lib/workspaceMigration.ts` (`src/server/workspaceStore.ts`, `src/web/lib/workspaceClient.ts`, `src/web/lib/useWorkspacePersistence.ts`)
- **Terminal session picker** — attach to an existing PTY or configure a new shell/cwd/env before spawning (`src/web/SessionPicker.tsx`)
- **Claude design system** — color palette: coral primary (`#cc785c`), cream surfaces (`#faf9f5`), warm dark chrome (`#181715`); typography: Source Serif 4 (headings), Inter (body), JetBrains Mono (code/UI); no custom tokens — all values from the Claude design reference (`src/web/index.css`)

## Architecture

The frontend is React 19, bundled by `Bun.build` and served from `/main.js`. React Aria Components (RAC) primitives are wrapped in `src/web/components/`. The backend runs under `Bun.serve`, handling HTTP and WebSocket on the same port. A PTY manager (`src/server/pty.ts`) uses the node-pty native module to spawn shells; the workspace store (`src/server/workspaceStore.ts`) persists each named workspace to `data/workspaces/<name>.json` (`default` when no name is given). Terminal sessions communicate over `/ws` with a JSON wire protocol (`open` / `input` / `resize` / `close` / `output` / `exit` / `error`) — see `src/server/pty.ts` for the full message shapes.

Canvas surface は `@xyflow/react` v13 が pan / zoom / node positioning / built-in MiniMap / Controls を提供。Window は `nodeTypes.window` の custom node として render され、drag は `dragHandle: ".drag-handle"`、resize は `<NodeResizer>` を経由。terminal / iframe コンテンツは zoom 中も物理サイズを維持するため `useFlowZoom` で逆 transform (`scale(1/zoom)`) を当てる (`src/web/lib/useFlowZoom.ts`)。

```text
src/
├── server/
│   ├── index.ts              # Bun.serve entry — HTTP + WebSocket routing
│   ├── pty.ts                # PTY manager, node-pty native, /ws handler
│   ├── ringBuffer.ts         # Bounded scrollback for reattaching
│   ├── writeQueue.ts         # Ordered, bounded PTY input
│   ├── closeOnExec.ts        # Keeps PTY descriptors out of other shells
│   ├── requestOrigin.ts      # Same-origin check for WebSocket and writes
│   └── workspaceStore.ts     # Named workspaces, data/workspaces/<name>.json
├── shared/
│   └── types.ts              # Shared TypeScript types
└── web/
    ├── main.tsx              # React entry point
    ├── App.tsx               # Root layout, keyboard bindings
    ├── Canvas.tsx            # L0 infinite canvas (pan / zoom / drag)
    ├── LayerBar.tsx          # L1–L3 layer strips (horizontal/vertical/floating)
    ├── LayerStripFloating.tsx # Draggable floating capsule strip
    ├── Window.tsx            # Iframe window + URL bar
    ├── CreateWindowFab.tsx   # FAB + popover for window creation
    ├── CommandPalette.tsx    # Mod+K command palette
    ├── StatusBar.tsx         # Bottom bar (layers + zoom)
    ├── components/           # Wrapped RAC primitives
    │   ├── Button.tsx
    │   ├── Modal.tsx
    │   ├── Tabs.tsx
    │   ├── Terminal.tsx      # ghostty-web terminal component
    │   └── TextField.tsx
    └── lib/
        ├── ptyClient.ts               # WebSocket PTY client
        ├── useFlowZoom.ts             # Inverse zoom transform for terminal/iframe
        ├── useWorkspacePersistence.ts # Auto-save hook
        ├── workspaceClient.ts         # HTTP workspace API client
        └── workspaceMigration.ts      # Client-side workspace format migration
```

## Native (electrobun) — experimental

macOS only. Wraps the web app in an Electrobun native window.

```sh
bun run dist:native:run
```

`dist:native:run` builds and launches the native window. `dist:native` produces distributable artifacts in `dist-native/` without opening the window.

> Note: electrobun targets macOS. The native window does not run on Linux or Windows (PoC scope).

## Development

Requires Nix with flakes (`nix develop` activates the devShell with Bun and node-pty build dependencies).

One-shot startup via [devo](https://github.com/conao3/rust-devo):

```sh
devo session start-session
```

Or manually:

```sh
bun install
bun run dev
```

`bun run dev` starts the server with watch/rebuild on port 3000. Note: node-pty under Bun requires a `tty.ReadStream` EAGAIN workaround; the implementation is in `src/server/pty.ts`.

## Running

The server listens on `127.0.0.1:3000` by default. Set `PORT` to change the port.
To listen on all IPv4 interfaces, run `HOST=0.0.0.0 bun run dev`.
Only do this on a trusted network because anyone who can reach the server can open a shell.

```sh
bun run src/server/index.ts
```

```sh
bun run scripts/pty-smoke.ts
```

The smoke test creates its own terminal session on the local server. Set `PORT` to target a separate instance.

The server answers WebSocket handshakes and non-GET requests with HTTP 403 when their `Origin` host does not match `Host` or `X-Forwarded-Host`. A reverse proxy must pass the public host in one of these headers. Clients that send no `Origin`, such as `curl` and the smoke test, are accepted.

## Testing

```sh
make test
```

`make test` runs the Vitest suite in `tests/`. `make check` runs the nixfmt and oxfmt format checks, lint, typecheck, and tests; run it inside `nix develop`.

## Keyboard Shortcuts

![Command palette listing window and layer commands](images/command-palette.png)

| Shortcut | Action                  |
| -------- | ----------------------- |
| `Mod+K`  | Toggle command palette  |
| `Mod+,`  | Open settings           |
| `Alt+0`  | Cycle next canvas in L0 |
| `Alt+1`  | Cycle next canvas in L1 |
| `Alt+2`  | Cycle next canvas in L2 |
| `Alt+3`  | Cycle next canvas in L3 |
| `Mod+W`  | Close focused window    |
| `Mod+]`  | Focus next window       |
| `Mod+[`  | Focus previous window   |

`Mod` is Cmd or Ctrl. These are the defaults in `src/web/lib/shortcuts.ts`; rebind them in Settings > Keyboard.

## Workspace Persistence

The server rejects malformed layouts and invalid names with HTTP 400. Every layer branch must lead to an L0 canvas; an L0 canvas may contain no windows. Viewport values and window geometry must be finite, with positive zoom and window dimensions. When loading older layouts, the client fills in missing child canvases and restores each canvas's saved viewport.


```sh
# Save workspace state (add ?name=<name> for a workspace other than default)
curl -X PUT -H 'content-type: application/json' \
  -d '{"workspace":{
    "l3":[{"id":"default-l3","name":"L3"}],
    "l2":[{"id":"default-l2","name":"L2","parentL3":"default-l3"}],
    "l1":[{"id":"default-l1","name":"L1","parentL2":"default-l2"}],
    "l0":[{"id":"canvas-1","parentL1":"default-l1","viewport":{"x":0,"y":0,"zoom":1},"nodes":[]}],
    "layerConfig":{
      "0":{"uiMode":"horizontal-tabs","visible":true},
      "1":{"uiMode":"horizontal-tabs","visible":true},
      "2":{"uiMode":"horizontal-tabs","visible":true},
      "3":{"uiMode":"horizontal-tabs","visible":true}
    }
  }}' \
  http://localhost:3000/workspace

# Load workspace state
curl http://localhost:3000/workspace
```

## License

Apache-2.0
