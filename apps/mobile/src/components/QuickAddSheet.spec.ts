import { describe, it, expect, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import QuickAddSheet from './QuickAddSheet.vue';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';

describe('QuickAddSheet optimistic submit', () => {
  it('clears immediately on submit, and rolls back the row and restores title on failure', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = useAppStore();
    const ui = useUiStore();

    app.buckets = [{ name: 'todo', title: 'To Do', subtitle: '', is_default: true, position: 0 }];
    let rejectWrite!: (err: Error) => void;
    vi.spyOn(app, 'addTask').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectWrite = reject;
        })
    );

    const wrapper = mount(QuickAddSheet, {
      props: { column: null },
      global: { plugins: [pinia] },
    });

    const input = wrapper.find('[data-testid="quick-add-input"]');
    await input.setValue('Buy oat milk');
    await wrapper.find('form').trigger('submit.prevent');

    // Input cleared and pending row shown before the write resolves
    expect((input.element as HTMLInputElement).value).toBe('');
    expect(wrapper.findAll('[data-testid="quick-add-added-task"]')).toHaveLength(1);

    rejectWrite(new Error('disk full'));
    await flushPromises();

    // Pending row removed, title restored, error toast shown
    expect(wrapper.findAll('[data-testid="quick-add-added-task"]')).toHaveLength(0);
    expect((input.element as HTMLInputElement).value).toBe('Buy oat milk');
    expect(ui.toast?.message).toBe('disk full');
  });
});
