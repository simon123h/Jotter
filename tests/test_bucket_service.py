from pathlib import Path

import pytest

from jotter.features.buckets.schemas import BucketCreate, BucketUpdate
from jotter.features.buckets.service import BucketApplicationService
from jotter.features.tasks.schemas import TaskCreate, TaskMove
from jotter.features.tasks.service import TaskApplicationService
from jotter.shared.db import create_sqlite_connection
from jotter.shared.exceptions import ValidationError


def test_bucket_crud(temp_dir, test_env):
    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    bucket_svc = BucketApplicationService.from_data_dir(temp_dir, conn)
    buckets = bucket_svc.get_all_buckets("default")
    assert len(buckets) == 5
    assert buckets[0].name == "backlog"

    # Create bucket
    new_b = bucket_svc.create_bucket("default", BucketCreate(title="Testing", color="#ff00ff"))
    assert new_b.name == "testing"
    assert new_b.title == "Testing"
    assert new_b.color == "#ff00ff"

    # Update bucket
    up_b = bucket_svc.update_bucket("default", "testing", BucketUpdate(title="QA & Testing", max_tasks=10))
    assert up_b.title == "QA & Testing"
    assert up_b.max_tasks == 10

    # Delete bucket
    bucket_svc.delete_bucket("default", "testing")
    buckets_after = bucket_svc.get_all_buckets("default")
    assert not any(b.name == "testing" for b in buckets_after)


def test_bucket_delete_safety_and_task_move(temp_dir, test_env):
    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    bucket_svc = BucketApplicationService.from_data_dir(temp_dir, conn)
    task_svc = TaskApplicationService.from_data_dir(temp_dir, conn)

    # Create custom bucket
    bucket_svc.create_bucket("default", BucketCreate(title="Deployments"))

    # Create task in Deployments
    task = task_svc.create_task("default", TaskCreate(title="Deploy to prod", bucket="deployments"))
    assert task.bucket == "deployments"

    # Invariant: Cannot delete bucket with active tasks
    with pytest.raises(ValidationError) as exc:
        bucket_svc.delete_bucket("default", "deployments")
    assert "1 task(s) are still in it" in str(exc.value)

    # Move task out of Deployments
    task_svc.move_task("default", task.id, TaskMove(bucket="done", position=1000.0))

    # Now deletion should succeed
    bucket_svc.delete_bucket("default", "deployments")


def test_bucket_row_to_bucket_with_none_position(temp_dir, test_env):
    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    bucket_svc = BucketApplicationService.from_data_dir(temp_dir, conn)

    # Insert a bucket row directly into sqlite where position is NULL
    conn.execute(
        """
        INSERT INTO buckets (project_id, name, title, subtitle, position, color, layout, max_tasks, is_default)
        VALUES ('default', 'unpositioned', 'Unpositioned', '', NULL, NULL, 'list', NULL, 0)
        """
    )

    bucket = bucket_svc.get_bucket("default", "unpositioned")
    assert bucket.name == "unpositioned"
    assert bucket.position == 1000.0


def test_index_md_project_manifest_roundtrip(temp_dir, test_env):
    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    bucket_svc = BucketApplicationService.from_data_dir(temp_dir, conn)

    # Initializing default project should generate index.md in default/
    index_file = Path(temp_dir) / "default" / "index.md"
    assert index_file.is_file()

    content = index_file.read_text(encoding="utf-8")
    assert "type: project" in content
    assert "id: default" in content
    assert "buckets:" in content
    assert "name: backlog" in content
    assert "name: todo" in content

    # Add a custom bucket and verify index.md updates
    bucket_svc.create_bucket("default", BucketCreate(title="Reviews", color="#00ff00"))
    content_updated = index_file.read_text(encoding="utf-8")
    assert "name: reviews" in content_updated
    assert "title: Reviews" in content_updated
    assert (
        "color: '#00ff00'" in content_updated
        or "color: '#00FF00'" in content_updated
        or 'color: "#00ff00"' in content_updated
    )


def test_update_bucket_keeps_the_colour_and_the_limit_a_request_does_not_name(temp_dir, test_env):
    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    bucket_svc = BucketApplicationService.from_data_dir(temp_dir, conn)
    bucket_svc.create_bucket("default", BucketCreate(title="Review", color="blue", max_tasks=5))

    # Moving the column sends the position alone, as the web app does when columns are reordered
    moved = bucket_svc.update_bucket("default", "review", BucketUpdate(position=9000.0))
    assert (moved.color, moved.max_tasks, moved.position) == ("blue", 5, 9000.0)

    renamed = bucket_svc.update_bucket("default", "review", BucketUpdate(title="Reviewing"))
    assert (renamed.color, renamed.max_tasks) == ("blue", 5)

    # Naming them changes them; null clears them
    changed = bucket_svc.update_bucket("default", "review", BucketUpdate(color="red", max_tasks=8))
    assert (changed.color, changed.max_tasks) == ("red", 8)
    cleared = bucket_svc.update_bucket(
        "default", "review", BucketUpdate.model_validate({"color": None, "max_tasks": None})
    )
    assert (cleared.color, cleared.max_tasks) == (None, None)


def test_bucket_repo_edge_cases(temp_dir, test_env):
    from jotter.features.buckets.repo import BucketRepository
    from jotter.shared.exceptions import EntityNotFoundError

    conn = create_sqlite_connection(str(Path(temp_dir) / "tasks.db"))
    repo = BucketRepository(temp_dir, conn)

    # Invalid / sentinel project ids
    assert repo.get_project_dir("null") is None
    assert repo.get_project_dir("  ") is None
    assert repo.get_all("undefined") == []
    with pytest.raises(EntityNotFoundError):
        repo.get("null", "todo")
    with pytest.raises(EntityNotFoundError):
        repo.get("default", "does-not-exist")

    assert repo.project_exists("default") is True
    assert repo.project_exists("missing") is False

    # Empty data_dir repository guards
    empty_repo = BucketRepository("", conn)
    assert empty_repo.sync_buckets_file("default") is None
    assert len(empty_repo.load_buckets_file("default")) > 0
    assert empty_repo.write_buckets_file("default", []) is None

    # write/load buckets file for an existing project and an unknown project id
    repo.write_buckets_file(
        "default",
        [{"name": "todo", "title": "To Do", "position": 1000, "is_default": True}],
    )
    loaded = repo.load_buckets_file("default")
    assert [b["name"] for b in loaded] == ["todo"]

    repo.write_buckets_file(
        "ghost",
        [{"name": "inbox", "title": "Inbox", "position": 1000}],
    )
    assert [b["name"] for b in repo.load_buckets_file("ghost")] == ["inbox"]

    # Syncing a project folder present on disk with no row in the projects table
    orphan_dir = Path(temp_dir) / "orphan"
    orphan_dir.mkdir()
    repo.sync_buckets_file("orphan")
    assert (orphan_dir / "index.md").is_file()
