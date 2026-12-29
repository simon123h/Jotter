import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useProjectStore } from '@/stores/project';
import { createMockTask } from '@/__tests__/factories';
import * as api from '@/api';
import TaskCreateModal from '@/features/task-editor/components/TaskCreateModal.vue';

describe('TaskCreateModal.vue', () => {
  const defaultProps = {
    isOpen: true,
    projectId: 'test-project',
    defaultBucket: 'todo' as const,
  };

  beforeEach(() => {
    setActivePinia(createPinia());
    const projectStore = useProjectStore();
    projectStore.buckets = [
      { name: 'todo' as const, title: 'To Do', subtitle: '', position: 1, is_default: true },
      { name: 'done' as const, title: 'Done', subtitle: '', position: 2, is_default: false },
    ];
  });

  it('renders correctly when isOpen is true', () => {
    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    expect(wrapper.find('input[type="text"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Create New Task');
  });

  it('warns, without blocking, when the address in the title is already saved in the project', async () => {
    useProjectStore().tasks = [createMockTask({ id: 'a', title: 'Saved article', body: 'https://www.example.com/post/1' })];
    const wrapper = mount(TaskCreateModal, { props: defaultProps });
    expect(wrapper.find('[data-testid="duplicate-hint"]').exists()).toBe(false);

    await wrapper.find('input[type="text"]').setValue('https://example.com/post/1?utm_source=x');
    expect(wrapper.find('[data-testid="duplicate-hint"]').text()).toBe('Already saved: Saved article');

    await wrapper.find('input[type="text"]').setValue('https://example.com/post/2');
    expect(wrapper.find('[data-testid="duplicate-hint"]').exists()).toBe(false);
  });

  it('does not render when isOpen is false', () => {
    const wrapper = mount(TaskCreateModal, {
      props: {
        ...defaultProps,
        isOpen: false,
      },
    });

    expect(wrapper.find('input[type="text"]').exists()).toBe(false);
  });

  it('focuses the title input field when opened', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);

    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
      attachTo: el,
    });

    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0)); // wait for focus tick

    const titleInput = wrapper.find('input[type="text"]').element as HTMLInputElement;
    expect(document.activeElement).toBe(titleInput);

    wrapper.unmount();
    el.remove();
  });

  it('emits close event when pressing Escape key', () => {
    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    window.dispatchEvent(event);

    expect(wrapper.emitted('close')).toBeTruthy();
  });

  it('shows autocomplete popup when typing "/"', async () => {
    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    const titleInput = wrapper.find('input[type="text"]');
    await titleInput.setValue('/');
    await titleInput.trigger('input');
    await nextTick();

    // Check if the autocomplete list is shown
    expect(wrapper.text()).toContain('To Do');
    expect(wrapper.text()).toContain('/todo');
    expect(wrapper.text()).toContain('Done');
    expect(wrapper.text()).toContain('/done');
  });

  it('filters autocomplete list by input search text', async () => {
    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    const titleInput = wrapper.find('input[type="text"]');
    await titleInput.setValue('/don');
    await titleInput.trigger('input');
    await nextTick();

    expect(wrapper.text()).not.toContain('/todo');
    expect(wrapper.text()).toContain('/done');
  });

  it('selects autocomplete item on click/mousedown', async () => {
    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    const titleInput = wrapper.find('input[type="text"]');
    await titleInput.setValue('/don');
    // Set selectionStart to simulate caret position
    const inputEl = titleInput.element as HTMLInputElement;
    inputEl.selectionStart = 4;
    inputEl.selectionEnd = 4;

    await titleInput.trigger('input');
    await nextTick();

    const options = wrapper.findAll('[data-testid="autocomplete-option"]');
    // Click on the first option (which should be /done because of filtering)
    await options[0].trigger('mousedown');
    await nextTick();

    expect(inputEl.value).toBe('/done ');
  });

  it('shows project selector when no single project is active and creates task in selected project', async () => {
    const projectStore = useProjectStore();
    projectStore.projects = [
      { id: 'work', title: 'Work', created_at: '2026-01-01T00:00:00Z' },
      { id: 'home', title: 'Home', created_at: '2026-01-01T00:00:00Z' },
    ];
    const createSpy = vi.spyOn(api, 'createTask').mockResolvedValue(createMockTask({ id: 't1', project_id: 'home' }));

    const wrapper = mount(TaskCreateModal, {
      props: { isOpen: false, defaultBucket: 'todo' },
    });
    await wrapper.setProps({ isOpen: true });
    await nextTick();

    const select = wrapper.find('[data-testid="project-select"]');
    expect(select.exists()).toBe(true);
    const optionTexts = select.findAll('option').map((o) => o.text());
    expect(optionTexts).toEqual(['Work', 'Home']);

    await select.setValue('home');
    await wrapper.find('input').setValue('Buy milk');
    await wrapper.find('form').trigger('submit');
    await nextTick();

    expect(createSpy).toHaveBeenCalledWith('home', expect.objectContaining({ title: 'Buy milk' }));
    createSpy.mockRestore();
  });

  it('creates a task with a repeat rule selected from the UI', async () => {
    const createSpy = vi.spyOn(api, 'createTask').mockResolvedValue(createMockTask({ id: 't2' }));

    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    await wrapper.find('input').setValue('Pay rent');
    const repeatSelect = wrapper.find('[data-testid="task-repeat"]');
    expect(repeatSelect.exists()).toBe(true);
    await repeatSelect.setValue('month');
    await wrapper.find('[data-testid="task-repeat-from"]').setValue('due');
    await wrapper.find('form').trigger('submit');
    await nextTick();

    expect(createSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        title: 'Pay rent',
        repeat: { every: 1, unit: 'month', from: 'due' },
      })
    );
    createSpy.mockRestore();
  });

  it('supports custom repeat intervals and weekdays when creating a task', async () => {
    const createSpy = vi.spyOn(api, 'createTask').mockResolvedValue(createMockTask({ id: 't3' }));

    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    await wrapper.find('input').setValue('Water plants');
    await wrapper.find('[data-testid="task-repeat"]').setValue('custom');
    await nextTick();
    await wrapper.find('[data-testid="task-repeat-every"]').setValue('2');
    await wrapper.find('[data-testid="task-repeat-unit"]').setValue('week');
    await wrapper.find('[data-testid="task-repeat-weekday-mon"]').trigger('click');
    await wrapper.find('[data-testid="task-repeat-weekday-thu"]').trigger('click');
    await wrapper.find('form').trigger('submit');
    await nextTick();

    expect(createSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        title: 'Water plants',
        repeat: { every: 2, unit: 'week', from: 'completion', weekdays: ['mon', 'thu'] },
      })
    );
    createSpy.mockRestore();
  });

  it('adds and submits reminders when creating a task', async () => {
    const createSpy = vi.spyOn(api, 'createTask').mockResolvedValue(createMockTask({ id: 't4' }));

    const wrapper = mount(TaskCreateModal, {
      props: defaultProps,
    });

    await wrapper.find('input').setValue('Dentist');
    await wrapper.find('[data-testid="reminder-add"]').trigger('click');
    await nextTick();
    await wrapper.find('[data-testid="reminder-input"]').setValue('2026-12-30T14:30');
    await wrapper.find('form').trigger('submit');
    await nextTick();

    expect(createSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        title: 'Dentist',
        reminders: ['2026-12-30T14:30'],
      })
    );
    createSpy.mockRestore();
  });
});
