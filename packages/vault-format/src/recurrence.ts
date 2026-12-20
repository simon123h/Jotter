import { WEEKDAYS, type RepeatRule, type Task, type Weekday } from "./types";

/**
 * Rolling a recurring task over when it is completed (spec/FORMAT.md, "Recurring tasks").
 * Pure: the result depends on the task and `today` only, so two devices that complete the same task on the same
 * day write the same dates. Days are `YYYY-MM-DD` strings, calculated in UTC so that no time zone shifts them.
 */

const DAY_MS = 86_400_000;

const parseDay = (day: string) => new Date(`${day}T00:00:00Z`);
const formatDay = (date: Date) => date.toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) =>
  Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);

/** `day` plus `steps` times `every` units. A month or year step clamps to the end of a shorter month. */
export function addUnits(
  day: string,
  every: number,
  unit: RepeatRule["unit"],
  steps = 1,
): string {
  const n = every * steps;
  const date = parseDay(day);
  if (unit === "day" || unit === "week")
    return formatDay(
      new Date(date.getTime() + n * (unit === "week" ? 7 : 1) * DAY_MS),
    );
  const months =
    date.getUTCFullYear() * 12 +
    date.getUTCMonth() +
    (unit === "year" ? n * 12 : n);
  const year = Math.floor(months / 12);
  const month = months % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return formatDay(
    new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay))),
  );
}

/** ISO weekday index (0 = Mon .. 6 = Sun) for a YYYY-MM-DD string. */
function isoWeekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return (utcDay + 6) % 7;
}

function nextWeekday(anchor: string, every: number, weekdays: Weekday[]): string {
  const indices = weekdays.map((d) => WEEKDAYS.indexOf(d));
  const current = isoWeekday(anchor);
  for (const idx of indices) {
    if (idx > current) {
      return addUnits(anchor, idx - current, "day");
    }
  }
  const weekStart = addUnits(anchor, -current, "day");
  const targetWeek = addUnits(weekStart, every, "week");
  return addUnits(targetWeek, indices[0], "day");
}

/** The day the task comes back: from the completion day, or from the due day on the rhythm, never before today. */
export function nextOccurrence(
  rule: RepeatRule,
  due: string | undefined,
  today: string,
): string {
  if (rule.unit === "week" && rule.weekdays && rule.weekdays.length > 0) {
    if (rule.from === "due" && due) {
      let candidate = nextWeekday(due, rule.every, rule.weekdays);
      while (candidate < today) {
        candidate = nextWeekday(candidate, rule.every, rule.weekdays);
      }
      return candidate;
    }
    return nextWeekday(today, rule.every, rule.weekdays);
  }
  if (rule.from === "due" && due) {
    let steps = 1;
    while (addUnits(due, rule.every, rule.unit, steps) < today) steps++;
    return addUnits(due, rule.every, rule.unit, steps);
  }
  return addUnits(today, rule.every, rule.unit);
}

/** The task as it is after its completion: it comes back on the next day, planned for a day again. */
export function rollOver(
  task: Task,
  today: string,
  defaultBucket: string,
  previousBucket?: string | null,
): Task {
  if (!task.repeat) return task;
  const following = nextOccurrence(task.repeat, task.due_date, today);

  const reminders = task.reminders ?? [];
  const plannedDay = task.planned_date && /^\d{4}-\d{2}-\d{2}$/.test(task.planned_date) ? task.planned_date : undefined;
  const anchor = task.due_date ?? reminders[0]?.slice(0, 10) ?? plannedDay ?? today; // reminders are sorted
  const shift = daysBetween(anchor, following);

  const rolled: Task = {
    ...task,
    bucket: previousBucket || defaultBucket,
    reminders: reminders.map(
      (r) => `${addUnits(r.slice(0, 10), shift, "day")}T${r.slice(11, 16)}`,
    ),
    body: task.body.replace(/^(\s*[-*+] \[)[xX](\])/gm, "$1 $2"),
    updated_at: new Date().toISOString(),
  };
  if (task.due_date) rolled.due_date = following;
  // By decision (ADR 0024), not an oversight: the task reappears when its planned day comes, so it must have one. A planned
  // day keeps its distance to the due date; a week, a month or no plan becomes `following`.
  rolled.planned_date = plannedDay ? addUnits(plannedDay, shift, "day") : following;
  return rolled;
}
