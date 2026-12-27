"""Command application service orchestrating Task mutations and domain invariants."""

import hashlib
import shutil
import sqlite3
from datetime import date
from pathlib import Path
from typing import Self

from jotter.features.buckets.domain import Bucket
from jotter.features.buckets.repo import BucketRepository
from jotter.features.projects.repo import ProjectRepository
from jotter.features.tasks.disk_repo import DiskTaskRepository
from jotter.features.tasks.domain import Priority, RepeatRule, Task, clean_reminders
from jotter.features.tasks.projector import TaskProjector
from jotter.features.tasks.recurrence import roll_over
from jotter.features.tasks.schemas import (
    RepeatRuleSchema,
    TaskCreate,
    TaskMove,
    TaskResponse,
    TaskUpdate,
    to_repeat_schema,
)
from jotter.shared.exceptions import EntityNotFoundError, TaskConflictError, TaskOperationError
from jotter.shared.fs import resolve_within
from jotter.shared.slug import task_slug, unique_task_name
from jotter.shared.unset import UNSET


def _rule_of(rule: RepeatRuleSchema | None) -> RepeatRule | None:
    if not rule:
        return None
    weekdays = tuple(rule.weekdays) if rule.unit == "week" and rule.weekdays else ()
    return RepeatRule(every=rule.every, unit=rule.unit, from_=rule.from_, weekdays=weekdays)


