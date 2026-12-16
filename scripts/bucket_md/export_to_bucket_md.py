#!/usr/bin/env python3
"""Convert a Jotter vault into <project>/<bucket>.md checklist files."""

from __future__ import annotations

import argparse
import shutil
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

IGNORED_FILES = {"index.md", "readme.md"}


@dataclass
class Task:
    task_id: str
    project_id: str
    title: str
    bucket: str
    position: float
    tags: list[str] = field(default_factory=list)
    due_date: str | None = None
    planned_date: str | None = None
    priority: str | None = None
    repeat: str | None = None
    reminders: list[str] = field(default_factory=list)
    attachments: list[str] = field(default_factory=list)
    body: str = ""


def parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    """Split YAML frontmatter from the markdown body."""
    lines = text.splitlines()
    if not lines or lines[0].rstrip() != "---":
        return {}, text.strip()

    end_idx = None
    for idx in range(1, len(lines)):
        if lines[idx].rstrip() == "---":
            end_idx = idx
            break

    if end_idx is None:
        return {}, text.strip()

    raw_yaml = "\n".join(lines[1:end_idx])
    data = yaml.safe_load(raw_yaml)
    if not isinstance(data, dict):
        data = {}

    body = "\n".join(lines[end_idx + 1 :]).lstrip("\n").rstrip()
    return data, body


def _parse_position(value: Any) -> float:
    try:
        pos = float(value)
        return 1000.0 if pos == 0 else pos
    except (TypeError, ValueError):
        return 1000.0


def _parse_tags(value: Any) -> list[str]:
    if isinstance(value, str):
        items = [t.strip() for t in value.split(",")]
    elif isinstance(value, list):
        items = [str(t).strip() for t in value]
    else:
        return []
    return [t.lstrip("#").lower() for t in items if t and " " not in t.lstrip("#")]


def _format_repeat(value: Any) -> str | None:
    if not isinstance(value, dict):
        return None
    every = value.get("every")
    unit = value.get("unit")
    if every and unit:
        return f"{every}-{unit}"
    return None


def read_task(path: Path, project_id: str) -> Task:
    """Read a single Jotter task markdown file."""
    meta, body = parse_frontmatter(path.read_text(encoding="utf-8"))
    title = str(meta.get("title") or "").strip() or "Untitled Task"
    bucket = str(meta.get("status") or meta.get("bucket") or "todo").strip() or "todo"
    position = _parse_position(meta.get("position"))
    tags = _parse_tags(meta.get("tags"))

    due = meta.get("due_date") or meta.get("dueDate")
    due_str = str(due)[:10] if due else None

    planned = meta.get("planned_date") or meta.get("plannedDate")
    planned_str = str(planned).strip() if planned else None

    priority = str(meta.get("priority") or "").strip().lower()
    if priority not in {"low", "medium", "high", "urgent"}:
        priority = None

    repeat_str = _format_repeat(meta.get("repeat"))

    raw_reminders = meta.get("reminders")
    if isinstance(raw_reminders, str):
        reminders = [raw_reminders]
    elif isinstance(raw_reminders, list):
        reminders = [str(r) for r in raw_reminders if r]
    else:
        reminders = []

    raw_attachments = meta.get("attachments")
    attachments = [str(a) for a in raw_attachments] if isinstance(raw_attachments, list) else []

    return Task(
        task_id=path.stem,
        project_id=project_id,
        title=title,
        bucket=bucket,
        position=position,
        tags=tags,
        due_date=due_str,
        planned_date=planned_str,
        priority=priority,
        repeat=repeat_str,
        reminders=reminders,
        attachments=attachments,
        body=body,
    )


def format_task(task: Task) -> str:
    """Format a Task as a markdown checklist item with indented body."""
    checkbox = "[x]" if task.bucket.lower() == "done" else "[ ]"
    tokens: list[str] = []
    if task.priority:
        tokens.append(f"!{task.priority}")
    if task.due_date:
        tokens.append(f"due:{task.due_date}")
    if task.planned_date:
        tokens.append(f"plan:{task.planned_date}")
    if task.repeat:
        tokens.append(f"repeat:{task.repeat}")
    for reminder in task.reminders:
        tokens.append(f"remind:{reminder}")
    for tag in task.tags:
        tokens.append(f"#{tag}")

    suffix = f" {' '.join(tokens)}" if tokens else ""
    lines = [f"- {checkbox} {task.title}{suffix}"]

    body_parts: list[str] = []
    if task.body:
        body_parts.append(task.body)
    if task.attachments:
        links = [f"[{name}](attachments/{task.task_id}/{name})" for name in task.attachments]
        body_parts.append("Attachments: " + ", ".join(links))

    if body_parts:
        combined = "\n\n".join(body_parts)
        for line in combined.splitlines():
            lines.append(f"  {line}" if line.strip() else "")

    return "\n".join(lines)


def export_vault(vault_dir: Path, output_dir: Path) -> None:
    """Export all projects in vault_dir to <output_dir>/<project>/<bucket>.md."""
    if not vault_dir.is_dir():
        raise SystemExit(f"Vault directory not found: {vault_dir}")

    output_dir.mkdir(parents=True, exist_ok=True)
    total_tasks = 0
    total_files = 0

    for project_dir in sorted(vault_dir.iterdir()):
        if not project_dir.is_dir() or project_dir.name.startswith("."):
            continue

        project_id = project_dir.name
        buckets: dict[str, list[Task]] = defaultdict(list)

        for md_file in sorted(project_dir.glob("*.md")):
            if md_file.name.startswith(".") or md_file.name.lower() in IGNORED_FILES:
                continue
            task = read_task(md_file, project_id)
            buckets[task.bucket].append(task)
            total_tasks += 1

        if not buckets:
            continue

        out_project_dir = output_dir / project_id
        out_project_dir.mkdir(parents=True, exist_ok=True)

        attachments_src = project_dir / "attachments"
        if attachments_src.is_dir():
            shutil.copytree(attachments_src, out_project_dir / "attachments", dirs_exist_ok=True)

        for bucket_name, tasks in buckets.items():
            tasks.sort(key=lambda t: (t.position, t.title.lower()))
            safe_bucket = bucket_name.replace("/", "-").replace("\\", "-")
            out_file = out_project_dir / f"{safe_bucket}.md"
            content = "\n".join(format_task(t) for t in tasks) + "\n"
            out_file.write_text(content, encoding="utf-8")
            total_files += 1

    print(f"Exported {total_tasks} tasks into {total_files} bucket files at {output_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("vault", type=Path, help="Path to the Jotter vault directory")
    parser.add_argument("output", type=Path, help="Path to the output directory")
    args = parser.parse_args()
    export_vault(args.vault, args.output)


if __name__ == "__main__":
    main()
