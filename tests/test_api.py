from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient

from jotter.app import create_app
from jotter.config import UserConfig


def test_projects_crud(test_env):
    client, _temp_dir = test_env

    # 1. List default projects
    res = client.get("/api/projects")
    assert res.status_code == 200
    projects = res.json()
    assert len(projects) == 1
    assert projects[0]["id"] == "default"

    # 2. Create new project with done_clean_period
    res = client.post("/api/projects", json={"title": "Work Tasks", "done_clean_period": 14})
    assert res.status_code == 201
    new_proj = res.json()
    assert new_proj["id"] == "work-tasks"
    assert new_proj["title"] == "Work Tasks"
    assert new_proj["done_clean_period"] == 14

    # 3. Update project
    res = client.put("/api/projects/work-tasks", json={"title": "Work & Office", "done_clean_period": 30})
    assert res.status_code == 200
    assert res.json()["title"] == "Work & Office"
    assert res.json()["done_clean_period"] == 30

    # 3b. Verify persisted in GET /api/projects
    res = client.get("/api/projects/work-tasks")
    assert res.status_code == 200
    assert res.json()["done_clean_period"] == 30

    # 4. Delete project
    res = client.delete("/api/projects/work-tasks")
    assert res.status_code == 204

    # 5. Verify deleted
    res = client.get("/api/projects")
    assert len(res.json()) == 1


def test_buckets_and_tasks_workflow(test_env):
    client, temp_dir = test_env

    # 1. Check default buckets in default project
    res = client.get("/api/projects/default/buckets")
    assert res.status_code == 200
    buckets = res.json()
    assert len(buckets) == 5
    bucket_names = [b["name"] for b in buckets]
    assert "backlog" in bucket_names
    assert "todo" in bucket_names

    # 2. Create custom bucket
    res = client.post("/api/projects/default/buckets", json={"title": "Testing", "color": "#10b981"})
    assert res.status_code == 201
    assert res.json()["name"] == "testing"

    # 3. Create task
    task_payload = {
        "title": "Build Python Backend",
        "bucket": "todo",
        "tags": ["backend", "python"],
        "body": "Full rewrite in FastAPI with markdown storage.",
        "priority": "high",
        "due_date": "2026-09-01",
    }
    res = client.post("/api/projects/default/tasks", json=task_payload)
    assert res.status_code == 201
    task = res.json()
    task_id = task["id"]
    assert task["title"] == "Build Python Backend"
    assert task["bucket"] == "todo"
    assert "backend" in task["tags"]
    assert task["priority"] == "high"

    # 4. Verify markdown file was written to disk
    md_file = Path(temp_dir) / "default" / f"{task_id}.md"
    assert md_file.is_file()
    content = md_file.read_text(encoding="utf-8")
    assert "---" in content
    assert "title: Build Python Backend" in content
    assert "Full rewrite in FastAPI with markdown storage." in content

    # 5. Filter tasks
    res = client.get("/api/projects/default/tasks", params={"tag": "backend"})
    assert res.status_code == 200
    tasks = res.json()
    assert len(tasks) == 1
    assert tasks[0]["id"] == task_id

    # 6. Move task
    res = client.patch(
        f"/api/projects/default/tasks/{task_id}/move", json={"bucket": "in-progress", "position": 1500.0}
    )
    assert res.status_code == 200
    assert res.json()["bucket"] == "in-progress"

    # 7. Global tasks endpoint
    res = client.get("/api/tasks")
    assert res.status_code == 200
    assert len(res.json()) == 1

    # 7b. Move task to another project via PATCH /api/projects/{proj}/tasks/{task_id}
    client.post("/api/projects", json={"title": "Target Project", "id": "target-proj"})
    res = client.patch(
        f"/api/projects/default/tasks/{task_id}",
        json={"project_id": "target-proj", "bucket": "backlog", "position": 1000.0},
    )
    assert res.status_code == 200
    assert res.json()["project_id"] == "target-proj"
    assert res.json()["bucket"] == "backlog"

    # Verify task moved from default to target-proj
    assert not (Path(temp_dir) / "default" / f"{task_id}.md").exists()
    assert (Path(temp_dir) / "target-proj" / f"{task_id}.md").is_file()

    # 8. Delete task
    res = client.delete(f"/api/projects/target-proj/tasks/{task_id}")
    assert res.status_code == 204
    assert not (Path(temp_dir) / "target-proj" / f"{task_id}.md").is_file()


