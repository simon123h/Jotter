import datetime


def test_timeblock_crud_and_allocation(test_env):
    client, _temp_dir = test_env
    today_str = datetime.date.today().isoformat()
    tomorrow_str = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()

    # 1. Initially empty timeblock list
    res = client.get("/api/timeblocks")
    assert res.status_code == 200
    assert res.json() == []

    # 2. Create timeblock
    create_payload = {
        "title": "Deep Work: Auth API",
        "date": today_str,
        "start_time": "09:00",
        "end_time": "11:30",
        "color": "indigo",
        "task_ids": ["task-1", "task-2"],
    }
    res = client.post("/api/timeblocks", json=create_payload)
    assert res.status_code == 201
    created = res.json()
    tb_id = created["id"]
    assert tb_id.startswith("tb_")
    assert created["title"] == "Deep Work: Auth API"
    assert created["date"] == today_str
    assert created["start_time"] == "09:00"
    assert created["end_time"] == "11:30"
    assert created["task_ids"] == ["task-1", "task-2"]

    # 3. Get single timeblock
    res = client.get(f"/api/timeblocks/{tb_id}")
    assert res.status_code == 200
    assert res.json()["id"] == tb_id

    # 4. List with date filtering
    res = client.get(f"/api/timeblocks?start_date={today_str}&end_date={today_str}")
    assert res.status_code == 200
    assert len(res.json()) == 1

    res = client.get(f"/api/timeblocks?start_date={tomorrow_str}")
    assert res.status_code == 200
    assert len(res.json()) == 0

    # 5. Update timeblock
    res = client.put(f"/api/timeblocks/{tb_id}", json={"title": "Deep Work: Refactoring", "start_time": "09:30"})
    assert res.status_code == 200
    updated = res.json()
    assert updated["title"] == "Deep Work: Refactoring"
    assert updated["start_time"] == "09:30"
    assert updated["end_time"] == "11:30"

    # 6. Allocate / unallocate task
    res = client.post(f"/api/timeblocks/{tb_id}/tasks", json={"task_id": "task-3", "action": "add"})
    assert res.status_code == 200
    assert "task-3" in res.json()["task_ids"]

    # Re-adding already allocated task must keep it in the block
    res = client.post(f"/api/timeblocks/{tb_id}/tasks", json={"task_id": "task-3", "action": "add"})
    assert res.status_code == 200
    assert "task-3" in res.json()["task_ids"]

    res = client.post(f"/api/timeblocks/{tb_id}/tasks", json={"task_id": "task-1", "action": "remove"})
    assert res.status_code == 200
    assert "task-1" not in res.json()["task_ids"]

    # 7. Delete timeblock
    res = client.delete(f"/api/timeblocks/{tb_id}")
    assert res.status_code == 204

    # 9. Confirm deleted
    res = client.get(f"/api/timeblocks/{tb_id}")
    assert res.status_code == 404


def test_recurring_timeblocks(test_env):
    client, _ = test_env

    # 1. Create a daily recurring time block starting 2026-08-31
    res = client.post(
        "/api/timeblocks",
        json={
            "title": "Daily Deep Work",
            "date": "2026-08-31",
            "start_time": "08:00",
            "end_time": "10:00",
            "recurrence": "daily",
            "task_ids": ["task-shared"],
        },
    )
    assert res.status_code == 201
    daily_id = res.json()["id"]

    # 2. Query today and tomorrow
    res_today = client.get("/api/timeblocks?start_date=2026-08-31&end_date=2026-08-31")
    assert len(res_today.json()) == 1
    assert res_today.json()[0]["id"] == daily_id
    assert res_today.json()[0]["date"] == "2026-08-31"

    res_tomorrow = client.get("/api/timeblocks?start_date=2026-09-01&end_date=2026-09-01")
    assert len(res_tomorrow.json()) == 1
    assert res_tomorrow.json()[0]["id"] == daily_id
    assert res_tomorrow.json()[0]["date"] == "2026-09-01"

    # Query before start date should return 0
    res_past = client.get("/api/timeblocks?start_date=2026-08-30&end_date=2026-08-30")
    assert len(res_past.json()) == 0

    # 3. Create weekdays block
    res_wd = client.post(
        "/api/timeblocks",
        json={
            "title": "Weekday Standup",
            "date": "2026-08-31",  # 2026-08-31 is Monday
            "start_time": "09:00",
            "end_time": "09:30",
            "recurrence": "weekdays",
        },
    )
    assert res_wd.status_code == 201

    # 2026-09-05 is Saturday (weekend) -> should match daily but NOT weekdays
    res_sat = client.get("/api/timeblocks?start_date=2026-09-05&end_date=2026-09-05")
    sat_titles = [tb["title"] for tb in res_sat.json()]
    assert "Daily Deep Work" in sat_titles
    assert "Weekday Standup" not in sat_titles

    # 2026-09-04 is Friday (weekday) -> should match both
    res_fri = client.get("/api/timeblocks?start_date=2026-09-04&end_date=2026-09-04")
    fri_titles = [tb["title"] for tb in res_fri.json()]
    assert "Daily Deep Work" in fri_titles
    assert "Weekday Standup" in fri_titles


