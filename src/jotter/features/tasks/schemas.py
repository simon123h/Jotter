"""Pydantic schemas and DTOs for Tasks."""

from dataclasses import dataclass
from typing import Any, Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_serializer

from jotter.features.tasks.domain import RepeatRule


class RepeatRuleSchema(BaseModel):
    """How a task comes back after it is completed (spec/FORMAT.md, "Recurring tasks")."""

    model_config = ConfigDict(populate_by_name=True)

    every: int = Field(ge=1)
    unit: Literal["day", "week", "month", "year"]
    from_: Literal["completion", "due"] = Field(default="completion", alias="from")
    weekdays: list[Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]] | None = None

    @model_serializer(mode="plain")
    def _serialize(self) -> dict[str, Any]:
        out: dict[str, Any] = {"every": self.every, "unit": self.unit, "from": self.from_}
        if self.weekdays:
            out["weekdays"] = self.weekdays
        return out


def to_repeat_schema(rule: RepeatRule | None) -> RepeatRuleSchema | None:
    if not rule:
        return None
    data: dict[str, Any] = {"every": rule.every, "unit": rule.unit, "from": rule.from_}
    if rule.weekdays:
        data["weekdays"] = list(rule.weekdays)
    return RepeatRuleSchema.model_validate(data)


class ReminderResponse(BaseModel):
    """A reminder that has not come yet, with what a notification shows."""

    project_id: str
    project_title: str
    task_id: str
    title: str
    at: str  # local date-time, YYYY-MM-DDTHH:mm


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str
    bucket: str = "todo"
    tags: list[str] = []
    body: str = ""
    due_date: str | None = None
    planned_date: str | None = None
    priority: str | None = None
    color: str | None = None
    repeat: RepeatRuleSchema | None = None
    reminders: list[str] = []
    position: float | None = None

    @field_validator("tags", mode="before")
    @classmethod
    def validate_tags(cls, v: Any) -> Any:
        if v is None:
            return []
        return v


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    project_id: str | None = None
    title: str | None = None
    bucket: str | None = None
    position: float | None = None
    tags: list[str] | None = None
    attachments: list[str] | None = None
    body: str | None = None
    expected_body_hash: str | None = None
    due_date: str | None = None
    planned_date: str | None = None
    priority: str | None = None
    color: str | None = None
    repeat: RepeatRuleSchema | None = None
    reminders: list[str] | None = None


class TaskMove(BaseModel):
    model_config = ConfigDict(extra="ignore")

    bucket: str
    position: float | None = None


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: str
    project_id: str
    title: str
    bucket: str
    position: float
    tags: list[str] = []
    attachments: list[str] = []
    body: str = ""
    due_date: str | None = None
    planned_date: str | None = None
    priority: str | None = None
    color: str | None = None
    repeat: RepeatRuleSchema | None = None
    reminders: list[str] = []
    created_at: str
    updated_at: str


class TaskFrontmatter(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    project_id: str
    title: str
    bucket: str
    position: float
    tags: list[str] = []
    attachments: list[str] = []
    due_date: str | None = None
    planned_date: str | None = None
    priority: str | None = None
    color: str | None = None
    created_at: str
    updated_at: str


class TaskFilters(TypedDict, total=False):
    """Optional task filters (everything in TaskFilterParams except the project)."""

    bucket: str | None
    buckets: list[str] | None
    tag: str | None
    tags: list[str] | None
    tag_mode: str
    exclude_bucket: str | None
    exclude_buckets: list[str] | None
    priorities: list[str] | None
    search: str | None
    due_before: str | None
    due_after: str | None
    planned_date: str | None
    has_due_date: bool | None
    created_before: str | None
    created_after: str | None
    updated_before: str | None
    updated_after: str | None


@dataclass
class TaskFilterParams:
    """Parsed query parameters for task listing and filtering."""

    project_id: str | None = None
    bucket: str | None = None
    buckets: list[str] | None = None
    tag: str | None = None
    tags: list[str] | None = None
    tag_mode: str = "any"
    exclude_bucket: str | None = None
    exclude_buckets: list[str] | None = None
    priorities: list[str] | None = None
    search: str | None = None
    due_before: str | None = None
    due_after: str | None = None
    planned_date: str | None = None
    planned_before: str | None = None
    planned_after: str | None = None
    has_due_date: bool | None = None
    created_before: str | None = None
    created_after: str | None = None
    updated_before: str | None = None
    updated_after: str | None = None
    include_archived: bool = False
    sort: str | None = None
