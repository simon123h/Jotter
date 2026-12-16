#!/usr/bin/env python3
"""Convert <project>/<bucket>.md checklist files back into a Jotter vault."""

from __future__ import annotations

import argparse
import random
import re
import shutil
import string
import unicodedata
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

RESERVED_NAMES = {
    "index",
    "readme",
    "con",
    "prn",
    "aux",
    "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}

CHAR_REPLACEMENTS = str.maketrans(
    {
        "ä": "ae",
        "ö": "oe",
        "ü": "ue",
        "ß": "ss",
        "æ": "ae",
        "œ": "oe",
        "ø": "o",
        "ł": "l",
        "đ": "d",
    }
)

TASK_LINE_RE = re.compile(r"^- \[([ xX])\] (.+)$")
TOKEN_RE = re.compile(
    r"(?:^|\s)(!(?:low|medium|high|urgent)|due:\d{4}-\d{2}-\d{2}|plan:\S+|repeat:\d+-\S+|remind:\S+|#[A-Za-z0-9_-]+)(?=\s|$)"
)


def slugify(title: str, used_ids: set[str]) -> str:
    """Generate a unique Jotter task ID slug from a title."""
    text = title.lower().translate(CHAR_REPLACEMENTS)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")

    if len(text) > 60:
        cut = text[:60].rsplit("-", 1)[0]
        text = cut if cut else text[:60]

    base = text or "task"
    candidate = base
    while candidate.lower() in used_ids or candidate.lower() in RESERVED_NAMES:
        suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
        candidate = f"{base}-{suffix}"

    used_ids.add(candidate.lower())
    return candidate


def parse_task_line(raw: str) -> tuple[str, dict[str, Any]]:
    """Extract clean title and inline metadata tokens from a checklist line."""
    meta: dict[str, Any] = {}
    tags: list[str] = []
    reminders: list[str] = []

    def _collect(match: re.Match[str]) -> str:
        tok = match.group(1)
        if tok.startswith("!"):
            meta["priority"] = tok[1:].lower()
        elif tok.startswith("due:"):
            meta["due_date"] = tok[4:]
        elif tok.startswith("plan:"):
            meta["planned_date"] = tok[5:]
        elif tok.startswith("repeat:"):
            every, _, unit = tok[7:].partition("-")
            if every.isdigit() and unit:
                meta["repeat"] = {"every": int(every), "unit": unit, "from": "due"}
        elif tok.startswith("remind:"):
            reminders.append(tok[7:])
        elif tok.startswith("#"):
            tags.append(tok[1:].lower())
        return ""

    title = TOKEN_RE.sub(_collect, raw).strip() or "Untitled Task"
    if tags:
        meta["tags"] = tags
    if reminders:
        meta["reminders"] = reminders
    return title, meta


def parse_bucket_file(path: Path, bucket_name: str) -> list[dict[str, Any]]:
    """Parse a <bucket>.md file into a list of task dicts."""
    tasks: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    body_lines: list[str] = []

    def _flush() -> None:
        if current is not None:
            body = "\n".join(body_lines).strip("\n")
            current["body"] = body
            tasks.append(current)

    for line in path.read_text(encoding="utf-8").splitlines():
        match = TASK_LINE_RE.match(line)
        if match:
            _flush()
            checked = match.group(1).lower() == "x"
            title, meta = parse_task_line(match.group(2))
            current = {
                "title": title,
                "status": "done" if checked else bucket_name,
                "meta": meta,
            }
            body_lines = []
        elif current is not None:
            if line.startswith("  "):
                body_lines.append(line[2:])
            elif line.strip() == "":
                body_lines.append("")
            else:
                body_lines.append(line)

    _flush()
    return tasks


def import_bucket_md(input_dir: Path, vault_dir: Path) -> None:
    """Convert <input_dir>/<project>/<bucket>.md into a Jotter vault."""
    if not input_dir.is_dir():
        raise SystemExit(f"Input directory not found: {input_dir}")

    vault_dir.mkdir(parents=True, exist_ok=True)
    used_ids: set[str] = set()
    now = datetime.now(UTC).isoformat(timespec="seconds")
    total_tasks = 0

    for project_dir in sorted(input_dir.iterdir()):
        if not project_dir.is_dir() or project_dir.name.startswith("."):
            continue

        project_id = project_dir.name
        out_project = vault_dir / project_id
        out_project.mkdir(parents=True, exist_ok=True)

        attachments_src = project_dir / "attachments"
        if attachments_src.is_dir():
            shutil.copytree(attachments_src, out_project / "attachments", dirs_exist_ok=True)

        for md_file in sorted(project_dir.glob("*.md")):
            if md_file.name.startswith("."):
                continue
            bucket_name = md_file.stem
            parsed_tasks = parse_bucket_file(md_file, bucket_name)

            for idx, item in enumerate(parsed_tasks, start=1):
                task_id = slugify(item["title"], used_ids)
                frontmatter: dict[str, Any] = {
                    "type": "task",
                    "id": task_id,
                    "project_id": project_id,
                    "title": item["title"],
                    "status": item["status"],
                    "position": idx * 1000,
                    **item["meta"],
                    "created_at": now,
                    "updated_at": now,
                }
                yaml_text = yaml.safe_dump(frontmatter, sort_keys=False, allow_unicode=True).strip()
                body = item["body"]
                content = f"---\n{yaml_text}\n---\n\n{body}\n" if body else f"---\n{yaml_text}\n---\n"
                (out_project / f"{task_id}.md").write_text(content, encoding="utf-8")
                total_tasks += 1

    print(f"Imported {total_tasks} tasks into Jotter vault at {vault_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Path to the <project>/<bucket>.md directory")
    parser.add_argument("vault", type=Path, help="Path to the output Jotter vault directory")
    args = parser.parse_args()
    import_bucket_md(args.input, args.vault)


if __name__ == "__main__":
    main()
