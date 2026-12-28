import { describe, it, expect, beforeEach } from 'vitest';
import { createDemoRepository } from './demo';

describe('createDemoRepository', () => {
  beforeEach(() => {
    indexedDB.deleteDatabase('jotter-lite');
  });

  it('boots with a pre-seeded active vault, projects, and tasks', async () => {
    const repo = await createDemoRepository();
    const vault = await repo.open();
    expect(vault?.name).toBe('Demo Vault');

    const projects = await repo.listProjects();
    expect(projects.map((p) => p.id).sort()).toEqual(['inbox', 'work']);

    const inboxTasks = await repo.listTasks('inbox');
    expect(inboxTasks.length).toBeGreaterThan(0);

    const created = await repo.createTask('inbox', { title: 'Demo task', bucket: 'todo' });
    expect(created.title).toBe('Demo task');
    expect((await repo.listTasks('inbox')).some((t) => t.id === created.id)).toBe(true);
  });
});