class TaskCommandService:
    """Write-only command service for task mutations.

    Enforces domain invariants, persists authoritative state to disk (SSoT Markdown files),
    and executes synchronous in-process projections to the SQLite read-model for zero-latency consistency.
    """

    def __init__(
        self,
        disk_repo: DiskTaskRepository,
        projector: TaskProjector,
        bucket_repo: BucketRepository,
        project_repo: ProjectRepository,
    ):
        self.disk_repo = disk_repo
        self.projector = projector
        self.bucket_repo = bucket_repo
        self.project_repo = project_repo

    @classmethod
    def from_data_dir(cls, data_dir: Path | str, conn: sqlite3.Connection) -> Self:
        return cls(
            disk_repo=DiskTaskRepository(data_dir),
            projector=TaskProjector(conn),
            bucket_repo=BucketRepository(data_dir, conn),
            project_repo=ProjectRepository(data_dir, conn),
        )

    def _new_task_name(self, project_id: str, title: str) -> str:
        """The file name and id of a new task: its title as a slug, made unique among the tasks of the whole vault.

        The index keys tasks by id alone (and so do time blocks), so a name that is free in this project but used in
        another one would still collide."""
        return unique_task_name(
            task_slug(title),
            lambda name: self.projector.id_taken(name) or self.disk_repo.exists(project_id, name),
        )

    def create_task(self, project_id: str, req: TaskCreate) -> TaskResponse:
        if not self.project_repo.exists(project_id):
            raise EntityNotFoundError(f"Project '{project_id}' not found")

        # Determine target bucket
        buckets = self.bucket_repo.get_all(project_id)
        known_bucket_names = {b.name for b in buckets}

        target_bucket = req.bucket
        if not target_bucket:
            default_b = next((b for b in buckets if b.is_default), None)
            target_bucket = default_b.name if default_b else (buckets[0].name if buckets else "todo")

        # Auto-create bucket if missing
        if target_bucket not in known_bucket_names:
            new_b = Bucket.create(title=target_bucket.capitalize(), name=target_bucket)
            self.bucket_repo.save(project_id, new_b)

        # Calculate position if not provided
        position = getattr(req, "position", None)
        if position is None:
            # Read the highest position from the index: scanning every task file is O(tasks) file opens
            max_pos = self.projector.max_position(project_id, target_bucket)
            position = 1000.0 if max_pos is None else max_pos + 1000.0

        attachments = getattr(req, "attachments", None) or []

        task = Task.create(
            project_id=project_id,
            task_id=self._new_task_name(project_id, req.title),
            title=req.title,
            bucket=target_bucket,
            position=position,
            tags=req.tags,
            attachments=attachments,
            body=req.body or "",
            due_date=req.due_date,
            planned_date=req.planned_date,
            priority=req.priority,
            color=req.color,
            repeat=_rule_of(req.repeat),
            reminders=clean_reminders(req.reminders),
        )

        # 1. Authoritative write to Markdown file on disk (SSoT)
        self.disk_repo.save(task)

        # 2. Synchronous in-process projection to SQLite read model (0ms latency)
        self.projector.project_task_upsert(task)

        return self._to_response(task)

    def update_task(self, project_id: str, task_id: str, req: TaskUpdate) -> TaskResponse:
        task = self.disk_repo.get_task(project_id, task_id)
        fields_set = req.model_fields_set

        if "body" in fields_set and req.expected_body_hash is not None:
            current_hash = hashlib.sha256(task.body.encode("utf-8")).hexdigest()
            if current_hash != req.expected_body_hash:
                self.projector.project_task_upsert(task)
                raise TaskConflictError("Task notes changed on disk", self._to_response(task))

        target_project_id = (
            req.project_id if ("project_id" in fields_set and req.project_id and req.project_id.strip()) else project_id
        )
        target_bucket = req.bucket or task.bucket

        known = {b.name for b in self.bucket_repo.get_all(target_project_id)}
        if target_bucket not in known:
            new_b = Bucket.create(title=target_bucket.capitalize(), name=target_bucket)
            self.bucket_repo.save(target_project_id, new_b)

        task.update_details(
            title=req.title if "title" in fields_set else None,
            body=req.body if "body" in fields_set else None,
            priority=req.priority if "priority" in fields_set else UNSET,
            due_date=req.due_date if "due_date" in fields_set else UNSET,
            planned_date=req.planned_date if "planned_date" in fields_set else UNSET,
            color=req.color if "color" in fields_set else UNSET,
            repeat=_rule_of(req.repeat) if "repeat" in fields_set else UNSET,
            reminders=req.reminders if "reminders" in fields_set else None,
            tags=req.tags if "tags" in fields_set else None,
        )
        if "attachments" in fields_set and req.attachments is not None:
            task.attachments = req.attachments

        if "bucket" in fields_set and req.bucket and self._completes_recurring(task, req.bucket):
            roll_over(task, date.today(), task.bucket, task.bucket)
        elif "bucket" in fields_set and req.bucket and req.bucket != task.bucket:
            task.move(req.bucket, req.position if req.position is not None else task.position)
        elif "position" in fields_set and req.position is not None:
            task.move(task.bucket, req.position)

        if target_project_id != project_id:
            if not self.project_repo.exists(target_project_id):
                raise EntityNotFoundError(f"Project '{target_project_id}' not found")

            # A file of that name in the target would be overwritten: refuse (names of new tasks are unique in the
            # vault, but a vault from other tools can repeat a name in two projects)
            if self.disk_repo.exists(target_project_id, task_id):
                raise TaskOperationError(f"Project '{target_project_id}' already has a task named '{task_id}'")

            # Update domain entity project_id
            task.project_id = target_project_id

            # 1. Authoritative persist on disk in target project first (prevents data loss if killed mid-operation)
            self.disk_repo.save(task)

            # 2. Move attachments directory to target project
            old_attach_dir = resolve_within(self.disk_repo.get_project_dir(project_id), "attachments", task_id)
            if old_attach_dir.is_dir():
                new_attach_dir = resolve_within(
                    self.disk_repo.get_project_dir(target_project_id), "attachments", task_id
                )
                new_attach_dir.parent.mkdir(parents=True, exist_ok=True)
                if new_attach_dir.exists():
                    shutil.rmtree(new_attach_dir)
                shutil.move(str(old_attach_dir), str(new_attach_dir))

            # 3. Only delete old markdown file from source project after new file is persisted
            self.disk_repo.delete(project_id, task_id)
        else:
            # 1. Authoritative persist on disk
            self.disk_repo.save(task)

        # 2. Synchronous read-model projection
        self.projector.project_task_upsert(task)

        return self._to_response(task)

    def move_task(self, project_id: str, task_id: str, req: TaskMove) -> TaskResponse:
        task = self.disk_repo.get_task(project_id, task_id)

        target_bucket = req.bucket or task.bucket
        target_pos = req.position if req.position is not None else task.position

        # Ensure bucket exists
        known = {b.name for b in self.bucket_repo.get_all(project_id)}
        if target_bucket not in known:
            new_b = Bucket.create(title=target_bucket.capitalize(), name=target_bucket)
            self.bucket_repo.save(project_id, new_b)

        if self._completes_recurring(task, target_bucket):
            roll_over(task, date.today(), task.bucket, task.bucket)
        else:
            task.move(target_bucket, target_pos)

        # 1. Authoritative persist on disk
        self.disk_repo.save(task)

        # 2. Synchronous read-model projection
        self.projector.project_task_upsert(task)

        return self._to_response(task)

    @staticmethod
    def _completes_recurring(task: Task, target_bucket: str) -> bool:
        """Moving a recurring task into Done rolls it over instead (spec/FORMAT.md, "Recurring tasks")."""
        return task.repeat is not None and target_bucket == "done" and task.bucket != "done"

    def delete_task(self, project_id: str, task_id: str) -> None:
        self.disk_repo.delete(project_id, task_id)
        self.projector.project_task_delete(task_id)

    def add_attachment(self, project_id: str, task_id: str, filename: str, content_bytes: bytes) -> TaskResponse:
        task = self.disk_repo.get_task(project_id, task_id)

        # Write attachment file to project attachments folder
        attach_dir = resolve_within(self.disk_repo.get_project_dir(project_id), "attachments", task_id)
        attach_dir.mkdir(parents=True, exist_ok=True)
        file_path = resolve_within(attach_dir, filename)
        file_path.write_bytes(content_bytes)

        task.add_attachment(filename)

        self.disk_repo.save(task)
        self.projector.project_task_upsert(task)

        return self._to_response(task)

    def remove_attachment(self, project_id: str, task_id: str, filename: str) -> TaskResponse:
        task = self.disk_repo.get_task(project_id, task_id)

        attach_path = resolve_within(self.disk_repo.get_project_dir(project_id), "attachments", task_id, filename)
        if attach_path.is_file():
            attach_path.unlink()

        task.remove_attachment(filename)

        self.disk_repo.save(task)
        self.projector.project_task_upsert(task)

        return self._to_response(task)

    def _to_response(self, task: Task) -> TaskResponse:
        return TaskResponse(
            id=str(task.id),
            project_id=task.project_id,
            title=task.title,
            bucket=task.bucket,
            position=float(task.position),
            tags=[t.value for t in task.tags],
            attachments=list(task.attachments),
            body=task.body or "",
            due_date=task.due_date.value,
            planned_date=task.planned_date.value,
            priority=task.priority.value if task.priority != Priority.NONE else None,
            color=task.color,
            repeat=to_repeat_schema(task.repeat),
            reminders=list(task.reminders),
            created_at=task.created_at,
            updated_at=task.updated_at,
        )
