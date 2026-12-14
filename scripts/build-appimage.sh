#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

echo "1. Building web frontend..."
npm --prefix apps/web ci
npm --prefix apps/web run build

echo "2. Bundling Python backend + web assets with PyInstaller..."
uv run --with pyinstaller pyinstaller \
  --noconfirm \
  --clean \
  --onedir \
  --name jotter \
  --add-data "apps/web/dist:jotter/dist" \
  src/jotter/main.py

echo "3. Assembling AppDir..."
APPDIR="$ROOT_DIR/dist/Jotter.AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin"
cp -r "$ROOT_DIR/dist/jotter/"* "$APPDIR/usr/bin/"
cp "$ROOT_DIR/packaging/jotter.desktop" "$APPDIR/jotter.desktop"
cp "$ROOT_DIR/apps/web/public/favicon.svg" "$APPDIR/jotter.svg"
ln -sf jotter.svg "$APPDIR/.DirIcon"

cat > "$APPDIR/AppRun" <<'EOF'
#!/usr/bin/env bash
HERE="$(dirname "$(readlink -f "$0")")"
(
  for _ in $(seq 1 30); do
    if curl -fsS http://127.0.0.1:8000/api/health >/dev/null 2>&1 || curl -fsS http://127.0.0.1:8000/ >/dev/null 2>&1; then
      xdg-open "http://127.0.0.1:8000" >/dev/null 2>&1 &
      break
    fi
    sleep 0.3
  done
) &
exec "$HERE/usr/bin/jotter" "$@"
EOF
chmod +x "$APPDIR/AppRun"

echo "4. Building AppImage..."
VERSION="${VERSION:-$(git describe --tags --abbrev=0 2>/dev/null || echo "dev")}"
APPIMAGETOOL="${APPIMAGETOOL:-appimagetool}"
OUT_FILE="$ROOT_DIR/dist/Jotter-${VERSION}-x86_64.AppImage"
ARCH=x86_64 "$APPIMAGETOOL" "$APPDIR" "$OUT_FILE"
echo "Done: $OUT_FILE"
