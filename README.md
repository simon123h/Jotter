<p align="center">
  <img src="assets/icon/icon.svg" alt="Jotter logo" width="80" height="80">
</p>

<h1 align="center">Jotter</h1>

<p align="center">
  <img src="https://github.com/simon123h/jotter/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status">
  <img src="https://codecov.io/gh/simon123h/jotter/branch/main/graph/badge.svg" alt="Coverage">
  <img src="https://img.shields.io/badge/Python-v3.12+-3776AB?logo=python&logoColor=white" alt="Python Version">
  <img src="https://img.shields.io/badge/Vue.js-v3.5+-4FC08D?logo=vue.js&logoColor=white" alt="Vue Version">
  <img src="https://img.shields.io/endpoint?url=https%3A%2F%2Ftokei.kojix2.net%2Fbadge%2Fgithub%2Fsimon123h%2Fjotter%2Flines" alt="Lines of Code">
  <a href="https://github.com/simon123h/Jotter/releases/latest"><img src="https://img.shields.io/github/v/release/simon123h/Jotter?color=orange" alt="Latest Release"></a>
  <a href="https://f-droid.org/packages/io.github.simon123h.jotter/"><img src="https://img.shields.io/f-droid/v/io.github.simon123h.jotter?color=1976D2&logo=fdroid&logoColor=white" alt="F-Droid"></a>
  <a href="https://pypistats.org/packages/jotter-app"><img src="https://img.shields.io/pypi/dm/jotter-app" alt="PyPI Downloads"></a>
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License">
</p>

Jotter is a **local-first Kanban task manager stored as plain Markdown files** — designed to combat "task flooding" with fast filtering, works inside Obsidian vaults, syncs with Git or Syncthing, and ships with an offline Android app and an MCP server.

