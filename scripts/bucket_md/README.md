# Bucket Markdown Scripts

Utilities for converting a Jotter vault to and from `<project>/<bucket>.md` checklist files for editing in plain text editors (e.g., VS Code).

## Requirements

- Python 3.10+
- `pyyaml`

## Scripts

### 1. Export Jotter vault → `<project>/<bucket>.md`

```bash
python3 scripts/bucket_md/export_to_bucket_md.py /path/to/vault /path/to/output
```

### 2. Archive checked top-level tasks → `<project>/done.md`

Moves top-level `- [x]` tasks (with their indented bodies and nested sub-tasks) into `<project>/done.md`. Nested `- [x]` sub-tasks inside `- [ ]` parents are left untouched.

```bash
python3 scripts/bucket_md/archive_done_tasks.py /path/to/bucket-md-dir
```

### 3. Import `<project>/<bucket>.md` → Jotter vault

```bash
python3 scripts/bucket_md/import_from_bucket_md.py /path/to/bucket-md-dir /path/to/vault
```

## Inline Metadata Syntax

- Priority: `!low`, `!medium`, `!high`, `!urgent`
- Due date: `due:YYYY-MM-DD`
- Planned date: `plan:YYYY-MM-DD` / `plan:YYYY-Www` / `plan:YYYY-MM`
- Repeat: `repeat:<every>-<unit>` (e.g. `repeat:2-weeks`)
- Reminders: `remind:YYYY-MM-DDTHH:mm`
- Tags: `#tag`