def test_task_filters_and_queries(test_env):
    client, _ = test_env

    # Seed 3 tasks
    t1 = client.post(
        "/api/projects/default/tasks",
        json={
            "title": "Task One",
            "bucket": "todo",
            "tags": ["frontend", "urgent"],
            "priority": "urgent",
            "due_date": "2026-06-01",
            "planned_date": "2026-06-01",
        },
    ).json()
    t2 = client.post(
        "/api/projects/default/tasks",
        json={
            "title": "Task Two",
            "bucket": "in-progress",
            "tags": ["backend", "urgent"],
            "priority": "low",
            "due_date": "2026-06-15",
        },
    ).json()
    t3 = client.post(
        "/api/projects/default/tasks",
        json={"title": "Task Three", "bucket": "done", "tags": ["frontend"]},
    ).json()

    # Filter by multiple tags (AND mode)
    res = client.get("/api/projects/default/tasks", params={"tags": "frontend,urgent", "tag_mode": "all"})
    assert len(res.json()) == 1
    assert res.json()[0]["id"] == t1["id"]

    # Filter by multiple tags (OR mode)
    res = client.get("/api/projects/default/tasks", params={"tags": "frontend,backend", "tag_mode": "any"})
    assert len(res.json()) == 3
    found_ids = {t["id"] for t in res.json()}
    assert t1["id"] in found_ids
    assert t2["id"] in found_ids
    assert t3["id"] in found_ids

    # Filter by priority
    res = client.get("/api/projects/default/tasks", params={"priorities": "urgent,low"})
    assert len(res.json()) == 2

    # Filter by dates
    res = client.get("/api/projects/default/tasks", params={"due_before": "2026-06-05"})
    assert len(res.json()) == 1
    assert res.json()[0]["id"] == t1["id"]

    # Filter by created_before / created_after
    res = client.get(
        "/api/projects/default/tasks", params={"created_after": "2020-01-01", "created_before": "2099-12-31"}
    )
    assert len(res.json()) == 3

    res_future = client.get("/api/projects/default/tasks", params={"created_after": "2099-01-01"})
    assert len(res_future.json()) == 0

    # Filter by updated_before / updated_after
    res_up = client.get("/api/projects/default/tasks", params={"updated_after": "2020-01-01"})
    assert len(res_up.json()) == 3

    # Search keyword
    res = client.get("/api/projects/default/tasks", params={"search": "Three"})
    assert len(res.json()) == 1
    assert res.json()[0]["id"] == t3["id"]


def test_attachments_workflow(test_env):
    client, _ = test_env

    t = client.post("/api/projects/default/tasks", json={"title": "Attachment Task", "bucket": "todo"}).json()
    task_id = t["id"]

    # Upload attachment
    file_content = b"Mock image file content"
    files = {"file": ("screenshot.png", BytesIO(file_content), "image/png")}
    res = client.post(f"/api/projects/default/tasks/{task_id}/attachments", files=files)
    assert res.status_code == 200
    assert "screenshot.png" in res.json()["attachments"]

    # Retrieve attachment
    res = client.get(f"/api/projects/default/tasks/{task_id}/attachments/screenshot.png")
    assert res.status_code == 200
    assert res.content == file_content

    # Delete attachment
    res = client.delete(f"/api/projects/default/tasks/{task_id}/attachments/screenshot.png")
    assert res.status_code == 200
    assert "screenshot.png" not in res.json()["attachments"]


