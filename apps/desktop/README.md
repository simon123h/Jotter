# Jotter Desktop (Tauri v2 + Python Sidecar)

Experimental Tauri v2 shell wrapping Jotter's existing Python FastAPI backend (`jotter-server` built via PyInstaller from `jotter.spec`) inside the OS native webview — **no Rust backend rewrite required**.

## How it works

1. On startup, the Rust shell picks a free loopback port (`127.0.0.1:0`).
2. It spawns the bundled `jotter-server` sidecar with `--host 127.0.0.1 --port <port> --no-browser`.
3. Once the server accepts TCP connections, the native window navigates to `http://127.0.0.1:<port>` (so API calls and frontend assets share the exact same origin).
4. On exit, the shell kills and reaps the sidecar process.

## Local build

Prerequisites: Rust (`cargo`), Node.js 24+, Python 3.12+ with `pyinstaller`, and on Linux `libwebkit2gtk-4.1-dev` + `libayatana-appindicator3-dev` + `librsvg2-dev`.

```bash
# 1. Build web frontend
npm --prefix apps/web ci && npm --prefix apps/web run build

# 2. Build Python sidecar binary and place under Tauri's target-triple name
pyinstaller jotter.spec
TRIPLE=$(rustc -vV | sed -n 's/host: //p')
mkdir -p apps/desktop/src-tauri/binaries
cp dist/jotter-server "apps/desktop/src-tauri/binaries/jotter-server-${TRIPLE}"

# 3. Generate icons (first time) and build Tauri app
cd apps/desktop
npx @tauri-apps/cli@2 icon ../web/public/pwa-512.png
npx @tauri-apps/cli@2 build
```
