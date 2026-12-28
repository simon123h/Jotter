# Vault format spec and conformance fixtures

- [`FORMAT.md`](FORMAT.md): the vault format every Jotter implementation follows.
- [`fixtures/`](fixtures): sample files and the expected result of reading them.

## Fixtures

```
fixtures/tasks/<case>.md        a task file
fixtures/tasks/<case>.json      { description, context, expected }
fixtures/projects/<case>.md     an index.md manifest
fixtures/projects/<case>.json   { description, context, expected }
```

`context` holds what the parser needs besides the file content (`file_stem` and `default_project_id` for tasks,
`dir_name` for projects). `expected` is the normalized result. Timestamps (`created_at`, `updated_at`) are only
compared when `expected` contains them, because they default to "now". The same goes for `repeat` and `reminders`, which
older fixtures do not mention.

Each implementation must pass two checks per case:

1. **Read**: parsing the `.md` file gives `expected`.
2. **Round trip**: writing that result back out and parsing it again still gives `expected`. This is what
   protects unknown frontmatter keys.

### Slug fixtures

`fixtures/filenames/slug.json` lists titles and the file name (without a suffix) a writer gives a new task, and the
reserved names that always get a suffix (`FORMAT.md`, *File names of new tasks*). The random suffix itself is not
compared.

## Runners

| Implementation | Runner | Command |
| :-- | :-- | :-- |
| Python backend | `tests/test_format_conformance.py` | `pytest tests/test_format_conformance.py` |
| TypeScript parser (mobile) | `packages/vault-format/src/formatConformance.spec.ts` | `npm --prefix packages/vault-format test` |
| Slugs, Python | `tests/test_task_names.py` | `pytest tests/test_task_names.py` |
| Slugs, TypeScript | `packages/vault-format/src/taskName.spec.ts` | `npm --prefix packages/vault-format test` |

A new implementation only needs a small runner that loads these files and compares the same normalized view.

## Adding a case

1. Write the `.md` file the way another tool or an older version might produce it.
2. Write the `.json` file with the result the spec asks for. Do not copy the output of an implementation, check
   `FORMAT.md` instead. If the spec is silent, decide, and add the rule to `FORMAT.md` in the same change.
3. Run all runners. A failure in one implementation is a bug to fix, or an entry in that runner's
   `KNOWN_DIVERGENCES` with a reason until it is fixed.

## Search fixtures

`fixtures/search/` holds the cases of the task search: `parse.json` (a query and the filter it gives), `match.json` (tasks,
and for each filter the ids it must find) and `sort.json` (the order of `sort:title`). The query language and the matching live in `packages/shared/task-filter`; the
Python backend answers the same filters from SQLite.

`sort:` takes one key (`created`, `updated`, `due`, `planned`, `priority`, `title`), in any case, with at most one `-` in
front to reverse it; `--due` and unknown keys are no sort. Tasks without the value come last in either direction, and equal
ones keep their order. `sort:title` compares a *key*: the title without the symbols and emojis in front of it, without
accents (NFKD, marks removed) and in lower case, **by code point** (not by locale, which the two implementations do not
share). `priority` puts the most urgent first.

| Implementation | Runner |
| :-- | :-- |
| Python backend | `tests/test_search_conformance.py` |
| TypeScript (`packages/shared/task-filter`) | `apps/web/src/utils/__tests__/taskFilter.spec.ts` |

## Recurrence fixtures

`fixtures/repeat/roll.json` holds the worked cases of rolling a recurring task over when it is completed
(`FORMAT.md`, *Recurring tasks*): for each case the `today` of the completion, the fields of the task that the
roll reads, and the fields it must end up with.

| Implementation | Runner |
| :-- | :-- |
| Python backend | `tests/test_recurrence.py` |
| TypeScript parser (mobile) | `packages/vault-format/src/recurrence.spec.ts` |
