#!/usr/bin/env python3
"""Move top-level done tasks (- [x]) into <project>/done.md."""

from __future__ import annotations

import argparse
import re
from pathlib import Path

TOP_LEVEL_TASK_RE = re.compile(r"^- \[([ xX])\] .+$")


def split_top_level_tasks(lines: list[str]) -> tuple[list[str], list[list[str]]]:
    """Split file lines into remaining lines and extracted top-level done task blocks."""
    remaining: list[str] = []
    done_blocks: list[list[str]] = []

    current_block: list[str] = []
    current_is_done = False

    def _flush() -> None:
        if not current_block:
            return
        if current_is_done:
            done_blocks.append(current_block.copy())
        else:
            remaining.extend(current_block)

    for line in lines:
        match = TOP_LEVEL_TASK_RE.match(line)
        if match:
            _flush()
            current_block = [line]
            current_is_done = match.group(1).lower() == "x"
        elif current_block:
            current_block.append(line)
        else:
            remaining.append(line)

    _flush()
    return remaining, done_blocks


def archive_project(project_dir: Path) -> int:
    """Move top-level done tasks from all non-done.md files into done.md."""
    moved = 0
    collected: list[list[str]] = []

    for md_file in sorted(project_dir.glob("*.md")):
        if md_file.name.startswith(".") or md_file.name.lower() == "done.md":
            continue

        lines = md_file.read_text(encoding="utf-8").splitlines()
        remaining, done_blocks = split_top_level_tasks(lines)
        if not done_blocks:
            continue

        new_content = "\n".join(remaining).rstrip() + "\n" if remaining else ""
        md_file.write_text(new_content, encoding="utf-8")
        collected.extend(done_blocks)
        moved += len(done_blocks)

    if collected:
        done_file = project_dir / "done.md"
        existing = done_file.read_text(encoding="utf-8").rstrip() if done_file.is_file() else ""
        appended = "\n".join("\n".join(block).rstrip() for block in collected)
        combined = f"{existing}\n{appended}\n" if existing else f"{appended}\n"
        done_file.write_text(combined, encoding="utf-8")

    return moved


def archive_done_tasks(root_dir: Path) -> None:
    """Archive top-level done tasks across all project folders in root_dir."""
    if not root_dir.is_dir():
        raise SystemExit(f"Directory not found: {root_dir}")

    total_moved = 0
    for project_dir in sorted(root_dir.iterdir()):
        if not project_dir.is_dir() or project_dir.name.startswith("."):
            continue
        total_moved += archive_project(project_dir)

    print(f"Moved {total_moved} done tasks to done.md")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Path to the <project>/<bucket>.md root directory")
    args = parser.parse_args()
    archive_done_tasks(args.root)


if __name__ == "__main__":
    main()
