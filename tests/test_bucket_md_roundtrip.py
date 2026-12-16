"""Round-trip tests for scripts/export_to_bucket_md.py and scripts/import_from_bucket_md.py."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "scripts" / "bucket_md") not in sys.path:
    sys.path.insert(0, str(ROOT / "scripts" / "bucket_md"))

from archive_done_tasks import archive_done_tasks  # noqa: E402
from export_to_bucket_md import export_vault, read_task  # noqa: E402
from import_from_bucket_md import import_bucket_md  # noqa: E402


def test_roundtrip_preserves_tasks_metadata_and_body(tmp_path: Path) -> None:
    vault = tmp_path / "vault"
    proj = vault / "work"
    proj.mkdir(parents=True)

    (proj / "index.md").write_text("---\ntitle: Work\n---\n", encoding="utf-8")
    (proj / "review-budget.md").write_text(
        "---\n"
        "type: task\n"
        "id: review-budget\n"
        "project_id: work\n"
        "title: Review quarterly budget\n"
        "status: todo\n"
        "position: 1000\n"
        "priority: high\n"
        "due_date: 2026-12-20\n"
        "planned_date: 2026-W51\n"
        "tags:\n"
        "  - ops\n"
        "  - urgent\n"
        "repeat:\n"
        "  every: 2\n"
        "  unit: weeks\n"
        "  from: due\n"
        "reminders:\n"
        "  - 2026-12-20T09:00\n"
        "---\n\n"
        "Check policy details.\n\n"
        "- [ ] Sub-task A\n"
        "- [x] Sub-task B\n",
        encoding="utf-8",
    )
    (proj / "done-item.md").write_text(
        "---\ntype: task\nid: done-item\nproject_id: work\ntitle: Finished item\nstatus: done\nposition: 2000\n---\n",
        encoding="utf-8",
    )

    exported = tmp_path / "exported"
    reimported = tmp_path / "reimported"

    export_vault(vault, exported)
    assert (exported / "work" / "todo.md").is_file()
    assert (exported / "work" / "done.md").is_file()

    import_bucket_md(exported, reimported)

    reimported_files = {p.name: read_task(p, "work") for p in (reimported / "work").glob("*.md")}
    assert len(reimported_files) == 2

    todo_task = reimported_files["review-quarterly-budget.md"]
    assert todo_task.title == "Review quarterly budget"
    assert todo_task.bucket == "todo"
    assert todo_task.priority == "high"
    assert todo_task.due_date == "2026-12-20"
    assert todo_task.planned_date == "2026-W51"
    assert todo_task.tags == ["ops", "urgent"]
    assert todo_task.repeat == "2-weeks"
    assert todo_task.reminders == ["2026-12-20T09:00"]
    assert "- [ ] Sub-task A" in todo_task.body
    assert "- [x] Sub-task B" in todo_task.body

    done_task = reimported_files["finished-item.md"]
    assert done_task.title == "Finished item"
    assert done_task.bucket == "done"


def test_archive_done_tasks_moves_only_top_level(tmp_path: Path) -> None:
    proj = tmp_path / "work"
    proj.mkdir()

    (proj / "todo.md").write_text(
        "- [ ] Open parent\n"
        "  - [x] Completed nested subtask\n"
        "  - [ ] Open nested subtask\n"
        "- [x] Completed top-level task\n"
        "  Notes for completed task.\n",
        encoding="utf-8",
    )

    archive_done_tasks(tmp_path)

    todo_text = (proj / "todo.md").read_text(encoding="utf-8")
    assert "- [ ] Open parent" in todo_text
    assert "  - [x] Completed nested subtask" in todo_text
    assert "Completed top-level task" not in todo_text

    done_text = (proj / "done.md").read_text(encoding="utf-8")
    assert "- [x] Completed top-level task" in done_text
    assert "  Notes for completed task." in done_text