def test_settings_endpoint(test_env):
    client, _ = test_env

    res = client.get("/api/settings")
    assert res.status_code == 200
    settings = res.json()
    assert settings["currentTheme"] == "nordic-light"

    # Update settings
    settings["currentTheme"] = "dark"
    settings["language"] = "de"
    res = client.post("/api/settings", json=settings)
    assert res.status_code == 200

    res = client.get("/api/settings")
    assert res.json()["currentTheme"] == "dark"
    assert res.json()["language"] == "de"

    # The project for quick capture is kept next to the other settings, and can be cleared again
    assert res.json()["captureProjectId"] is None
    res = client.patch("/api/settings", json={"captureProjectId": "inbox"})
    assert res.json()["captureProjectId"] == "inbox"
    assert client.get("/api/settings").json()["captureProjectId"] == "inbox"
    res = client.patch("/api/settings", json={"captureProjectId": None})
    assert client.get("/api/settings").json()["captureProjectId"] is None


def test_system_sync_and_info(test_env):
    client, temp_dir = test_env

    res = client.get("/api/system/info")
    assert res.status_code == 200
    assert res.json()["data_dir"] == temp_dir

    res = client.post("/api/system/sync")
    assert res.status_code == 200
    assert res.json()["status"] == "success"


def test_system_enable_git(test_env):
    client, temp_dir = test_env
    (Path(temp_dir) / "note.txt").write_text("hello", encoding="utf-8")

    # Jotter must not create a repository on its own
    assert not (Path(temp_dir) / ".git").exists()

    # Explicitly enabling versioning creates the repository and the initial commit
    res = client.post("/api/system/git/init")
    assert res.status_code == 200
    assert res.json()["created"] is True
    assert (Path(temp_dir) / ".git").is_dir()
    assert len(client.get("/api/system/history").json()) == 1

    # Enabling again is a no-op
    assert client.post("/api/system/git/init").json()["created"] is False
    assert len(client.get("/api/system/history").json()) == 1


def test_enable_git_refuses_vault_inside_other_repo(test_env):
    import subprocess

    client, temp_dir = test_env
    subprocess.run(["git", "init"], cwd=temp_dir, check=True, capture_output=True)
    nested = Path(temp_dir) / "inner"
    nested.mkdir()

    res = client.post("/api/vaults", json={"name": "Inner", "path": str(nested), "id": "inner"})
    assert res.status_code == 201
    res = client.post("/api/vaults/switch", json={"vault_id": "inner"})
    assert res.status_code == 200

    res = client.post("/api/system/git/init")
    assert res.status_code == 400
    assert "already inside another Git repository" in res.json()["detail"]
    assert not (nested / ".git").exists()


def test_null_tags_and_attachments_handling(test_env):
    client, temp_dir = test_env

    # Write a task file on disk with explicit null tags and null attachments
    task_file = Path(temp_dir) / "default" / "01HXYZ1234567890ABCDEF001.md"
    task_file.parent.mkdir(parents=True, exist_ok=True)
    task_file.write_text(
        """---
id: 01HXYZ1234567890ABCDEF001
project_id: default
title: Task with null lists
bucket: todo
position: 1000.0
tags: null
attachments: null
created_at: '2026-08-27T20:00:00Z'
updated_at: '2026-08-27T20:00:00Z'
---
Sample body
""",
        encoding="utf-8",
    )

    # Sync and query tasks
    res = client.post("/api/system/sync")
    assert res.status_code == 200

    res = client.get("/api/projects/default/tasks")
    assert res.status_code == 200
    tasks = res.json()
    assert len(tasks) == 1
    assert tasks[0]["tags"] == []
    assert tasks[0]["attachments"] == []

    # Get single task
    res = client.get("/api/projects/default/tasks/01HXYZ1234567890ABCDEF001")
    assert res.status_code == 200
    assert res.json()["tags"] == []
    assert res.json()["attachments"] == []


