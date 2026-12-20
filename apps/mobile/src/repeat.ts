import type { RepeatRule, Weekday } from '@jotter/vault-format';
import { t, type MessageKey } from '@/i18n';

export const REPEAT_UNITS: RepeatRule['unit'][] = ['day', 'week', 'month', 'year'];
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** "Weekly", "Every 3 days", or "Weekly (Mon, Wed, Fri)". */
export const repeatLabel = (rule: RepeatRule): string => {
  const base =
    rule.every === 1
      ? t(`repeat.once.${rule.unit}` as MessageKey)
      : t('repeat.many', { n: rule.every, units: t(`repeat.unit.${rule.unit}` as MessageKey) });
  if (rule.unit === 'week' && rule.weekdays?.length) {
    const days = rule.weekdays.map((d) => t(`repeat.weekday.${d}` as MessageKey)).join(', ');
    return `${base} (${days})`;
  }
  return base;
};