def test_purge_past_one_off_timeblocks(test_env):
    import datetime
    import json
    from pathlib import Path

    client, data_dir = test_env
    today = datetime.date.today()
    past_date = (today - datetime.timedelta(days=3)).isoformat()
    future_date = (today + datetime.timedelta(days=3)).isoformat()

    # Seed raw JSON with a past one-off block, past recurring block, and future block
    seeded = [
        {
            "id": "tb_past_oneoff",
            "title": "Old Past Block",
            "date": past_date,
            "start_time": "09:00",
            "end_time": "10:00",
            "recurrence": None,
            "task_ids": ["task-past"],
        },
        {
            "id": "tb_past_recurring",
            "title": "Recurring Routine",
            "date": past_date,
            "start_time": "08:00",
            "end_time": "09:00",
            "recurrence": "daily",
            "task_ids": [],
        },
        {
            "id": "tb_future_oneoff",
            "title": "Future Planning",
            "date": future_date,
            "start_time": "14:00",
            "end_time": "15:00",
            "recurrence": None,
            "task_ids": [],
        },
    ]
    tb_file = Path(data_dir) / "timeblocks.json"
    tb_file.write_text(json.dumps(seeded, indent=2), encoding="utf-8")

    # Fetching list_timeblocks automatically purges the past one-off block
    res = client.get("/api/timeblocks")
    assert res.status_code == 200
    ids = [tb["id"] for tb in res.json()]
    assert "tb_past_oneoff" not in ids
    assert "tb_past_recurring" in ids
    assert "tb_future_oneoff" in ids


def test_done_tasks_removed_from_timeblocks(test_env):
    client, _ = test_env
    today_str = datetime.date.today().isoformat()

    # 1. Create a task in project 'default'
    task_res = client.post(
        "/api/projects/default/tasks",
        json={"title": "Important Task to Finish", "bucket": "todo"},
    )
    assert task_res.status_code == 201
    task_id = task_res.json()["id"]

    # 2. Create timeblock with the task allocated
    tb_res = client.post(
        "/api/timeblocks",
        json={
            "title": "Morning Focus",
            "date": today_str,
            "start_time": "10:00",
            "end_time": "11:00",
            "task_ids": [task_id],
        },
    )
    assert tb_res.status_code == 201
    tb_id = tb_res.json()["id"]
    assert len(tb_res.json()["tasks"]) == 1
    assert tb_res.json()["tasks"][0]["id"] == task_id

    # 3. Mark task as 'done'
    update_res = client.put(
        f"/api/projects/default/tasks/{task_id}",
        json={"bucket": "done"},
    )
    assert update_res.status_code == 200

    # 4. Fetching timeblock now automatically excludes and prunes the completed task
    get_tb = client.get(f"/api/timeblocks/{tb_id}")
    assert get_tb.status_code == 200
    assert len(get_tb.json()["tasks"]) == 0
    assert task_id not in get_tb.json()["task_ids"]


def test_timeblock_recurrence_variants_and_edge_cases(test_env):
    import pytest

    from jotter.features.timeblock.repo import TimeblockDiskRepo
    from jotter.features.timeblock.schemas import TimeblockCreate, TimeblockUpdate
    from jotter.features.timeblock.service import TimeblockApplicationService, _matches_date
    from jotter.shared.exceptions import EntityNotFoundError, ValidationError

    _client, data_dir = test_env
    svc = TimeblockApplicationService(repo=TimeblockDiskRepo(data_dir), task_repo=None)

    # _matches_date edge cases
    assert _matches_date({"recurrence": "daily", "date": ""}, datetime.date(2026, 9, 1)) is False
    assert _matches_date({"recurrence": "daily", "date": "not-a-date"}, datetime.date(2026, 9, 1)) is False
    assert _matches_date({"recurrence": "monthly", "date": "2026-09-01"}, datetime.date(2026, 9, 1)) is False
    assert _matches_date({"recurrence": "weekly", "date": "2026-09-01"}, datetime.date(2026, 9, 8)) is True
    assert _matches_date({"recurrence": "weekly", "date": "2026-09-01"}, datetime.date(2026, 9, 9)) is False
    assert _matches_date({"recurrence": "bi-weekly", "date": "2026-09-01"}, datetime.date(2026, 9, 15)) is True
    assert _matches_date({"recurrence": "bi-weekly", "date": "2026-09-01"}, datetime.date(2026, 9, 8)) is False

    # Validation errors on create/update
    with pytest.raises(ValidationError):
        svc.create_timeblock(TimeblockCreate(title="Bad", date="2026-09-01", start_time="11:00", end_time="10:00"))

    tb1 = svc.create_timeblock(
        TimeblockCreate(title="A", date="2026-09-01", start_time="09:00", end_time="10:00", task_ids=["t1"])
    )
    tb2 = svc.create_timeblock(TimeblockCreate(title="B", date="2026-09-01", start_time="10:00", end_time="11:00"))
    with pytest.raises(ValidationError):
        svc.update_timeblock(tb1["id"], TimeblockUpdate(start_time="12:00", end_time="10:00"))

    # Not found errors
    with pytest.raises(EntityNotFoundError):
        svc.get_timeblock("tb_missing")
    with pytest.raises(EntityNotFoundError):
        svc.delete_timeblock("tb_missing")
    with pytest.raises(EntityNotFoundError):
        svc.allocate_task("tb_missing", "t1", "add")

    # Moving a task from tb1 to tb2 removes it from tb1
    moved = svc.allocate_task(tb2["id"], "t1", "add")
    assert moved["task_ids"] == ["t1"]
    assert svc.get_timeblock(tb1["id"])["task_ids"] == []

    # Invalid date filter returns empty list; end_date-only filter works
    assert svc.list_timeblocks(start_date="invalid") == []
    svc.create_timeblock(
        TimeblockCreate(title="Daily", date="2026-09-01", start_time="08:00", end_time="08:30", recurrence="daily")
    )
    end_only = svc.list_timeblocks(end_date="2026-09-02")
    assert [tb["title"] for tb in end_only] == ["Daily"]
