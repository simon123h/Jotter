import { ref, reactive, watch, computed, nextTick, provide, inject, type Ref, type InjectionKey } from 'vue';
import type { Task, Bucket, RepeatRule } from '@/types';
import type { Weekday } from '@jotter/vault-format/types';
import { WEEKDAYS } from '@/utils/repeat';
import { parseTitleState, getKeywordMatches } from '@jotter/shared/title-parser';
import { useAheadNotice } from '@/composables/useAheadNotice';
import { keywordDates } from '@/utils/keywordDates';
import { useTaskAutocomplete } from '@/composables/useTaskAutocomplete';
import { sanitizeTags } from '@/utils/tagUtils';
import { isoDay } from '@jotter/shared/task-filter';
import { bodyHash, TaskConflictError } from '@/storage/httpAdapter';

export interface TaskEditorForm {
  title: string;
  ignoredKeywords: Set<string>;
  bucket: string;
  tags: string;
  body: string;
  dueDate: string;
  plannedDate: string;
  priority: string;
  color: string | null;
  /** '' for never, a unit for daily, weekly, ..., or 'custom' (then `repeatEvery` and `repeatUnit` apply). */
  repeatKind: string;
  repeatUnit: string;
  repeatEvery: number;
  repeatFrom: string;
  repeatWeekdays: Weekday[];
  reminders: string[];
}

/** The rule the repeat fields describe, none when no unit is chosen or the number is not a whole number above zero. */
export function repeatOf(
  form: Pick<TaskEditorForm, 'repeatKind' | 'repeatUnit' | 'repeatEvery' | 'repeatFrom' | 'repeatWeekdays'>
): RepeatRule | null {
  if (!form.repeatKind || !form.repeatUnit || !Number.isInteger(form.repeatEvery) || form.repeatEvery < 1) return null;
  const weekdays = form.repeatUnit === 'week' && form.repeatWeekdays.length > 0 ? form.repeatWeekdays : undefined;
  return {
    every: form.repeatEvery,
    unit: form.repeatUnit as RepeatRule['unit'],
    from: form.repeatFrom as RepeatRule['from'],
    ...(weekdays ? { weekdays } : {}),
  };
}

export interface UseTaskEditorOptions {
  task: Ref<Task | null>;
  buckets: Ref<Bucket[]>;
  locale: Ref<string>;
  patchTask: (task: Task, data: Partial<Task>) => Promise<Task>;
  titleInput: Ref<any>;
}

