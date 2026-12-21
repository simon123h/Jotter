import { t, type MessageKey } from '@/i18n';

export const TASK_SORT_OPTIONS = ['', 'priority', 'due', 'planned', 'created', 'updated', 'title'] as const;
export type TaskSortOption = (typeof TASK_SORT_OPTIONS)[number];

const LABEL_KEYS: Record<TaskSortOption, MessageKey> = {
  '': 'filter.sortDefault',
  priority: 'filter.sortPriority',
  due: 'filter.sortDue',
  planned: 'filter.sortPlanned',
  created: 'filter.sortCreated',
  updated: 'filter.sortUpdated',
  title: 'filter.sortTitle',
};

/** Readable label for a sort option, including reversed query sorts such as `-due`. */
export function taskSortLabel(sort: string | undefined): string {
  if (!sort) return t('filter.sortDefault');
  const reversed = sort.startsWith('-');
  const key = (reversed ? sort.slice(1) : sort) as TaskSortOption;
  const labelKey = LABEL_KEYS[key];
  if (!labelKey) return sort;
  return reversed ? `${t(labelKey)} ↓` : t(labelKey);
}
