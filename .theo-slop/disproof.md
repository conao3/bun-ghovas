# Stage 2 independent disproof

Auditor commit 32c41ffb0cd15c4c2c43267fbe390af3e00fac32

5 survived, 1 disproved, 0 vetoed.

Counts cover A01-A06 only. Reviewed the API snapshot, callers and tests. Node 24.22.3 probes ran type-stripped source in memory with simulated hook state, ordered effects, timers, storage and fetch. These were isolated checks. No browser mount or Vitest rerun. The ten passing runs in baseline.json are Stage 1 evidence only. No public symbol, test, workflow or application change.

## Audit findings

### A01 (survived) Active deletion can overwrite default

WorkspacesPanel.tsx:108-121,189-190 permits deleting active A. Unlike handleLoad, it switches names before awaiting the layout. Settings.tsx:132-134 forwards the callbacks from App.tsx:733-735. In useWorkspacePersistence.ts:53-68 the name change arms a 500 ms save with A. A prompt replacement can cancel it, but pending, 404 and failed GET probes each produced PUT /workspace?name=default with A. A 404 creates a copy if default is absent. A failed GET can overwrite existing data. server/index.ts:224-239 accepts the valid layout and workspaceStore.ts:70-87 replaces the file. Prevent saves while the destination is unresolved, including on error.

### A02 (survived) Empty canvas saves the seed without edits

App.tsx:50-145,160,189 initializes the active canvas with four windows. GeneralPanel.tsx:12-15 labels blank as Empty canvas. In useWorkspacePersistence.ts:33-62 the blank effect sets the hydration ref synchronously. Even if React skips a same-object state update, the next mount effect sees true. With A selected the timer sent the validated seed to /workspace?name=A without a GET or edit. Protect the saved layout and preserve INITIAL_WORKSPACE for explicit reset.

### A03 (survived) Storage exceptions interrupt startup and switching

In useWorkspacePersistence.ts:19-35 the name initializer runs before either effect. A throwing getItem raised SecurityError during initialization. The null fallback and guarded mode reader cannot catch it. With reads working and setItem throwing, switchCurrent failed before setCurrentName. The panel catch cannot undo the preceding layout replacement in handleLoad. Preserve the in-memory selection when storage fails.

### A04 (disproved) Two active startup readers

GeneralPanel.tsx:8-30 initializes the control and useWorkspacePersistence.ts:7-15,35-40 selects startup behavior. Both returned blank only for blank and restore-last for null, unknown, restore-last and a throwing read. Duplication is real, but neither call is dead. Sharing the private helpers through generalSettings.ts would only reorganize working code. Reject as low-signal churn.

### A05 (survived) Duplicate Ctrl+K assertion

tests/web/shortcuts.test.ts:5-36 defaults metaKey to false. The first two constructed events were deeply equal and both returned true with the same def. shortcuts.ts:166-173 compares values only. Remove only the generic exact-match example. Keep explicit Ctrl-only, Meta-only and uppercase checks. No timing credit.

### A06 (survived) Unused test write fixture

vitest.config.ts loads tests/setup.ts in Node. A scan of Bun references in src and tests found no write consumer or alias. workspaceStore.ts:55-87 reads with Bun.file but uses fs.writeFile for both publication modes, including the concurrent cases in tests/server/workspaceStore.test.ts. tests/server/pty.test.ts supplies its own sleep. Only the write property and its writeFile import are dead. Keep file().text() and readFile.

## Supplemental checks outside the audit count

### 10wh (vetoed) Omitting layers

Replayed 10wh.md on Node 24.22.3 with alternating arm order, three warmups and twelve measured pairs of 20 encodes. Both sizes (2029974 and 1014985 bytes) validated and migrated equally. Median 1.553x, order statistics 3 and 10 at 1.498x and 1.649x. The lower bound misses 1.5x. Independently, workspaceClient.ts:19-35 sends the full state. workspaceStore.ts:55-87 and server/index.ts:213-239 return stored fields unchanged. Migration recomputes layers for the web client, but raw GET and file consumers can observe its loss. WorkspaceState requires layers in the API snapshot. Preserve legacy inputs too.

### ci-wins (disproved) Combining CI jobs

.github/workflows/ci.yml has three independent installs and distinct typecheck, test and lint checks. Sequential warm-cache frozen installs estimate aggregate work only. They do not establish faster hosted completion with plain bun install or equivalent required checks. No measured benefit for cache, cancellation or timeout changes. Leave CI unchanged.

### sleep (vetoed) Child lifetime and controlled sleep

Keep sleep 5 after DONE in tests/server/server.test.ts:189 and sleep 20 at line 210. The first keeps the shell alive until close and the second keeps a later PTY alive during the hangup assertion. Neither duration is a required wait. tests/server/pty.test.ts:21-35 advances a mocked promise explicitly.
