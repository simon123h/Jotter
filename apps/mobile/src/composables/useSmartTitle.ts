import { computed, ref, type Ref } from 'vue';
import type { RepeatRule } from '@jotter/vault-format';
import { parseTitleState, getKeywordMatches } from '@jotter/shared/title-parser';
import { locale, t, type MessageKey } from '@/i18n';
import { plannedLabel } from '@/planned';
import { dueInfo } from '@/dates';
import { repeatLabel } from '@/repeat';

/** One thing found in a title: a date, a repeat rule, a priority, a tag or a column. */
export interface Hint {
  id: string;
  kind: 'date' | 'repeat' | 'priority' | 'tag' | 'column';
  label: string;
  /** What the user typed, so that it can be told to stay plain text. */
  keyword: string;
}

export interface Resolved {
  /** The title without what was found in it. */
  title: string;
  bucket: string | null;
  tags: string[];
  due_date: string | null;
  planned_date: string | null;
  priority: string | null;
  repeat: RepeatRule | null;
  /** Anything was found. */
  found: boolean;
}

/**
 * Reads dates (`tomorrow`, `fri`), repeat rules (`every month`), priorities (`p1`), tags (`#tag`) and columns
 * (`/todo`) out of a title, as the desktop app does. What the user dismisses stays in the title as plain text.
 */
export function useSmartTitle(title: Ref<string>, buckets: () => Array<{ name: string; title: string }>) {
  const ignored = ref<string[]>([]);
  const names = () => buckets().map((b) => b.name);

  const parsed = computed(() => parseTitleState(title.value, locale.value, names(), ignored.value));
  const repeatRule = computed<RepeatRule | null>(() => {
    const p = parsed.value;
    if (!p.repeat) return null;
    return { ...p.repeat, from: p.dueDate ? 'due' : 'completion' };
  });

  const hints = computed<Hint[]>(() => {
    const p = parsed.value;
    const matches = getKeywordMatches(title.value, locale.value, names(), new Set(ignored.value));
    const keywordOf = (kind: 'priority' | 'bucket') => matches.find((m) => m.type === kind)?.keyword ?? '';
    const list: Hint[] = [];
    // A date with `!` or `until` in front is a deadline, any other is planned; a title can hold one of each
    if (p.matchedPlanned && p.plannedDate) {
      list.push({ id: 'date', kind: 'date', label: plannedLabel(p.plannedDate), keyword: p.matchedPlanned.toLowerCase() });
    }
    if (p.matchedDue && p.dueDate) {
      list.push({ id: 'due', kind: 'date', label: dueInfo(p.dueDate).text, keyword: p.matchedDue.toLowerCase() });
    }
    if (p.matchedRepeat && repeatRule.value) {
      list.push({ id: 'repeat', kind: 'repeat', label: repeatLabel(repeatRule.value), keyword: p.matchedRepeat.toLowerCase() });
    }
    if (p.priority) {
      list.push({ id: 'priority', kind: 'priority', label: t(`priority.${p.priority}` as MessageKey), keyword: keywordOf('priority') });
    }
    if (p.bucket) {
      const column = buckets().find((b) => b.name === p.bucket);
      list.push({ id: 'column', kind: 'column', label: column?.title ?? p.bucket, keyword: keywordOf('bucket') });
    }
    for (const tag of p.tags) list.push({ id: `tag:${tag}`, kind: 'tag', label: `#${tag}`, keyword: `#${tag}` });
    return list.filter((h) => h.keyword);
  });

  function resolve(): Resolved {
    const p = parsed.value;
    return {
      title: p.cleanTitle,
      bucket: p.bucket,
      tags: p.tags,
      due_date: p.dueDate,
      planned_date: p.plannedDate,
      priority: p.priority,
      repeat: repeatRule.value,
      found: hints.value.length > 0,
    };
  }

  /**
   * Backspace right after a recognised keyword takes back the recognition instead of deleting a letter, as on the
   * desktop. It listens to `beforeinput`, which soft keyboards send reliably where `keydown` often says "Unidentified".
   */
  function onBeforeInput(event: InputEvent) {
    const field = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (event.inputType !== 'deleteContentBackward' || !field || field.selectionStart !== field.selectionEnd) return;
    const caret = field.selectionStart;
    const match = getKeywordMatches(title.value, locale.value, names(), new Set(ignored.value)).find((m) => m.end === caret);
    if (!match) return;
    event.preventDefault();
    ignore(match.keyword);
  }

  const ignore = (keyword: string) => {
    if (!ignored.value.includes(keyword)) ignored.value = [...ignored.value, keyword];
  };
  const reset = () => (ignored.value = []);

  return { hints, resolve, ignore, reset, onBeforeInput };
}
