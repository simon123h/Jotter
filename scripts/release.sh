#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <version> [--push]"
  echo "Example: $0 7.0.1"
  exit 1
fi

VERSION="${1#v}"
PUSH="${2:-}"

if ! [[ "$VERSION" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "Error: version must be in X.Y.Z format (got: $1)" >&2
  exit 1
fi

MAJOR="${BASH_REMATCH[1]}"
MINOR="${BASH_REMATCH[2]}"
PATCH="${BASH_REMATCH[3]}"
VERSION_CODE=$((MAJOR * 10000 + MINOR * 100 + PATCH))

GRADLE_FILE="apps/mobile/android/app/build.gradle"
sed -i -E "s/^([[:space:]]*versionCode )[0-9]+/\1${VERSION_CODE}/" "$GRADLE_FILE"
sed -i -E "s/^([[:space:]]*versionName )\".*\"/\1\"${VERSION}\"/" "$GRADLE_FILE"

git add "$GRADLE_FILE"
git commit -m "chore(release): v${VERSION}"
git tag "v${VERSION}"

echo "Tagged v${VERSION} (versionCode ${VERSION_CODE})."
if [ "$PUSH" = "--push" ]; then
  git push && git push origin "v${VERSION}"
else
  echo "Run: git push && git push origin v${VERSION}"
fi
