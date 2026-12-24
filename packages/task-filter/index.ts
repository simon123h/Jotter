/**
 * The task search of Jotter: the query language of the search field, and the matching of tasks against it.
 *
 *   tag:ui+bug prio:high due:before:2026-12-31 "fix leak"
 *
 * `parseQuery` turns a query into a `TaskFilter`, `stringifyQuery` goes back, and `filterTasks` keeps the tasks that
 * match. The Python backend answers the same filters from its SQLite index; the fixtures in spec/fixtures/search are
 * run against both, so that they agree.
 */

import { plannedSpan, plannedStart } from "./planned";

export * from "./planned";
export * from "./views";

/** What a query asks for. Lists are comma-separated strings, as the HTTP API takes them. */
export interface TaskFilter {
  bucket?: string;
  buckets?: string;
  tag?: string;
  tags?: string;
  tag_mode?: "any" | "all";
  exclude_bucket?: string;
  exclude_buckets?: string;
  /** low, medium, high, urgent, or none for tasks without a priority. */
  priorities?: string;
  search?: string;
  due_before?: string; // YYYY-MM-DD
  due_after?: string;
  planned_date?: string;
  /** The planned start (a week or month starts on its first day) lies on or before / on or after this day. */
  planned_before?: string;
  planned_after?: string;
  has_due_date?: boolean | null;
  created_before?: string;
  created_after?: string;
  updated_before?: string;
  updated_after?: string;
  /** A project id or title. Matching one task cannot tell: the caller narrows the tasks to it. */
  project?: string;
  /** How the result is ordered: `created`, `updated`, `due`, `planned`, `priority` or `title`; a leading `-` reverses it. */
  sort?: string;
  /** How the result is laid out: by planned time, by tag or by column. It does not change which tasks match. */
  group?: "planned" | "tag" | "bucket";
}

