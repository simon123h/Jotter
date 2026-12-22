# ADR 0027: Use Storage Access Framework (SAF) on Android

- **Status**: Accepted
- **Date**: 2026-12-22
- **Supersedes**: [ADR 0025](./0025-android-vaults-in-documents.md)
- **Related**: [ADR 0017](./0017-mobile-app.md), issue #206

## Context

Previously, Jotter stored Android vaults inside `Documents/` using `@capacitor/filesystem` and required `MANAGE_EXTERNAL_STORAGE` (All files access) on Android 11+. This had two drawbacks:

1. F-Droid reviewers questioned why a local task manager needs broad access to every file on the device rather than only the user-selected folder.
2. Issue #206 asked to allow picking arbitrary vault folders outside `Documents/` (including SD cards).

## Decision

Switch Android file access to the Storage Access Framework (`ACTION_OPEN_DOCUMENT_TREE` with persisted `content://` tree URIs) via a native Capacitor plugin (`SafFsPlugin.java`) implementing `FsPort`, and remove `MANAGE_EXTERNAL_STORAGE`, `READ_EXTERNAL_STORAGE`, and `WRITE_EXTERNAL_STORAGE` from `AndroidManifest.xml`.

To keep SAF performance practical for one-file-per-task vaults:

- Use `DocumentsContract` cursor queries directly (one IPC query per folder) instead of `DocumentFile.listFiles()`.
- Maintain an in-memory `docIdCache` (`treeUri|path -> documentId`) populated on `list()`, `mkdir()`, and `writeBytes()`, pruned on `list()` / `remove()` / `rename()`, with automatic one-shot eviction and retry on `FileNotFoundException`.
- Use a small thread pool (`Executors.newFixedThreadPool(4)`) and read changed files / run bulk actions in parallel batches of 4.
- Return `{ size, mtime }` directly from `SafFsPlugin.writeText()` to avoid a follow-up `stat()` round-trip after writes.
- Render immediately from the IndexedDB cache on warm startup and refresh in the background (`backgroundSync`).
- Keep `QuickAddSheet` optimistic so rapid capture does not block on file writes.
- Provide a one-tap guided re-link flow (using `DocumentsContract.EXTRA_INITIAL_URI`) for existing vaults that still use legacy `Documents/` paths, preserving their `vault.id` and cached index.

## Consequences

- Jotter's own `AndroidManifest.xml` requires zero storage permissions.
- Users can pick any vault folder on internal storage or SD cards (closes #206).
- Warm startups render immediately from IndexedDB; cold initial scans of large vaults take longer than raw `java.io.File` access but show progress (`done / total`).
- **Write atomicity trade-off (relative to [ADR 0009](./0009-cross-platform-atomic-writes.md)):** Because SAF does not guarantee POSIX atomic rename-over-existing across providers, `SafFsPlugin.writeBytes()` writes directly into the existing document using `openOutputStream(docUri, "wt")` (with `rw` + `truncate(0)` fallback). A process kill or full disk mid-write could truncate a file. Overwrite renames in `SafFsPlugin.rename()` copy into the destination before deleting the source so a failed rename never deletes the destination.
- **In-app attachment previews:** `SafFs.fileUrl()` returns `''` because `content://` URIs are not directly convertible via `Capacitor.convertFileSrc`.
- We own and maintain `SafFsPlugin.java` (~600 lines) for Android SAF access.
