import { describe, it, expect, beforeEach } from 'vitest';
import { createDemoRepository } from './demo';

describe('createDemoRepository', () => {
  beforeEach(async () => {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('jotter:demo-vault');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });

  it('boots with a pre-seeded active vault, projects, and parsed task metadata', async () => {
    const repo = await createDemoRepository();
    const vault = await repo.open();
    expect(vault?.name).toBe('Demo Vault');

    const projects = await repo.listProjects();
    expect(projects.map((p) => p.id).sort()).toEqual(['inbox', 'work']);

    const inboxTasks = await repo.listTasks('inbox');
    expect(inboxTasks.length).toBe(4);
    const docsTask = inboxTasks.find((t) => t.id === 'read-docs');
    expect(docsTask?.color).toBe('blue');
    expect(docsTask?.tags).toEqual(['reading']);

    const workTasks = await repo.listTasks('work');
    const sprintDemo = workTasks.find((t) => t.id === 'prepare-demo');
    expect(sprintDemo?.priority).toBe('urgent');
    expect(sprintDemo?.color).toBe('pink');
    expect(sprintDemo?.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sprintDemo?.planned_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sprintDemo?.tags).toEqual(['planning']);

    const created = await repo.createTask('inbox', { title: 'Demo task', bucket: 'todo' });
    expect(created.title).toBe('Demo task');
    expect((await repo.listTasks('inbox')).some((t) => t.id === created.id)).toBe(true);
  });

  it('clears stale IndexedDB rows when reloaded', async () => {
    const first = await createDemoRepository();
    await first.open();
    const created = await first.createTask('inbox', { title: 'Stale task', bucket: 'todo' });
    expect((await first.listTasks('inbox')).some((t) => t.id === created.id)).toBe(true);

    const second = await createDemoRepository();
    await second.open({ backgroundSync: true });
    expect((await second.listTasks('inbox')).some((t) => t.id === created.id)).toBe(false);
  });
});
