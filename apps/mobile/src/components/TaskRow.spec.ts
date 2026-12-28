import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import type { Task } from '@jotter/vault-format';
import TaskRow from './TaskRow.vue';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    project_id: 'inbox',
    title: 'Sample task',
    bucket: 'todo',
    position: 0,
    tags: [],
    attachments: [],
    body: '',
    created_at: '2026-12-28T00:00:00Z',
    updated_at: '2026-12-28T00:00:00Z',
    ...overrides,
  };
}

describe('TaskRow color bar', () => {
  it('renders a named palette color', () => {
    const wrapper = mount(TaskRow, { props: { task: makeTask({ color: 'blue' }) } });
    const bar = wrapper.find('[data-testid="row-color"]');
    expect(bar.exists()).toBe(true);
    expect(bar.attributes('style')).toContain('background-color: rgb(59, 130, 246)');
  });

  it('renders a custom hex color', () => {
    const wrapper = mount(TaskRow, { props: { task: makeTask({ color: '#12ABEF' }) } });
    const bar = wrapper.find('[data-testid="row-color"]');
    expect(bar.exists()).toBe(true);
    expect(bar.attributes('style')).toContain('background-color: rgb(18, 171, 239)');
  });

  it.each(['#12345', 'constructor'])('hides the color bar for an invalid color (%s)', (color) => {
    const wrapper = mount(TaskRow, { props: { task: makeTask({ color }) } });
    expect(wrapper.find('[data-testid="row-color"]').exists()).toBe(false);
  });
});
