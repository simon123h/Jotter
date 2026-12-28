from datetime import date

import pytest

from jotter.features.buckets.domain import Bucket
from jotter.features.projects.domain import Project
from jotter.features.tasks.domain import DueDate, Priority, Tag, Task, TaskId
from jotter.features.tasks.planned import PlannedDate
from jotter.shared.exceptions import ValidationError


def test_priority_value_object():
    p1 = Priority.from_str("urgent")
    assert p1 == Priority.URGENT
    assert str(p1) == "urgent"

    p2 = Priority.from_str("High")
    assert p2 == Priority.HIGH

    p_none = Priority.from_str(None)
    assert p_none == Priority.NONE

    with pytest.raises(ValidationError):
        Priority.from_str("super-critical")


def test_task_id_value_object():
    tid = TaskId.generate()
    assert len(tid.value) == 26

    # Standard ULID
    parsed = TaskId("01ARZ3NDEKTSV4RRFFQ69G5FAV")
    assert parsed.value == "01ARZ3NDEKTSV4RRFFQ69G5FAV"

    # Arbitrary slugs (filenames, obsidian notes, etc.)
    slug_task = TaskId("fix-auth-header")
    assert slug_task.value == "fix-auth-header"

    slug_task2 = TaskId("task_2024_01_review.draft")
    assert slug_task2.value == "task_2024_01_review.draft"

    with pytest.raises(ValidationError):
        TaskId("")

    with pytest.raises(ValidationError):
        TaskId("   ")

    with pytest.raises(ValidationError):
        TaskId("../sneaky")

    with pytest.raises(ValidationError):
        TaskId("folder/task")

    with pytest.raises(ValidationError):
        TaskId("folder\\task")


def test_due_date_value_object():
    d1 = DueDate.from_str("2026-08-30")
    assert d1.value == "2026-08-30"

    d_none = DueDate.from_str(None)
    assert d_none.value is None

    with pytest.raises(ValidationError):
        DueDate.from_str("invalid-date-format")
    with pytest.raises(ValidationError):
        DueDate.from_str("thisWeek")


def test_planned_date_value_object():
    assert PlannedDate.from_str("2026-08-30").value == "2026-08-30"
    assert PlannedDate.from_str("2026-w43").value == "2026-W43"
    assert PlannedDate.from_str("2026-10").value == "2026-10"
    assert PlannedDate.from_str(None).value is None
    assert PlannedDate.from_str("2026-08-30").as_date == date(2026, 8, 30)
    assert PlannedDate.from_str("2026-W43").as_date is None

    for bad in ("2027-W53", "2026-13", "soon", "2026-02-30", "thisWeek", "tomorrow"):
        with pytest.raises(ValidationError):
            PlannedDate.from_str(bad)


def test_tag_value_object():
    t1 = Tag("#backend")
    assert t1.value == "backend"

    t2 = Tag("  frontend  ")
    assert t2.value == "frontend"

    with pytest.raises(ValidationError):
        Tag("invalid tag with spaces")


def test_task_aggregate_creation_and_mutations():
    task = Task.create(
        project_id="default",
        title="Implement DDD refactoring",
        bucket="in-progress",
        tags=["refactor", "ddd"],
        priority="high",
        due_date="2026-09-01",
    )

    assert task.project_id == "default"
    assert task.title == "Implement DDD refactoring"
    assert task.bucket == "in-progress"
    assert len(task.tags) == 2
    assert task.priority == Priority.HIGH
    assert task.due_date.value == "2026-09-01"

    # Invariant: Move task
    task.move("done", 2500.0)
    assert task.bucket == "done"
    assert task.position == 2500.0

    # Invariant: Update details / Plan
    task.update_details(planned_date="2026-W37")
    assert task.planned_date.value == "2026-W37"

    # Invariant: Attachments
    task.add_attachment("architecture.png")
    assert "architecture.png" in task.attachments
    task.remove_attachment("architecture.png")
    assert "architecture.png" not in task.attachments


def test_bucket_entity():
    bucket = Bucket.create(
        title="Code Review",
        color="#ff8800",
        layout="list",
        max_tasks=5,
    )
    assert bucket.name == "code-review"
    assert bucket.title == "Code Review"
    assert bucket.color == "#ff8800"
    assert bucket.max_tasks == 5

    bucket.update_details(title="Peer Review", max_tasks=10)
    assert bucket.title == "Peer Review"
    assert bucket.max_tasks == 10