**Try the Online Demo**: [Desktop Demo](https://simon123h.github.io/Jotter/demo/) · [Mobile Demo](https://simon123h.github.io/Jotter/demo-mobile/)

**Documentation**: [simon123h.github.io/Jotter](https://simon123h.github.io/Jotter/)

<table align="center">
  <tr>
    <td align="center">
      <a href="docs/assets/screenshot-kanban-light.png"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshot-kanban-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshot-kanban-light.png"><img alt="Jotter Kanban board" src="docs/assets/screenshot-kanban-light.png" width="540"></picture></a>
      <br>
      <sub><b>Desktop App</b></sub>
    </td>
    <td align="center">
      <a href="docs/assets/screenshot-mobile-light.png"><img alt="Jotter Android board view" src="docs/assets/screenshot-mobile-light.png" width="148"></a>
      <br>
      <sub><b>Android App</b></sub>
    </td>
  </tr>
</table>
<p align="center">
  <a href="https://f-droid.org/packages/io.github.simon123h.jotter/"><img src="https://fdroid.gitlab.io/artwork/badge/get-it-on.png" alt="Get it on F-Droid" height="48"></a>
</p>

<details>
  <summary>More Android screenshots</summary>
  <p align="center">
    <a href="docs/assets/screenshot-mobile-planning.png"><img alt="Jotter Android planning view" src="docs/assets/screenshot-mobile-planning.png" width="200"></a>
    &nbsp;
    <a href="docs/assets/screenshot-mobile-dark.png"><img alt="Jotter Android task detail (dark theme)" src="docs/assets/screenshot-mobile-dark.png" width="200"></a>
  </p>
</details>

---

## Key Features

- **Your data stays yours**: Tasks are human-readable Markdown files in the **Open Knowledge Format (OKF)**, one folder per project. They stay accessible without Jotter, and project folders work inside an Obsidian or other PKM vault.
- **Built for hundreds of open tasks**: Kanban columns, list view, an Eisenhower Matrix and a time view, plus a search language and filters to fight task flooding. Dates, tags and priorities go straight into the task title.
- **Local-first and fast**: Runs entirely on your computer. A local SQLite index is rebuilt from your files whenever it is missing.
- **Git history**: If your vault is a Git repository, Jotter commits your changes locally and can restore any project or the whole workspace from the history. Pushing and pulling stay in your hands, as does any file sync tool.
- **Android app**: A lean, touch-first app with the core of the desktop app, fully offline on local Markdown files. Sync with your desktop via Syncthing, Git or a cloud drive.
- **AI-ready**: Connect AI assistants through the [Model Context Protocol](docs/developer/api.md#model-context-protocol-mcp-integration) (`jotter mcp`, optional: `pipx install 'jotter-app[mcp]'`).
- **Multilingual**: Available in English, German, French, and Spanish (more languages can be added upon request).

---

## Quick Start

### Option 1: Desktop App (Linux, Windows, macOS)

- **Linux (AppImage):** Download `Jotter-<version>-x86_64.AppImage` from [GitHub Releases](https://github.com/simon123h/Jotter/releases), mark it executable (`chmod +x Jotter-*.AppImage`), and run it — no Python setup needed.
- **Linux (`.deb`, Debian/Ubuntu):** Download `jotter-<version>-linux-amd64.deb` from [GitHub Releases](https://github.com/simon123h/Jotter/releases) and run `sudo apt install ./jotter-<version>-linux-amd64.deb`.
- **Windows (installer):** Download `jotter-<version>-windows-amd64-setup.exe` from [GitHub Releases](https://github.com/simon123h/Jotter/releases) and run it.
- **macOS (Apple Silicon):** Download `jotter-<version>-macos-arm64.dmg` from [GitHub Releases](https://github.com/simon123h/Jotter/releases) and drag Jotter into Applications.

### Option 2: Run directly with `pipx` (Desktop/Python users)

No cloning or Node.js required—just Python:

```bash
pipx run jotter-app
```

Or install globally in an isolated environment:

```bash
pipx install jotter-app
jotter
```

### Option 3: Standalone Windows Executable (.exe)

If you don't have Python installed, download `jotter-server-windows-amd64.zip` from [GitHub Releases](https://github.com/simon123h/jotter/releases), extract it, and double-click `jotter-server.exe`. No Python or build tools required.

### Option 4: Android Mobile App (F-Droid / APK)

Install Jotter from [F-Droid](https://f-droid.org/packages/io.github.simon123h.jotter/), or download the signed `jotter-*-android.apk` from [GitHub Releases](https://github.com/simon123h/jotter/releases) and install it directly. No server or internet connection required. Point it to your synced Markdown folder (via Syncthing, Git, etc.) for cross-device synchronization.

<a href="https://f-droid.org/packages/io.github.simon123h.jotter/"><img src="https://fdroid.gitlab.io/artwork/badge/get-it-on.png" alt="Get it on F-Droid" height="60"></a>

### Option 5: Docker (LAN / VPN / self-hosted)

```bash
docker compose up -d --build
```

Open `http://localhost:58271` and add `/vault` as a vault inside the app.

> **Security note:** Jotter has no built-in authentication. Only expose it on localhost, a trusted LAN, or a VPN (e.g. Tailscale) — not directly to the public internet without auth in front.

### Option 6: Run from Source

1. Clone the repository:
   ```bash
   git clone https://github.com/simon123h/jotter.git
   cd jotter
   ```
2. Install dependencies:
   ```bash
   pip install -e .
   ```
3. Start the server:
   ```bash
   jotter
   # or: python3 run.py
   ```

Open your browser at **`http://localhost:58271`**.

Jotter works out of the box with these defaults:

- **Config and default vault**: Jotter uses standard OS-specific directories (XDG standard paths on Linux, AppData on Windows, Application Support on macOS). A `./jotter.yaml` in the folder you start Jotter from takes precedence over the global one.
- **Auto-Config Generation**: If no configuration file exists at all on startup, Jotter will automatically create a default, annotated `jotter.yaml` template file for you at the default location.

For advanced customization and full directory details, please see [the user configuration documentation](docs/user/configuration.md).

---

## Development & Testing

```bash
# Install the dependencies of the backend, the apps and the shared packages
npm run install:all

# Run the backend and the web dev servers concurrently
npm run dev

# Run all test suites (Pytest + Vitest)
npm run test

# Run the web app's E2E browser tests (Playwright)
cd apps/web && npx playwright test
```

---

## Documentation

The complete documentation is available at **[simon123h.github.io/Jotter/](https://simon123h.github.io/Jotter/)**.

Alternatively, you can refer to the raw Markdown source files in the `docs/` folder:

- **User Guide & Setup**:
  - [Configuring Jotter (Ports, Directories, Logs)](docs/user/configuration.md)
  - [Search & Filtering DSL](docs/user/searching-filtering.md)
  - [Moving Tasks In and Out](docs/user/migrating.md)
  - [Keyboard Shortcuts](docs/user/shortcuts.md)
  - [Planning Tasks](docs/user/planning.md)
  - [Markdown File Format Specification](docs/user/format-spec.md)
  - [Obsidian & PKM Sync](docs/user/obsidian.md)
  - [Git Versioning & Time Machine](docs/user/git-sync.md)
  - [Data Safety & Recovery](docs/user/safety.md)
- **Developer Reference**:
  - [Architectural Design (arc42)](docs/developer/architecture.md)
  - API Documentation (Interactive OpenAPI/Swagger): `http://localhost:58271/docs` _(Available when running the server)_
  - [Contributing Guidelines](CONTRIBUTING.md)

---

## Similar applications

In one sentence, Jotter is: _a Kanban board backed by Markdown files_.  
Jotter is not the only app following this philosophy and users interested in Jotter may be interested in checking out the alternatives.

- [Super Productivity](https://super-productivity.com/):  
  Cross-platform versatile productivity tool for power users. Offline first. Supports using Markdown in the app and has strong import/export features. Database is a local IndexedDB. Bi-directional sync to markdown files is possible with a plugin. Likely the strongest contender.
- [KamKan](https://dayeggpi.github.io/kamkan/):  
  Desktop app for Windows and Mac with Kanban board backed by Markdown files (one file per board). Closed source.
- [ordna.sh](https://ordna.sh/):  
  Free TUI (terminal UI) and local web app for rendering a Kanban board from `.md` files (one per task inside `.ordna/`). Intended for use within a Git repo. Distributed via npm.
- [Obsidian Kanban Plugin](https://publish.obsidian.md/kanban/Obsidian+Kanban+Plugin):  
  Kanban task management as plugin to the Obsidian knowledge management app (free). One .md file per Kanban board.
- [Tasks.md](https://github.com/baldissaramatheus/tasks.md):  
  Self-hosted web-app, Markdown-file-based kanban board. Distributed via Docker.
- [TasksMD](https://tasks.md/):  
  Cloud-hosted web-app working with Markdown-file-based storage _locally_ on your device. More like a checklist than a Kanban board. One .md file per project.
- [Brisqi](https://brisqi.com/):  
  Offline-first Kanban desktop app (with companion mobile apps). Supports Markdown formatting inside cards, but storage is not Markdown-backed.
