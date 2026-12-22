# ADR 0025: Android Vaults Stay Inside Documents

- **Status**: Superseded by [ADR 0027](./0027-android-saf.md)
- **Date**: 2026-12-13
- **Related**: [ADR 0017](./0017-mobile-app.md), issue #206

## Context

On Android, Jotter stores vaults inside the shared `Documents` directory (`Directory.Documents` via `@capacitor/filesystem`). Issue #206 asked to allow choosing any folder on the device (such as folders outside `Documents` or on an SD card).

Supporting arbitrary folders on Android 11+ requires using the Storage Access Framework (SAF, `ACTION_OPEN_DOCUMENT_TREE` with persisted `content://` tree URIs) and a custom native plugin for directory listing, file reads/writes, and renames.

Because Jotter's vault format stores **one Markdown file per task**, a vault commonly contains hundreds or thousands of small files:

- Under `@capacitor/filesystem` in `Documents`, file operations run in-process via standard `java.io.File` syscalls.
- Under SAF, every `stat`, `openInputStream`, `createDocument`, and `renameDocument` is a cross-process Binder IPC call to `DocumentsProvider`. Using `DocumentFile.listFiles()` also introduces N+1 `ContentResolver.query()` calls per file, turning a single vault scan into thousands of IPC round-trips.
- Atomic write-then-rename semantics (`apps/mobile/src/data/fs.ts`) are slower and less consistent across third-party `DocumentsProvider` implementations.

## Decision

Keep Android vaults restricted to folders inside `Documents` (`Directory.Documents`) and do not add Storage Access Framework (`content://` tree URI) support.

## Consequences

- Vault scans, reads, and atomic writes remain fast and reliable on Android without custom native Kotlin code.
- Users who sync vaults with tools like Syncthing, Nextcloud, or FolderSync must place their vault folder inside `Documents`.
- If demand for arbitrary folders grows significantly in the future, `apps/mobile/src/data/fs.ts` already abstracts file operations behind a single interface, so a `DocumentsContract`-based plugin could be added later without changing the rest of the mobile app.

## Alternatives Considered

- **Add a custom Kotlin Capacitor plugin using `DocumentsContract` / `DocumentFile`.** Doable, but adds native Android maintenance, device-only testing overhead, and noticeable IPC latency for large one-file-per-task vaults.