export function useTaskEditor({ task, buckets, locale, patchTask, titleInput }: UseTaskEditorOptions) {
  const isEditing = ref(false);

  const form = reactive<TaskEditorForm>({
    title: '',
    ignoredKeywords: new Set<string>(),
    bucket: 'todo',
    tags: '',
    body: '',
    dueDate: '',
    plannedDate: '',
    priority: '',
    color: null,
    repeatKind: '',
    repeatUnit: '',
    repeatEvery: 1,
    repeatFrom: 'completion',
    repeatWeekdays: [],
    reminders: [],
  });

  const lastMatchedKeyword = ref<string | null>(null);
  /** The date the keyword in the title stands for, and taking it back (see keywordDates). */
  const keywordDate = keywordDates(
    (field) => form[field],
    (field, value) => (form[field] = value)
  );
  const lastMatchedPriority = ref<string | null>(null);
  const lastExtractedTags = ref<string[]>([]);
  /** Baseline notes text loaded into the editor, used for optimistic body-hash locking. */
  let loadedBody = '';

  // Autocomplete State and Logic
  const titleRef = computed({
    get: () => form.title,
    set: (val) => {
      form.title = val;
    },
  });

  const { showAutocomplete, autocompleteIndex, filteredBuckets, checkAutocomplete, selectAutocompleteItem, handleTitleKeyDown } =
    useTaskAutocomplete(titleRef, titleInput);

  // Method to initialize/reset the edit state
  const initEditState = (taskVal: Task | null) => {
    if (taskVal) {
      form.title = taskVal.title;
      form.ignoredKeywords = new Set();
      form.bucket = taskVal.bucket;
      form.tags = taskVal.tags?.join(', ') || '';
      form.body = taskVal.body || '';
      loadedBody = form.body;
      form.dueDate = taskVal.due_date || '';
      form.plannedDate = taskVal.planned_date || '';
      form.priority = taskVal.priority || '';
      form.color = taskVal.color || null;
      form.repeatKind = taskVal.repeat ? (taskVal.repeat.every === 1 ? taskVal.repeat.unit : 'custom') : '';
      form.repeatUnit = taskVal.repeat?.unit ?? '';
      form.repeatEvery = taskVal.repeat?.every ?? 1;
      form.repeatFrom = taskVal.repeat?.from ?? 'completion';
      form.repeatWeekdays = taskVal.repeat?.weekdays ? [...taskVal.repeat.weekdays] : [];
      form.reminders = [...(taskVal.reminders ?? [])];
    } else {
      form.title = '';
      form.ignoredKeywords = new Set();
      form.bucket = 'todo';
      form.tags = '';
      form.body = '';
      loadedBody = '';
      form.dueDate = '';
      form.plannedDate = '';
      form.priority = '';
      form.color = null;
      form.repeatKind = '';
      form.repeatUnit = '';
      form.repeatEvery = 1;
      form.repeatFrom = 'completion';
      form.repeatWeekdays = [];
      form.reminders = [];
    }
    lastMatchedKeyword.value = null;
    keywordDate.reset();
    lastMatchedPriority.value = null;
    lastExtractedTags.value = [];
    initialFormSnapshot.value = JSON.stringify(form);
  };

  const initialFormSnapshot = ref('');
  const hasChanges = computed(() => JSON.stringify(form) !== initialFormSnapshot.value);

  // Watch for date keywords, hashtags, and bucket routing in the title in real-time while editing
  watch(
    () => [form.title, form.ignoredKeywords] as const,
    ([newTitle, newIgnored]) => {
      if (!isEditing.value) return;
      const bucketNames = buckets.value.map((b) => b.name);
      const result = parseTitleState(newTitle, locale.value, bucketNames, newIgnored);

      // 1. Due & Planned Date Sync
      if (result.matchedKeyword) {
        if (result.matchedKeyword !== lastMatchedKeyword.value) {
          // The keyword sets one of the two dates and leaves the other as it is; going away it gives the old value back
          keywordDate.apply(result);
          lastMatchedKeyword.value = result.matchedKeyword;
        }
      } else {
        keywordDate.clear();
        lastMatchedKeyword.value = null;
      }

      // 2. Tags Sync
      const currentTags = result.tags;
      const lastTags = lastExtractedTags.value;
      const isTagsEqual = currentTags.length === lastTags.length && currentTags.every((t, idx) => t === lastTags[idx]);
      if (!isTagsEqual) {
        const inputTags = form.tags
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length > 0);

        const tagsToRemove = lastTags.filter((t) => !currentTags.includes(t));
        const updatedTags = inputTags.filter((t) => !tagsToRemove.includes(t));

        currentTags.forEach((t) => {
          if (!updatedTags.includes(t)) {
            updatedTags.push(t);
          }
        });

        form.tags = updatedTags.join(', ');
        lastExtractedTags.value = [...currentTags];
      }

      // 3. Bucket/Column Sync
      if (result.bucket) {
        form.bucket = result.bucket;
      }

      // 4. Priority Sync
      if (result.matchedPriority) {
        if (result.matchedPriority !== lastMatchedPriority.value) {
          form.priority = result.priority || '';
          lastMatchedPriority.value = result.matchedPriority;
        }
      } else {
        if (lastMatchedPriority.value) {
          form.priority = '';
        }
        lastMatchedPriority.value = null;
      }
    }
  );

  // Automatically ignore keywords present in the title when starting to edit
  watch(isEditing, (newVal) => {
    if (newVal && task.value) {
      const bucketNames = buckets.value.map((b) => b.name);
      const matches = getKeywordMatches(task.value.title, locale.value, bucketNames, new Set());
      if (matches.length > 0) {
        const updated = new Set(form.ignoredKeywords);
        matches.forEach((m) => updated.add(m.keyword));
        form.ignoredKeywords = updated;
      }
    }
  });

  // Watch for external task changes to update the form fields
  watch(
    task,
    (newTask) => {
      if (!isEditing.value) {
        initEditState(newTask);
      }
    },
    { immediate: true }
  );

  const cancelEdit = () => {
    initEditState(task.value);
    isEditing.value = false;
    showAutocomplete.value = false;
    autocompleteIndex.value = 0;
  };

  /** A preset (daily, weekly, ...) is every one unit; Custom opens the number and the unit. */
  const pickRepeat = () => {
    if (form.repeatKind === 'custom') {
      form.repeatUnit = form.repeatUnit || 'week';
      form.repeatEvery = form.repeatEvery > 1 ? form.repeatEvery : 2;
    } else {
      form.repeatUnit = form.repeatKind;
      form.repeatEvery = 1;
    }
  };

  const addReminder = () => {
    // The day it is due, or tomorrow, at nine
    const day = form.dueDate || isoDay(1);
    form.reminders.push(`${day}T09:00`);
  };

  const removeReminder = (index: number) => {
    form.reminders.splice(index, 1);
  };

  const notifyAhead = useAheadNotice();

  const handleSave = async (onSuccess?: (updated: Task) => void, onError?: (err: any) => void) => {
    if (!task.value) return;

    const bucketNames = buckets.value.map((b) => b.name);
    const parseResult = parseTitleState(form.title, locale.value, bucketNames, form.ignoredKeywords);
    const finalTitle = parseResult.cleanTitle;

    if (!finalTitle) {
      if (onError) {
        onError(new Error('titleRequired'));
      }
      return;
    }

    try {
      const tagArray = sanitizeTags(form.tags);
      const plannedBefore = task.value.planned_date || '';

      const bodyChanged = form.body !== loadedBody;
      const expected_body_hash = bodyChanged ? await bodyHash(loadedBody) : undefined;

      const updated = await patchTask(task.value, {
        title: finalTitle,
        bucket: form.bucket,
        tags: tagArray,
        ...(bodyChanged ? { body: form.body, ...(expected_body_hash ? { expected_body_hash } : {}) } : {}),
        due_date: form.dueDate,
        planned_date: form.plannedDate,
        priority: form.priority,
        color: form.color,
        repeat: repeatOf(form),
        reminders: [...new Set(form.reminders.filter(Boolean))].sort(),
      });
      loadedBody = updated.body || '';

      // A plan that moved beyond the horizon hides the task: say so
      if (form.plannedDate !== plannedBefore) notifyAhead(form.plannedDate);
      isEditing.value = false;
      if (onSuccess) {
        onSuccess(updated);
      }
    } catch (err: any) {
      if (err instanceof TaskConflictError && err.remoteTask) {
        task.value = err.remoteTask;
      }
      if (onError) {
        onError(err);
      }
    }
  };

  const addChecklistItem = (getMarkdownEditorRef: Ref<any> | (() => any)) => {
    if (!isEditing.value) {
      initEditState(task.value);
      isEditing.value = true;
    }
    nextTick(() => {
      const editorComponent = typeof getMarkdownEditorRef === 'function' ? getMarkdownEditorRef() : getMarkdownEditorRef?.value;
      if (editorComponent?.appendTextAndFocus) {
        editorComponent.appendTextAndFocus('- [ ] ');
      } else {
        if (!form.body) {
          form.body = '- [ ] ';
        } else if (form.body.endsWith('\n')) {
          form.body += '- [ ] ';
        } else {
          form.body += '\n- [ ] ';
        }
        nextTick(() => {
          const ed = typeof getMarkdownEditorRef === 'function' ? getMarkdownEditorRef() : getMarkdownEditorRef?.value;
          ed?.focus?.();
        });
      }
    });
  };

  const hasChecklist = computed(() => {
    const bodyText = isEditing.value ? form.body : task.value?.body || '';
    return /(?:^|\n)\s*[-*+]\s+\[[ xX]\]/.test(bodyText);
  });

  const toggleRepeatWeekday = (day: Weekday) => {
    const next = new Set(form.repeatWeekdays);
    if (next.has(day)) next.delete(day);
    else next.add(day);
    form.repeatWeekdays = WEEKDAYS.filter((d) => next.has(d));
  };

  return {
    form,
    isEditing,
    showAutocomplete,
    autocompleteIndex,
    filteredBuckets,
    checkAutocomplete,
    selectAutocompleteItem,
    handleTitleKeyDown,
    initEditState,
    cancelEdit,
    hasChanges,
    handleSave,
    pickRepeat,
    toggleRepeatWeekday,
    addReminder,
    removeReminder,
    addChecklistItem,
    hasChecklist,
  };
}

export type TaskEditor = ReturnType<typeof useTaskEditor>;

export const TaskEditorKey: InjectionKey<TaskEditor> = Symbol('TaskEditor');

export function provideTaskEditor(editor: TaskEditor) {
  provide(TaskEditorKey, editor);
}

export function useTaskEditorContext(): TaskEditor {
  const context = inject(TaskEditorKey);
  if (!context) {
    throw new Error('useTaskEditorContext must be used within provideTaskEditor');
  }
  return context;
}