def test_api_error_responses(test_env):
    client, _ = test_env

    # 1. Non-existent project
    res = client.get("/api/projects/non-existent-proj/tasks")
    assert res.status_code == 200  # returns empty list

    # 2. Non-existent task 404
    res = client.get("/api/projects/default/tasks/non-existent-task-id")
    assert res.status_code == 404

    # 3. Non-existent task update 404
    res = client.patch("/api/projects/default/tasks/non-existent-task-id", json={"title": "New Title"})
    assert res.status_code == 404

    # 4. Non-existent task move 404
    res = client.patch(
        "/api/projects/default/tasks/non-existent-task-id/move", json={"bucket": "done", "position": 1.0}
    )
    assert res.status_code == 404

    # 5. Non-existent task attachment download 404
    res = client.get("/api/projects/default/tasks/non-existent-task-id/attachments/file.png")
    assert res.status_code == 404

    # 6. Bucket creation invalid name conflict / bad update 404
    res = client.put("/api/projects/default/buckets/non-existent-col", json={"title": "Test Title"})
    assert res.status_code == 404

    # 7. Project restore missing hash 400
    res = client.post("/api/system/restore", json={"commitHash": ""})
    assert res.status_code == 400


def test_concurrent_multithreaded_requests(test_env):
    import concurrent.futures

    from starlette.testclient import TestClient

    client, _ = test_env
    app = client.app

    # Populate with some tasks
    for i in range(5):
        client.post(
            "/api/projects/default/tasks",
            json={"title": f"Task {i}", "bucket": "todo"},
        )

    def worker(i: int):
        with TestClient(app, base_url="http://localhost") as thread_client:
            if i % 3 == 0:
                res = thread_client.get("/api/projects/default/buckets")
            elif i % 3 == 1:
                res = thread_client.get("/api/projects/default/tasks")
            else:
                res = thread_client.post(
                    "/api/projects/default/tasks",
                    json={"title": f"Concurrent Task {i}", "bucket": "todo"},
                )
            assert res.status_code in (200, 201)
            return res.status_code

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        futures = [executor.submit(worker, i) for i in range(24)]
        results = [f.result() for f in concurrent.futures.as_completed(futures)]
        assert len(results) == 24


def test_list_buckets_unknown_project_returns_404_without_creating_folder(test_env):
    client, temp_dir = test_env

    res = client.get("/api/projects/ghost/buckets")
    assert res.status_code == 404
    assert not (Path(temp_dir) / "ghost").exists()


def test_sync_restore_endpoint_branches(test_env, monkeypatch):
    from jotter.features.sync import router as sync_router

    client, _ = test_env

    # Success
    monkeypatch.setattr(sync_router, "git_restore", lambda _proj_dir, _hash: None)
    res = client.post("/api/system/restore/default", json={"commitHash": "abc123"})
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "message": "Restored to abc123"}

    # ValueError -> 400
    def raise_value(_proj_dir, _hash):
        raise ValueError("bad hash")

    monkeypatch.setattr(sync_router, "git_restore", raise_value)
    res = client.post("/api/system/restore/default", json={"commitHash": "bad"})
    assert res.status_code == 400

    # Unexpected error -> 500
    def raise_runtime(_proj_dir, _hash):
        raise RuntimeError("boom")

    monkeypatch.setattr(sync_router, "git_restore", raise_runtime)
    res = client.post("/api/system/restore/default", json={"commitHash": "err"})
    assert res.status_code == 500


def test_project_service_edge_cases(temp_dir, test_env):
    import pytest

    from jotter.features.projects.schemas import ProjectCreate
    from jotter.features.projects.service import ProjectApplicationService
    from jotter.shared.db import create_sqlite_connection
    from jotter.shared.exceptions import EntityNotFoundError, ValidationError

    conn = create_sqlite_connection(str(Path(temp_dir) / "empty.db"))
    svc = ProjectApplicationService.from_data_dir(temp_dir, conn)

    # Empty projects table seeds 'default'
    seeded = svc.get_all_projects()
    assert [p.id for p in seeded] == ["default"]

    # Empty title rejected
    with pytest.raises(ValidationError):
        svc.create_project(ProjectCreate(title="   "))

    # Duplicate slug rejected
    with pytest.raises(ValidationError):
        svc.create_project(ProjectCreate(title="Default", id="default"))

    # Punctuation-only title falls back to 'project' slug
    created = svc.create_project(ProjectCreate(title="!!!"))
    assert created.id == "project"

    # Deleting missing project raises EntityNotFoundError
    with pytest.raises(EntityNotFoundError):
        svc.delete_project("does-not-exist")


