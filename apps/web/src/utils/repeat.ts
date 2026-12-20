import type { RepeatRule } from '@/types';
import type { Weekday } from '@jotter/vault-format/types';

export const REPEAT_UNITS: RepeatRule['unit'][] = ['day', 'week', 'month', 'year'];
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** "Weekly", "Every 3 days", or "Weekly (Mon, Wed, Fri)". */
export const repeatLabel = (rule: RepeatRule, t: Translate): string => {
  const base =
    rule.every === 1 ? t(`repeat.once.${rule.unit}`) : t('repeat.many', { n: rule.every, units: t(`repeat.units.${rule.unit}`) });
  if (rule.unit === 'week' && rule.weekdays?.length) {
    const days = rule.weekdays.map((d) => t(`repeat.weekdays.${d}`)).join(', ');
    return `${base} (${days})`;
  }
  return base;
};
