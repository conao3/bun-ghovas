# Stage 1 audit

Six static findings await independent verification. No source or test changes. The ten full runs passed 122 tests each across 18 files, with a median of 1.524 s and no observed flakes. The passing suite does not exercise the startup and deletion sequences below.

## A01 (high) Deleting the active workspace can overwrite default

src/web/settings/WorkspacesPanel.tsx:109-115, src/web/lib/useWorkspacePersistence.ts:53-68

Delete active A with a distinct default. Delay the default GET response past 500 ms or reject it. The name changes first, so the effect schedules PUT /workspace?name=default with A still in memory. A 404 also leaves A selected as content.

Check the outgoing body with delayed, missing and failed loads. Suspend saves until both the fallback name and layout are ready.

## A02 (high) Blank startup autosaves over the last named workspace

src/web/lib/useWorkspacePersistence.ts:33-62, src/web/App.tsx:50-80,160, src/web/settings/GeneralPanel.tsx:14

Select Empty canvas with a saved workspace A current and reload. The first effect marks the seeded layout hydrated without loading A. The next effect schedules a save under A after 500 ms without user edits. INITIAL_WORKSPACE also contains terminal nodes.

Observe PUTs before any edit. A blank start should leave saved A intact and show no windows.

## A03 (medium) Unavailable local storage prevents startup

src/web/lib/useWorkspacePersistence.ts:19-24,33

Make localStorage.getItem throw SecurityError. The useState initializer reads the current name without a catch during App render, before the guarded startup mode read.

Mount with storage disabled. Check that default can load and that a failed setItem does not prevent switching.

## A04 (low) Startup mode decoding is duplicated

src/web/settings/GeneralPanel.tsx:8-25, src/web/lib/useWorkspacePersistence.ts:7-15

Both readers use the same storage key, accept only blank as an override and fall back to restore-last on error.

Compare blank, missing, unknown and throwing reads before consolidating in generalSettings.

## A05 (low) Two Ctrl+K examples exercise the same branch

tests/web/shortcuts.test.ts:14-36

makeEvent defaults metaKey to false. The first two matchesShortcut cases therefore pass identical event values and def and both expect true.

Retain the explicit Ctrl-only case. The Meta-only case has distinct coverage.

## A06 (low) Unused Bun.write stub

tests/setup.ts:1-7, src/server/workspaceStore.ts:65-87

No Bun.write calls in src or tests. The store now writes through fs.writeFile. Bun.file is still used for reading.

Search for Bun.write and rerun make test without the write property and its import in a later stage.

## Test exclusions

No vacuous test or unnecessary real sleep established. The shell sleeps in tests/server/server.test.ts:189,210 keep child processes alive and are excluded. The sleep in tests/server/pty.test.ts:21-30 is a controlled promise.
