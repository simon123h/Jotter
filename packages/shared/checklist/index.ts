/**
 * The checklists in the notes of a task: Markdown lines like `- [ ] buy milk` (spec/FORMAT.md, "Body").
 *
 * Both apps read, count and tick them with these functions, so that a note shows the same progress on the desktop and on
 * the phone. An item is a list line (`-`, `*`, `+`, `1.` or `1)`, also inside a quote) with `[ ]` or `[x]` after the
 * marker. Lines inside fenced code blocks are text, as they are in the rendered note. Items are numbered from 0 in
 * reading order; that number is what `toggleChecklistItem` and the checkboxes of a rendered note refer to.
 */

export interface ChecklistItem {
  label: string;
  checked: boolean;
  /** Position among all items of the body. */
  index: number;
  /** Indentation in levels of two spaces (a tab counts as two spaces), not yet relative to other items. */
  indent: number;
}

/** quote marks, indentation, list marker, spacing, `[`, the mark, `]`, the rest of the line */
const ITEM = /^((?:\s*>)*)(\s*)([-*+]|\d+[.)])(\s+\[)([ xX])(\])([\s\S]*)$/;
const FENCE = /^\s*(```|~~~)/;

/** Applies `visit` to every line outside fenced code blocks, in order. Lines of the blocks are kept as they are. */
function mapOutsideFences(
  source: string,
  visit: (line: string) => string,
): string {
  let fence: string | null = null;
  return source
    .split("\n")
    .map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (marker && (fence === null || fence === marker)) {
        fence = fence === null ? marker : null;
        return line;
      }
      return fence === null ? visit(line) : line;
    })
    .join("\n");
}

/** The checklist items of a body. */
export function parseChecklist(
  source: string | null | undefined,
): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  if (!source) return items;
  mapOutsideFences(source.replace(/\r\n?/g, "\n"), (line) => {
    const match = ITEM.exec(line);
    if (match) {
      items.push({
        label: match[7]!.trim(),
        checked: match[5] !== " ",
        index: items.length,
        indent: Math.floor(match[2]!.replace(/\t/g, "  ").length / 2),
      });
    }
    return line;
  });
  return items;
}

/** How many checklist items the body holds. */
export function countChecklistItems(source: string): number {
  return parseChecklist(source).length;
}

/** The ticked and total items of a body, or null when there are none. */
export function checklistProgress(
  source: string | null | undefined,
): { checked: number; total: number } | null {
  const items = parseChecklist(source);
  return items.length
    ? {
        checked: items.filter((item) => item.checked).length,
        total: items.length,
      }
    : null;
}

/** Ticks or unticks the `index`th item (`checked` undefined: the other state). The rest of the text stays exactly as it was. */
export function toggleChecklistItem(
  source: string,
  index: number,
  checked?: boolean,
): string {
  let seen = 0;
  return mapOutsideFences(source, (line) => {
    const match = ITEM.exec(line);
    if (!match || seen++ !== index) return line;
    const mark =
      checked === undefined
        ? match[5] === " "
          ? "x"
          : " "
        : checked
          ? "x"
          : " ";
    return `${match[1]}${match[2]}${match[3]}${match[4]}${mark}${match[6]}${match[7]}`;
  });
}

/** Adds an unchecked item at the end of the body, right after the last item when that is where the body ends. */
export function appendChecklistItem(source: string, label: string): string {
  const item = `- [ ] ${label.trim().replace(/\s+/g, " ")}`;
  const body = source.trimEnd();
  if (!body) return `${item}\n`;
  const lastLine = body.slice(body.lastIndexOf("\n") + 1);
  return `${body}${ITEM.test(lastLine) ? "\n" : "\n\n"}${item}\n`;
}

/** Takes every item out of the body: the items with a label, and the body without their lines (and without extra blank lines). */
export function extractChecklistItems(source: string | null | undefined): {
  items: Array<{ title: string; checked: boolean }>;
  cleanedBody: string;
} {
  if (!source) return { items: [], cleanedBody: "" };
  const items: Array<{ title: string; checked: boolean }> = [];
  const kept: string[] = [];
  let fence: string | null = null;
  for (const line of source.split("\n")) {
    const marker = FENCE.exec(line)?.[1];
    if (marker && (fence === null || fence === marker)) {
      fence = fence === null ? marker : null;
      kept.push(line);
      continue;
    }
    const match = fence === null ? ITEM.exec(line) : null;
    if (!match) {
      kept.push(line);
      continue;
    }
    const title = match[7]!.trim();
    if (title) items.push({ title, checked: match[5] !== " " });
  }
  return {
    items,
    cleanedBody: kept
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  };
}

export interface ListEnterEdit {
  from: number;
  to: number;
  insert: string;
  cursor: number;
}

const TASK_LINE = /^([ \t]*)([-*+])[ \t]+\[[ xX]\]([ \t]+)(.*)$/;
const BULLET_LINE = /^([ \t]*)([-*+])([ \t]+)(.*)$/;
const ORDERED_LINE = /^([ \t]*)(\d+)([.)])([ \t]+)(.*)$/;

/**
 * Computes the edit for pressing Enter inside a Markdown list line in a plain `<textarea>`.
 * Continues task (`- [ ] `, `- [x] ` → `- [ ] `), bullet (`- `, `* `, `+ `), and ordered (`1. ` → `2. `) lists
 * preserving indentation. Pressing Enter on an empty list marker removes it to end the list.
 * Returns `null` when native Enter behavior should run (non-list line, text selection, or inside a code fence).
 */
export function continueListOnEnter(text: string, selectionStart: number, selectionEnd = selectionStart): ListEnterEdit | null {
  if (selectionStart !== selectionEnd) return null;

  const lineStart = text.lastIndexOf("\n", selectionStart - 1) + 1;
  const rawLineEnd = text.indexOf("\n", selectionStart);
  const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;

  // Skip lines inside a fenced code block
  let fence: string | null = null;
  for (const prevLine of text.slice(0, lineStart).split("\n")) {
    const marker = FENCE.exec(prevLine)?.[1];
    if (marker && (fence === null || fence === marker)) fence = fence === null ? marker : null;
  }
  if (fence !== null) return null;

  const beforeCursor = text.slice(lineStart, selectionStart);
  const afterCursor = text.slice(selectionStart, lineEnd);

  const task = TASK_LINE.exec(beforeCursor);
  if (task) {
    const [, indent, bullet, sep, content] = task;
    if (!content!.trim() && !afterCursor.trim()) {
      return { from: lineStart, to: lineEnd, insert: "", cursor: lineStart };
    }
    const insert = `\n${indent}${bullet} [ ]${sep!.slice(0, 1) || " "}`;
    return { from: selectionStart, to: selectionStart, insert, cursor: selectionStart + insert.length };
  }

  const bullet = BULLET_LINE.exec(beforeCursor);
  if (bullet) {
    const [, indent, marker, sep, content] = bullet;
    if (!content!.trim() && !afterCursor.trim()) {
      return { from: lineStart, to: lineEnd, insert: "", cursor: lineStart };
    }
    const insert = `\n${indent}${marker}${sep}`;
    return { from: selectionStart, to: selectionStart, insert, cursor: selectionStart + insert.length };
  }

  const ordered = ORDERED_LINE.exec(beforeCursor);
  if (ordered) {
    const [, indent, num, punct, sep, content] = ordered;
    if (!content!.trim() && !afterCursor.trim()) {
      return { from: lineStart, to: lineEnd, insert: "", cursor: lineStart };
    }
    const insert = `\n${indent}${Number(num) + 1}${punct}${sep}`;
    return { from: selectionStart, to: selectionStart, insert, cursor: selectionStart + insert.length };
  }

  return null;
}