/** The parts of a task that a filter looks at. */
export interface FilterableTask {
  title: string;
  body?: string | null;
  bucket: string;
  tags: string[];
  priority?: string | null;
  due_date?: string | null;
  planned_date?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

// ---------- tags ----------

/**
 * The tags in a text or a list: tags are separated by commas, semicolons, bars, line breaks or spaces (a tag has no space,
 * spec/FORMAT.md). They lose a leading #, are lower-cased, and each one appears once, in the order it came.
 */
export function parseTags(
  input: string | readonly string[] | null | undefined,
): string[] {
  if (!input) return [];
  const parts = typeof input === "string" ? [input] : input;
  const tags = parts
    .flatMap((part) => String(part).split(/[,;|\s]+/))
    .map((tag) => tag.replace(/^#+/, "").toLowerCase())
    .filter(Boolean);
  return [...new Set(tags)];
}

// ---------- the query language ----------

const quoted = (value: string) => (value.includes(" ") ? `"${value}"` : value);

/** `before:2026-12-31` or `after:-7d` (in any case) as its kind and its day. */
function boundary(raw: string): ["before" | "after", string] | null {
  const match = /^(before|after):(.*)$/i.exec(raw);
  return match
    ? [match[1].toLowerCase() as "before" | "after", match[2]]
    : null;
}

const SORT_KEYS = [
  "created",
  "updated",
  "due",
  "planned",
  "priority",
  "title",
] as const;
type SortKey = (typeof SORT_KEYS)[number];

/** A sort is a key, with one `-` in front to reverse it. */
export const isSortKey = (sort: string) =>
  (SORT_KEYS as readonly string[]).includes(
    sort.startsWith("-") ? sort.slice(1) : sort,
  );

const GROUPS = ["planned", "tag", "bucket"] as const;

/** The grouping a text names, or undefined when it is none. */
export const toGroup = (text: string | undefined): TaskFilter["group"] =>
  GROUPS.find((group) => group === (text ?? "").toLowerCase());

/** The sort a text names (lower case), or undefined when it is none. */
export const toSort = (text: string | undefined): string | undefined => {
  const sort = (text ?? "").toLowerCase();
  return isSortKey(sort) ? sort : undefined;
};

/**
 * Supports:
 * - tag:ui,bug (any of them) or tag:ui+bug (all of them), also `tags:`
 * - #ui for a tag; several (#ui #bug) need all of them. Only a token that starts with # counts, so issue#12 stays a word
 * - bucket:todo or buckets:todo,review
 * - priority:high or prio:high,urgent (`none` for tasks without one)
 * - project:work or proj:work
 * - planned:today, planned:2026-W43, planned:2026-10 (the tasks planned in that day, week or month; thisWeek and the
 *   like stand for the current one), planned:none
 * - due:has, due:none, due:before:YYYY-MM-DD, due:after:YYYY-MM-DD; created: and updated: take before: and after:
 * - planned:before:2026-12-31, planned:after:today (the planned start, a week or month starts on its first day)
 * - a day can be relative to today: -7d, +2w (days or weeks, the sign is required), e.g. created:after:-7d; also today
 *   and tomorrow
 * - sort:created, sort:-due (a leading - reverses it): created, updated, due, planned, priority, title; tasks without
 *   the value come last
 * - group:planned, group:tag or group:bucket lays the result out by planned time, by tag or by column
 * - words and "quoted phrases" for the full-text search
 * Values with spaces go in quotes (bucket:"in progress").
 */
export function parseQuery(query: string): TaskFilter {
  const filter: TaskFilter = {};
  const searchTerms: string[] = [];

  // Linear tokenizer for: key:"quoted value", key:value, #tag, "quoted text" or a plain word
  interface QueryToken {
    key?: string;
    quotedVal?: string;
    unquotedVal?: string;
    hashTag?: string;
    quotedText?: string;
    unquotedText?: string;
  }
  const isWordChar = (ch: string) =>
    (ch >= "a" && ch <= "z") ||
    (ch >= "A" && ch <= "Z") ||
    (ch >= "0" && ch <= "9") ||
    ch === "_";
  const isSpace = (ch: string) => /\s/.test(ch);
  const tokens: QueryToken[] = [];
  let pos = 0;
  while (pos < query.length) {
    while (pos < query.length && isSpace(query[pos])) pos++;
    if (pos >= query.length) break;

    if (
      query[pos] === "#" &&
      pos + 1 < query.length &&
      !isSpace(query[pos + 1])
    ) {
      let end = pos + 1;
      while (end < query.length && !isSpace(query[end])) end++;
      tokens.push({ hashTag: query.slice(pos + 1, end) });
      pos = end;
      continue;
    }

    // Try key:value (where key matches -?\w+)
    let keyEnd = query[pos] === "-" ? pos + 1 : pos;
    const keyStart = keyEnd;
    while (keyEnd < query.length && isWordChar(query[keyEnd])) keyEnd++;
    if (
      keyEnd > keyStart &&
      query[keyEnd] === ":" &&
      keyEnd + 1 < query.length &&
      !isSpace(query[keyEnd + 1])
    ) {
      const tokenKey = query.slice(pos, keyEnd);
      const valStart = keyEnd + 1;
      if (query[valStart] === '"') {
        const closeQuote = query.indexOf('"', valStart + 1);
        if (closeQuote > valStart + 1) {
          tokens.push({
            key: tokenKey,
            quotedVal: query.slice(valStart + 1, closeQuote),
          });
          pos = closeQuote + 1;
          continue;
        }
      }
      let end = valStart;
      while (end < query.length && !isSpace(query[end])) end++;
      tokens.push({ key: tokenKey, unquotedVal: query.slice(valStart, end) });
      pos = end;
      continue;
    }

    if (query[pos] === '"') {
      const closeQuote = query.indexOf('"', pos + 1);
      if (closeQuote > pos + 1) {
        tokens.push({ quotedText: query.slice(pos + 1, closeQuote) });
        pos = closeQuote + 1;
        continue;
      }
    }

    let end = pos;
    while (end < query.length && !isSpace(query[end])) end++;
    tokens.push({ unquotedText: query.slice(pos, end) });
    pos = end;
  }

  let afterHashTag = false;

  for (const token of tokens) {
    const { key, quotedVal, unquotedVal, hashTag, quotedText, unquotedText } =
      token;

    if (hashTag) {
      // the tags of a run of #tokens add up; a tag: token before it is replaced
      const previous = afterHashTag && filter.tags ? `${filter.tags},` : "";
      filter.tags = previous + hashTag;
      filter.tag_mode = previous ? "all" : "any";
      afterHashTag = true;
      continue;
    }
    afterHashTag = false;

    if (key) {
      const rawValue = (
        quotedVal !== undefined ? quotedVal : unquotedVal || ""
      ).trim();
      const lowerKey = key.toLowerCase();

      if (lowerKey === "tag" || lowerKey === "tags") {
        const all = rawValue.includes("+");
        filter.tags = rawValue
          .split(all ? "+" : ",")
          .map((t) => t.trim())
          .filter(Boolean)
          .join(",");
        filter.tag_mode = all ? "all" : "any";
      } else if (lowerKey === "bucket" || lowerKey === "buckets") {
        filter.buckets = rawValue;
      } else if (
        lowerKey === "priority" ||
        lowerKey === "priorities" ||
        lowerKey === "prio"
      ) {
        filter.priorities = rawValue;
      } else if (lowerKey === "project" || lowerKey === "proj") {
        filter.project = rawValue;
      } else if (lowerKey === "planned") {
        const range = boundary(rawValue);
        if (range?.[0] === "before") filter.planned_before = range[1];
        else if (range?.[0] === "after") filter.planned_after = range[1];
        else filter.planned_date = rawValue;
      } else if (lowerKey === "group") {
        const group = toGroup(rawValue);
        if (group) filter.group = group;
      } else if (lowerKey === "sort") {
        const sort = toSort(rawValue);
        if (sort) filter.sort = sort;
      } else if (lowerKey === "due") {
        const lowerVal = rawValue.toLowerCase();
        if (lowerVal === "has") filter.has_due_date = true;
        else if (lowerVal === "none") filter.has_due_date = false;
        else {
          const range = boundary(rawValue);
          if (range?.[0] === "before") filter.due_before = range[1];
          else if (range?.[0] === "after") filter.due_after = range[1];
        }
      } else if (lowerKey === "created") {
        const range = boundary(rawValue);
        if (range?.[0] === "before") filter.created_before = range[1];
        else if (range?.[0] === "after") filter.created_after = range[1];
      } else if (lowerKey === "updated") {
        const range = boundary(rawValue);
        if (range?.[0] === "before") filter.updated_before = range[1];
        else if (range?.[0] === "after") filter.updated_after = range[1];
      }
    } else {
      const text = (
        quotedText !== undefined ? quotedText : unquotedText || ""
      ).trim();
      if (text) searchTerms.push(text);
    }
  }

  if (searchTerms.length > 0) filter.search = searchTerms.join(" ");
  return filter;
}

/** The query that parses back to the same filter. */
export function stringifyQuery(filter: TaskFilter): string {
  const parts: string[] = [];

  if (filter.buckets)
    parts.push(
      `${filter.buckets.includes(",") ? "buckets" : "bucket"}:${quoted(filter.buckets)}`,
    );
  if (filter.priorities) parts.push(`priority:${quoted(filter.priorities)}`);
  if (filter.project) parts.push(`project:${quoted(filter.project)}`);
  if (filter.tags)
    parts.push(
      `tags:${quoted(filter.tags.split(",").join(filter.tag_mode === "all" ? "+" : ","))}`,
    );
  if (filter.planned_date) parts.push(`planned:${quoted(filter.planned_date)}`);
  if (filter.planned_before)
    parts.push(`planned:before:${filter.planned_before}`);
  if (filter.planned_after) parts.push(`planned:after:${filter.planned_after}`);
  if (filter.has_due_date !== undefined && filter.has_due_date !== null)
    parts.push(`due:${filter.has_due_date ? "has" : "none"}`);
  if (filter.due_before) parts.push(`due:before:${filter.due_before}`);
  if (filter.due_after) parts.push(`due:after:${filter.due_after}`);
  if (filter.created_before)
    parts.push(`created:before:${filter.created_before}`);
  if (filter.created_after) parts.push(`created:after:${filter.created_after}`);
  if (filter.updated_before)
    parts.push(`updated:before:${filter.updated_before}`);
  if (filter.updated_after) parts.push(`updated:after:${filter.updated_after}`);
  if (filter.sort) parts.push(`sort:${filter.sort}`);
  if (filter.group) parts.push(`group:${filter.group}`);
  if (filter.search) parts.push(filter.search);

  return parts.join(" ");
}

/** Whether the query asks for anything: a filter of only empty fields does not, and neither does one that only sorts or groups. */
export function isEmptyFilter(filter: TaskFilter): boolean {
  return !Object.entries(filter).some(([key, value]) =>
    key === "tag_mode" || key === "sort" || key === "group"
      ? false
      : value !== undefined && value !== null && value !== "",
  );
}

// ---------- matching ----------

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

/** A day as YYYY-MM-DD in the local calendar, `offset` days from today. */
export function isoDay(offset = 0, now: Date = new Date()): string {
  const day = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offset,
  );
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Today as YYYY-MM-DD in the local calendar. */
export function today(now: Date = new Date()): string {
  return isoDay(0, now);
}

/** The words of a text, lower case: letters and digits, the rest separates. */
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** A day relative to today (-7d, +2w, today, tomorrow) as YYYY-MM-DD, counted from `day`. Anything else is a day as written. */
function resolveDay(value: string, day: string): string {
  const word = value.toLowerCase();
  if (word === "today") return day;
  if (word === "tomorrow") return resolveDay("+1d", day);
  const match = /^([+-])(\d+)([dw])$/i.exec(value);
  if (!match) return value;
  const days =
    Number(match[2]) *
    (match[3].toLowerCase() === "w" ? 7 : 1) *
    (match[1] === "-" ? -1 : 1);
  const [year, month, date] = day.split("-").map(Number);
  return isoDay(days, new Date(year, month - 1, date));
}

/** A date alone covers its whole day when compared with a timestamp. */
const endOfDay = (date: string) =>
  date.length === 10 ? `${date}T23:59:59.999999` : date;
const startOfDay = (date: string) =>
  date.length === 10 ? `${date}T00:00:00` : date;

/**
 * Whether a task matches. `day` is today: it resolves relative days and planned keywords.
 */
export function matchesFilter(
  task: FilterableTask,
  filter: TaskFilter,
  day: string = today(),
): boolean {
  const bucket = task.bucket.toLowerCase();

  const buckets = list(filter.buckets);
  if (filter.bucket) {
    if (bucket !== filter.bucket.toLowerCase()) return false;
  } else if (buckets.length && !buckets.includes(bucket)) return false;
  if (filter.exclude_bucket && bucket === filter.exclude_bucket.toLowerCase())
    return false;
  if (list(filter.exclude_buckets).includes(bucket)) return false;

  const wanted = filter.tags
    ? list(filter.tags)
    : filter.tag
      ? [filter.tag.toLowerCase()]
      : [];
  if (wanted.length) {
    const has = new Set(task.tags.map((t) => t.toLowerCase()));
    if (
      filter.tag_mode === "all"
        ? !wanted.every((t) => has.has(t))
        : !wanted.some((t) => has.has(t))
    )
      return false;
  }

  const priorities = list(filter.priorities);
  if (priorities.length) {
    const own = (task.priority ?? "").toLowerCase();
    if (!(own ? priorities.includes(own) : priorities.includes("none")))
      return false;
  }

  const resolve = (value: string | undefined) =>
    value ? resolveDay(value, day) : value;
  const dueBefore = resolve(filter.due_before);
  const dueAfter = resolve(filter.due_after);
  const createdBefore = resolve(filter.created_before);
  const createdAfter = resolve(filter.created_after);
  const updatedBefore = resolve(filter.updated_before);
  const updatedAfter = resolve(filter.updated_after);
  const plannedBefore = resolve(filter.planned_before);
  const plannedAfter = resolve(filter.planned_after);

  const due = task.due_date || "";
  if (filter.has_due_date === true && !due) return false;
  if (filter.has_due_date === false && due) return false;
  if (dueBefore && !(due && due <= dueBefore)) return false;
  if (dueAfter && !(due && due >= dueAfter)) return false;
  if (filter.planned_date) {
    const start = task.planned_date ? plannedStart(task.planned_date) : null;
    // `none` finds the tasks that are not planned
    if (filter.planned_date.toLowerCase() === "none") {
      if (start) return false;
    } else {
      // A day, week or month finds the tasks planned in it: those that start in its span
      const span = plannedSpan(filter.planned_date, day);
      if (!span || !start || start < span[0] || start > span[1]) return false;
    }
  }

  if (plannedBefore || plannedAfter) {
    const start = task.planned_date ? plannedStart(task.planned_date) : null;
    if (plannedBefore && !(start && start <= plannedBefore)) return false;
    if (plannedAfter && !(start && start >= plannedAfter)) return false;
  }

  const created = task.created_at ?? "";
  const updated = task.updated_at ?? "";
  if (createdBefore && !(created <= endOfDay(createdBefore))) return false;
  if (createdAfter && !(created >= startOfDay(createdAfter))) return false;
  if (updatedBefore && !(updated <= endOfDay(updatedBefore))) return false;
  if (updatedAfter && !(updated >= startOfDay(updatedAfter))) return false;

  if (filter.search) {
    const terms = words(filter.search);
    if (terms.length) {
      const text = words(
        `${task.title} ${task.body ?? ""} ${task.tags.join(" ")}`,
      );
      // Every word typed starts some word of the task, so "sat" finds "saturation" while it is being typed
      if (!terms.every((term) => text.some((word) => word.startsWith(term))))
        return false;
    }
  }
  return true;
}

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** The title as `sort:title` compares it: no symbols or emojis in front, no accents, lower case (spec/README.md, Search fixtures). */
const titleKey = (title: string) =>
  title
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** Strings by code point, not by UTF-16 unit, as Python compares them. */
function compareCodePoints(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d) return d < 0 ? -1 : 1;
  }
  return x.length === y.length ? 0 : x.length < y.length ? -1 : 1;
}

/** What a task is sorted by; null when it has no value, which puts it last in either direction. */
function sortValue(task: FilterableTask, key: SortKey): string | number | null {
  switch (key) {
    case "created":
      return task.created_at || null;
    case "updated":
      return task.updated_at || null;
    case "due":
      return task.due_date || null;
    case "planned":
      return (task.planned_date && plannedStart(task.planned_date)) || null;
    case "priority":
      return PRIORITY_RANK[(task.priority ?? "").toLowerCase()] ?? null;
    case "title":
      return titleKey(task.title);
  }
}

/** The tasks in the order a `sort` asks for (see TaskFilter.sort); equal ones keep theirs. A sort that is none leaves it. */
export function sortTasks<T extends FilterableTask>(
  tasks: T[],
  sort: string | undefined,
): T[] {
  const normalized = toSort(sort);
  if (!normalized) return tasks;
  const key = normalized.replace(/^-/, "") as SortKey;
  const sign = normalized.startsWith("-") ? -1 : 1;
  const values = new Map(tasks.map((task) => [task, sortValue(task, key)]));
  return [...tasks].sort((a, b) => {
    const x = values.get(a)!;
    const y = values.get(b)!;
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === "number" || typeof y === "number")
      return sign * ((x as number) - (y as number));
    return (
      sign *
      (key === "title"
        ? compareCodePoints(x as string, y as string)
        : x < y
          ? -1
          : x > y
            ? 1
            : 0)
    );
  });
}

/** The tasks that match, in their order (or the one the filter's `sort` asks for). */
export function filterTasks<T extends FilterableTask>(
  tasks: T[],
  filter: TaskFilter,
  day: string = today(),
): T[] {
  return sortTasks(
    isEmptyFilter(filter)
      ? tasks
      : tasks.filter((task) => matchesFilter(task, filter, day)),
    filter.sort,
  );
}

/** A title without its emojis, for a window or tab title, where they are noise. */
export function withoutEmoji(title: string): string {
  return title
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}‍️⃣]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** How titles sort: emojis, symbols and punctuation in front of a title do not count, case and accents hardly. */
export function compareTitles(a: string, b: string): number {
  const key = (title: string) => title.replace(/^[^\p{L}\p{N}]+/u, "");
  return (
    key(a).localeCompare(key(b), undefined, { sensitivity: "base" }) ||
    a.localeCompare(b)
  );
}