def test_requests_for_deleted_project_do_not_recreate_its_folder(test_env):
    client, temp_dir = test_env
    pid = client.post("/api/projects", json={"title": "Doomed"}).json()["id"]
    tid = client.post(f"/api/projects/{pid}/tasks", json={"title": "x", "bucket": "todo"}).json()["id"]
    assert client.delete(f"/api/projects/{pid}").status_code in (200, 204)
    assert not (Path(temp_dir) / pid).exists()

    assert client.patch(f"/api/projects/{pid}/tasks/{tid}", json={"title": "y"}).status_code == 404
    assert client.get(f"/api/projects/{pid}/tasks").status_code == 200
    assert client.get(f"/api/projects/{pid}/buckets").status_code == 404
    assert client.post(f"/api/projects/{pid}/buckets", json={"title": "B"}).status_code == 404
    assert not (Path(temp_dir) / pid).exists()


def test_create_task_position_does_not_read_other_task_files(test_env, monkeypatch):
    from jotter.features.tasks.disk_repo import DiskTaskRepository

    client, _ = test_env
    first = client.post("/api/projects/default/tasks", json={"title": "A", "bucket": "todo"}).json()
    assert first["position"] == 1000.0

    def fail(*args, **kwargs):
        raise AssertionError("creating a task must not scan the project's task files")

    monkeypatch.setattr(DiskTaskRepository, "read_task_file", fail)
    monkeypatch.setattr(DiskTaskRepository, "scan_task_files", fail)

    second = client.post("/api/projects/default/tasks", json={"title": "B", "bucket": "todo"}).json()
    assert second["position"] == 2000.0
    other = client.post("/api/projects/default/tasks", json={"title": "C", "bucket": "doing"}).json()
    assert other["position"] == 1000.0


