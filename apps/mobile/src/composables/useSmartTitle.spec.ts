import { describe, it, expect, beforeEach } from 'vitest';
import { ref } from 'vue';
import { useSmartTitle } from './useSmartTitle';
import { locale } from '@/i18n';

describe('useSmartTitle repeat parsing', () => {
  beforeEach(() => {
    locale.value = 'en';
  });

  it('passes repeat rule and shows a repeat hint chip for "every month"', () => {
    const title = ref('Pay rent !friday every month');
    const smart = useSmartTitle(title, () => [{ name: 'todo', title: 'To Do' }]);

    const resolved = smart.resolve();
    expect(resolved.title).toBe('Pay rent');
    expect(resolved.due_date).toBeTruthy();
    expect(resolved.repeat).toEqual({ every: 1, unit: 'month', from: 'due' });
    expect(smart.hints.value.some((h) => h.kind === 'repeat' && h.keyword === 'every month')).toBe(true);
  });
});
