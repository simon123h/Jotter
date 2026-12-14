import argparse
import contextlib
import os
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

import uvicorn

# Ensure local src/ directory is prioritized on sys.path
_src_dir = str(Path(__file__).resolve().parent.parent)
if _src_dir not in sys.path:
    sys.path.insert(0, _src_dir)

from jotter.app import app_version, create_app  # noqa: E402
from jotter.config import load_config, normalize_log_level  # noqa: E402
from jotter.features.vaults.registry import VaultRegistry  # noqa: E402
from jotter.logging_setup import configure_logging  # noqa: E402
from jotter.shared.exceptions import EntityNotFoundError  # noqa: E402


def open_browser_delayed(url: str, delay_seconds: float = 0.5) -> None:
    def _open() -> None:
        with contextlib.suppress(Exception):
            if sys.platform.startswith("linux") and os.environ.get("APPIMAGE"):
                env = os.environ.copy()
                env.pop("LD_LIBRARY_PATH", None)
                subprocess.Popen(["xdg-open", url], env=env, start_new_session=True)
            else:
                webbrowser.open(url)

    threading.Timer(delay_seconds, _open).start()


def _run_mcp(argv: list[str]) -> None:
    from jotter.mcp_server import McpUnavailableError, run_mcp_server

    parser = argparse.ArgumentParser(prog="jotter mcp", description="Run the Jotter MCP server over stdio")
    parser.add_argument(
        "--vault",
        type=str,
        default=None,
        help="Vault (name or id) to serve; defaults to the active vault",
    )
    args = parser.parse_args(argv)
    try:
        run_mcp_server(vault=args.vault)
    except McpUnavailableError as e:
        # Missing optional 'mcp' dependency: show the install hint without a traceback.
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)
    except EntityNotFoundError as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)


def main() -> None:
    # Direct MCP subcommand fast-path
    if len(sys.argv) > 1 and sys.argv[1] == "mcp":
        _run_mcp(sys.argv[2:])
        return

    parser = argparse.ArgumentParser(description="Jotter - Local-First Markdown Kanban Board")
    parser.add_argument(
        "-v",
        "--version",
        action="version",
        version=f"Jotter {app_version}",
        help="Show Jotter version and exit",
    )
    parser.add_argument(
        "command",
        nargs="?",
        default=None,
        choices=["mcp", "serve"],
        help="Subcommand to run ('mcp' to start the Model Context Protocol server)",
    )
    parser.add_argument("--host", type=str, default=None, help="Host address to bind to")
    parser.add_argument("--port", type=int, default=None, help="Port to listen on")
    parser.add_argument("--log-level", type=str, default=None, help="Logging level (DEBUG, INFO, WARNING, ERROR)")
    parser.add_argument(
        "--no-browser",
        action="store_true",
        default=False,
        help="Do not automatically open the default web browser on launch",
    )
    parser.add_argument(
        "--open-browser",
        action="store_true",
        default=False,
        help="Force opening the default web browser on launch",
    )
    parser.add_argument(
        "--no-color",
        "--no-colors",
        dest="no_color",
        action="store_true",
        default=False,
        help="Disable ANSI colored output in terminal logs (useful on legacy Windows terminals)",
    )
    parser.add_argument(
        "--use-colors",
        dest="use_colors",
        action="store_true",
        help="Force ANSI colored output in terminal logs",
    )
    parser.add_argument(
        "--reload",
        action="store_true",
        default=False,
        help="Enable auto-reload on backend code changes (development mode)",
    )
    args = parser.parse_args()

    if args.command == "mcp":
        _run_mcp([])
        return

    config = load_config()
    if args.host:
        config.host = args.host
    if args.port:
        config.port = args.port
    if args.log_level:
        config.log_level = normalize_log_level(args.log_level)
    if args.no_color:
        config.use_colors = False
    elif args.use_colors is not None:
        config.use_colors = args.use_colors

    # Determine browser launch behavior
    if args.no_browser or os.environ.get("JOTTER_NO_BROWSER") in ("1", "true", "yes"):
        config.open_browser = False
    elif args.open_browser:
        config.open_browser = True

    display_host = "127.0.0.1" if config.host in ("0.0.0.0", "::") else config.host
    server_url = f"http://{display_host}:{config.port}"

    log_file = configure_logging(config)

    print(f"Starting Jotter {app_version} server on {server_url}")
    active_vault = VaultRegistry(config_file=config.vaults_config_path, default_data_dir=config.data_dir).get_active()
    print(f"Active vault: {active_vault.name} ({active_vault.path})")
    if log_file:
        print(f"Log file: {log_file}")

    if config.open_browser:
        open_browser_delayed(server_url)

    access_log = config.log_level.lower() == "debug"

    if args.reload:
        uvicorn.run(
            "jotter.app:create_app",
            factory=True,
            host=config.host,
            port=config.port,
            reload=True,
            reload_dirs=["src"],
            log_level=config.log_level.lower(),
            access_log=access_log,
            use_colors=config.use_colors,
        )
    else:
        app = create_app(config)
        uvicorn.run(
            app,
            host=config.host,
            port=config.port,
            log_level=config.log_level.lower(),
            access_log=access_log,
            use_colors=config.use_colors,
        )


if __name__ == "__main__":
    main()