def test_parallel_requests_do_not_share_a_connection(temp_dir):
    """Sync endpoints run on a thread pool: concurrent writers and readers must not trip over one connection."""
    import threading

    config = UserConfig(
        data_dir=temp_dir,
        port=8000,
        vaults_config_path=str(Path(temp_dir) / "vaults.json"),
    )
    errors: list[tuple[int, str]] = []

    def writer(client: TestClient, k: int) -> None:
        for j in range(20):
            r = client.post(
                "/api/projects/default/tasks",
                json={"title": f"w{k}-{j}", "position": float(k * 100000 + j * 10 + 1)},
            )
            if r.status_code != 201:
                errors.append((r.status_code, r.text[:80]))
            r = client.get("/api/projects/default/tasks")
            if r.status_code != 200:
                errors.append((r.status_code, r.text[:80]))

    with TestClient(create_app(config, enable_background_sync=False), base_url="http://localhost") as client:
        threads = [threading.Thread(target=writer, args=(client, k)) for k in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        total = len(client.get("/api/projects/default/tasks").json())

    assert errors == []
    assert total == 80


def test_wal_files_stay_between_requests(test_env):
    """A kept-open connection stops SQLite from recreating and checkpointing the WAL on every request."""
    client, data_dir = test_env
    assert client.get("/api/projects/default/tasks").status_code == 200
    assert (Path(data_dir) / "tasks.db-wal").exists()


def test_recurring_task_and_reminders_through_the_api(test_env):
    client, temp_dir = test_env
    rule = {"every": 2, "unit": "week", "from": "due"}

    res = client.post(
        "/api/projects/default/tasks",
        json={"title": "Water plants", "bucket": "todo", "repeat": rule, "reminders": ["2026-10-14T09:00", "bogus"]},
    )
    assert res.status_code == 201
    task = res.json()
    assert task["repeat"] == rule
    assert task["reminders"] == ["2026-10-14T09:00"]
    assert "unit: week" in (Path(temp_dir) / "default" / f"{task['id']}.md").read_text(encoding="utf-8")

    # The index returns them too, and an update that leaves them out keeps them
    assert client.get(f"/api/projects/default/tasks/{task['id']}").json()["repeat"] == rule
    res = client.put(f"/api/projects/default/tasks/{task['id']}", json={"title": "Water the plants"})
    assert res.json()["repeat"] == rule

    # Moving it to Done rolls it over: it goes back to its column and is planned for the next occurrence
    res = client.patch(f"/api/projects/default/tasks/{task['id']}/move", json={"bucket": "done"})
    assert res.json()["bucket"] == "todo"
    assert res.json()["planned_date"]

    # Null removes the rule, an empty list removes the reminders; a rule the format does not allow is refused
    res = client.put(f"/api/projects/default/tasks/{task['id']}", json={"repeat": None, "reminders": []})
    assert res.json()["repeat"] is None and res.json()["reminders"] == []
    res = client.put("/api/projects/default/tasks/" + task["id"], json={"repeat": {"every": 0, "unit": "week"}})
    assert res.status_code == 422


def test_update_task_returns_409_on_stale_expected_body_hash(test_env):
    import hashlib

    client, temp_dir = test_env
    res = client.post("/api/projects/default/tasks", json={"title": "Notes test", "bucket": "todo", "body": "Original"})
    assert res.status_code == 201
    task = res.json()
    task_file = Path(temp_dir) / "default" / f"{task['id']}.md"

    # Simulate an external edit to the task file on disk
    task_file.write_text(task_file.read_text(encoding="utf-8").replace("Original", "External edit"), encoding="utf-8")
    stale_hash = hashlib.sha256(b"Original").hexdigest()

    # Updating body with stale hash returns 409 with the remote task and preserves the file on disk
    conflict = client.patch(
        f"/api/projects/default/tasks/{task['id']}",
        json={"body": "Local edit", "expected_body_hash": stale_hash},
    )
    assert conflict.status_code == 409
    assert conflict.json()["task"]["body"] == "External edit"
    assert "External edit" in task_file.read_text(encoding="utf-8")
    assert "Local edit" not in task_file.read_text(encoding="utf-8")

    # Updating with the fresh hash succeeds
    fresh_hash = hashlib.sha256(b"External edit").hexdigest()
    ok = client.patch(
        f"/api/projects/default/tasks/{task['id']}",
        json={"body": "Merged edit", "expected_body_hash": fresh_hash},
    )
    assert ok.status_code == 200
    assert ok.json()["body"] == "Merged edit"


def test_upcoming_reminders_of_open_tasks_in_all_projects(test_env):
    client, _temp_dir = test_env
    client.post("/api/projects", json={"title": "Home"})
    for project, title, bucket, reminders in [
        ("default", "Soon", "todo", ["2030-05-01T09:00", "2020-01-01T09:00"]),
        ("default", "Finished", "done", ["2030-05-01T08:00"]),
        ("home", "Later", "backlog", ["2030-04-30T18:00"]),
    ]:
        res = client.post(
            f"/api/projects/{project}/tasks", json={"title": title, "bucket": bucket, "reminders": reminders}
        )
        assert res.status_code == 201

    res = client.get("/api/reminders", params={"after": "2025-01-01T00:00"})

    assert res.status_code == 200
    assert [(r["title"], r["project_title"], r["at"]) for r in res.json()] == [
        ("Later", "Home", "2030-04-30T18:00"),
        ("Soon", "Default", "2030-05-01T09:00"),
    ]
    assert len(client.get("/api/reminders", params={"after": "2025-01-01T00:00", "limit": 1}).json()) == 1
    assert client.get("/api/reminders", params={"after": "tomorrow"}).status_code == 422
