# @jotter/shared

Zero-dependency TypeScript and CSS modules shared by `apps/web/` and `apps/mobile/`.
Imported via `@jotter/shared/<module>` (resolved by each app's Vite and TypeScript aliases).

- `checklist/`: checklist parsing and toggling in task notes
- `links/`: extracting web addresses and domains from tasks
- `task-filter/`: search query language, task matching, local-day helpers, planned-date helpers, and saved-view helpers (conformance fixtures in `spec/fixtures/search/` also run against Python)
- `themes/`: colour theme registry and CSS variables (`themes.css`)
- `title-parser/`: smart title input parser

`packages/vault-format/` stays separate because it has a runtime dependency (`yaml`), its own test suite, and implements `spec/FORMAT.md` for `apps/mobile/`.
