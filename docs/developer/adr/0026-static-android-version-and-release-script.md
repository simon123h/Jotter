# ADR 0026: Static Android Version Literals and Release Script

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

`apps/mobile/android/app/build.gradle` previously computed `versionCode` and `versionName` dynamically using Groovy functions (`git describe --tags` / environment variables).

When packaging Jotter for F-Droid (`fdroiddata`), `fdroidserver`'s `checkupdates` tool parses `build.gradle` statically without executing Gradle or `git`. Dynamic Groovy expressions caused `checkupdates` to fail with `Couldn't find any version information`, blocking automated F-Droid updates (`AutoUpdateMode: Version`, `UpdateCheckMode: Tags`).

## Decision

1. **Static literals in `build.gradle`**: `apps/mobile/android/app/build.gradle` stores literal `versionCode` (`major * 10000 + minor * 100 + patch`) and `versionName` (`"X.Y.Z"`) values directly in `defaultConfig`.
2. **Release script (`scripts/release.sh`)**: To avoid manual version-bumping chores and drift between `build.gradle` and Git tags, releases are created with `./scripts/release.sh <X.Y.Z> [--push]`, which updates `build.gradle`, commits `chore(release): v<X.Y.Z>`, and creates the `v<X.Y.Z>` Git tag.

## Consequences

- F-Droid's `checkupdates` and `fdroid build` work automatically on every new `vX.Y.Z` tag.
- Each release includes a `chore(release): vX.Y.Z` commit updating `apps/mobile/android/app/build.gradle`.