def test_project_entity():
    p = Project.create(name="Mobile App", description="iOS & Android codebase", done_clean_period=14)
    assert p.id == "mobile-app"
    assert p.name == "Mobile App"
    assert p.done_clean_period == 14

    p.update_details(name="Mobile App (Native)", done_clean_period=30)
    assert p.name == "Mobile App (Native)"
    assert p.done_clean_period == 30


def test_due_date_helpers_and_edge_cases():
    from datetime import date

    assert DueDate.from_str("2026-08-30T14:30:00Z").value == "2026-08-30"
    assert DueDate.from_str("   ").value is None
    with pytest.raises(ValidationError):
        DueDate.from_str("2026-02-30")

    d = DueDate("2026-08-30")
    assert d.as_date == date(2026, 8, 30)
    assert d.is_overdue(date(2026, 8, 31)) is True
    assert d.is_overdue(date(2026, 8, 30)) is False
    assert d.is_today(date(2026, 8, 30)) is True
    assert d.is_today(date(2026, 8, 31)) is False
    assert str(d) == "2026-08-30"

    empty = DueDate(None)
    assert empty.as_date is None
    assert empty.is_overdue(date(2026, 8, 30)) is False
    assert empty.is_today(date(2026, 8, 30)) is False
    assert str(empty) == ""

    bad = DueDate("not-a-date")
    assert bad.as_date is None


def test_repeat_rule_and_clean_reminders():
    from datetime import UTC, datetime

    from jotter.features.tasks.domain import RepeatRule, clean_reminders

    assert RepeatRule.from_raw("bad") is None
    assert RepeatRule.from_raw({"every": True, "unit": "day"}) is None
    assert RepeatRule.from_raw({"every": 0, "unit": "day"}) is None
    assert RepeatRule.from_raw({"every": 2, "unit": "century"}) is None
    assert RepeatRule.from_raw({"every": 2, "unit": "day", "from": "invalid"}) is None

    parsed = RepeatRule.from_raw({"every": "2", "unit": "weeks", "weekdays": ["fri", "mon", "invalid"]})
    assert parsed is not None
    assert parsed.to_dict() == {"every": 2, "unit": "week", "from": "completion", "weekdays": ["mon", "fri"]}

    assert clean_reminders(None) == []
    assert clean_reminders("") == []
    assert clean_reminders("2026-09-01 09:30:45") == ["2026-09-01T09:30"]
    assert clean_reminders(
        [
            datetime(2026, 9, 2, 8, 15),
            datetime(2026, 9, 2, 8, 15, tzinfo=UTC),
            "2026-02-30T10:00",
            "garbage",
            "2026-09-01T09:30",
            "2026-09-01T09:30",
        ]
    ) == ["2026-09-01T09:30", "2026-09-02T08:15"]

    created = Task.create(
        project_id="proj-1",
        title="Remind me",
        reminders=["2026-09-02 08:15:45", "garbage", "2026-09-01T09:30", "2026-09-01T09:30"],
    )
    assert created.reminders == ["2026-09-01T09:30", "2026-09-02T08:15"]


def test_task_validation_and_mutation_edge_cases():
    from jotter.features.tasks.domain import RepeatRule

    with pytest.raises(ValidationError):
        Task.create(project_id="", title="T")
    with pytest.raises(ValidationError):
        Task.create(project_id="default", title="   ")
    with pytest.raises(ValidationError):
        Task(id=TaskId("t1"), project_id="   ", title="T", bucket="todo", position=0.0)
    with pytest.raises(ValidationError):
        Task(id=TaskId("t1"), project_id="default", title="   ", bucket="todo", position=0.0)
    with pytest.raises(ValidationError):
        Task(id=TaskId("t1"), project_id="default", title="T", bucket="   ", position=0.0)
    with pytest.raises(ValidationError):
        DueDate.from_str("2026-02-30T10:00")
    assert str(Tag("#Hello")) == "hello"

    task = Task.create(project_id="default", title="Initial")
    with pytest.raises(ValidationError):
        task.move("   ", 10.0)
    with pytest.raises(ValidationError):
        task.update_details(title="   ")
    with pytest.raises(ValidationError):
        task.add_attachment("   ")

    task.update_details(
        title="Updated",
        body="Notes",
        priority="low",
        due_date="2026-09-10",
        color=" blue ",
        repeat=RepeatRule(every=1, unit="day"),
        reminders=["2026-09-09T09:00"],
        tags=["#one"],
    )
    assert task.color == "blue"
    assert task.reminders == ["2026-09-09T09:00"]
    assert [t.value for t in task.tags] == ["one"]

    task.add_attachment("a.txt")
    task.add_attachment("a.txt")
    assert task.attachments == ["a.txt"]
    task.remove_attachment("missing.txt")
    assert task.attachments == ["a.txt"]
