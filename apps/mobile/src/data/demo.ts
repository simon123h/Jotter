import { dumpProjectManifest, dumpTaskMarkdown, type Bucket, type Task } from '@jotter/vault-format';
import { MemoryFs } from './memoryFs';
import { MemoryKeyValue } from './keyValue';
import { VaultRegistry } from './vaults';
import { VaultRepository } from './repository';

const formatLocalDate = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const manifest = (id: string, title: string, description: string, buckets: { name: string; title: string; is_default?: boolean }[]) =>
  dumpProjectManifest(
    { id, title, description, created_at: new Date().toISOString() },
    buckets.map((b, i): Bucket => ({
      name: b.name,
      title: b.title,
      subtitle: '',
      position: (i + 1) * 1000,
      is_default: b.is_default,
    }))
  );

const taskFile = (
  projectId: string,
  fields: Pick<Task, 'id' | 'title' | 'bucket' | 'position'> &
    Partial<Pick<Task, 'priority' | 'color' | 'due_date' | 'planned_date' | 'tags' | 'body'>>
) => {
  const now = new Date().toISOString();
  return dumpTaskMarkdown({
    id: fields.id,
    project_id: projectId,
    title: fields.title,
    bucket: fields.bucket,
    position: fields.position,
    priority: fields.priority,
    color: fields.color,
    due_date: fields.due_date,
    planned_date: fields.planned_date,
    tags: fields.tags ?? [],
    attachments: [],
    body: fields.body ?? '',
    created_at: now,
    updated_at: now,
  });
};

const deleteDb = (name: string): Promise<void> =>
  new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });

/** In-memory demo repository pre-seeded with a sample vault for the static GitHub Pages demo. */
export async function createDemoRepository(): Promise<VaultRepository> {
  const fs = new MemoryFs();
  const kv = new MemoryKeyValue();
  const today = formatLocalDate(0);
  const tomorrow = formatLocalDate(1);
  const inThreeDays = formatLocalDate(3);

  fs.put(
    'Demo/inbox/index.md',
    manifest('inbox', 'Inbox', 'Personal tasks and quick capture', [
      { name: 'todo', title: 'To Do', is_default: true },
      { name: 'doing', title: 'In Progress' },
      { name: 'done', title: 'Done' },
    ])
  );
  fs.put(
    'Demo/inbox/groceries.md',
    taskFile('inbox', {
      id: 'groceries',
      title: 'Pick up groceries',
      bucket: 'todo',
      position: 1000,
      planned_date: today,
      tags: ['errands'],
      body: '- [x] Oats\n- [ ] Coffee beans\n- [ ] Olive oil\n',
    })
  );
  fs.put(
    'Demo/inbox/read-docs.md',
    taskFile('inbox', {
      id: 'read-docs',
      title: 'Explore Jotter docs https://simon123h.github.io/Jotter/',
      bucket: 'todo',
      position: 2000,
      color: 'blue',
      tags: ['reading'],
      body: 'Tasks are stored as plain Markdown files on your device.',
    })
  );
  fs.put(
    'Demo/inbox/try-swipe.md',
    taskFile('inbox', {
      id: 'try-swipe',
      title: 'Swipe right to mark a task done',
      bucket: 'doing',
      position: 1000,
      priority: 'high',
      planned_date: today,
      tags: ['demo'],
      body: 'Or long-press a card to select multiple tasks and reorder them.',
    })
  );
  fs.put(
    'Demo/inbox/welcome-done.md',
    taskFile('inbox', {
      id: 'welcome-done',
      title: 'Open the mobile demo',
      bucket: 'done',
      position: 1000,
      tags: ['demo'],
      body: 'All changes in this preview stay in memory and reset when you reload.',
    })
  );

  fs.put(
    'Demo/work/index.md',
    manifest('work', 'Work', 'Sample project board', [
      { name: 'todo', title: 'To Do', is_default: true },
      { name: 'doing', title: 'Doing' },
      { name: 'done', title: 'Done' },
    ])
  );
  fs.put(
    'Demo/work/prepare-demo.md',
    taskFile('work', {
      id: 'prepare-demo',
      title: 'Prepare sprint demo',
      bucket: 'todo',
      position: 1000,
      priority: 'urgent',
      color: 'pink',
      due_date: inThreeDays,
      planned_date: tomorrow,
      tags: ['planning'],
      body: '- [ ] Update slides\n- [ ] Walk through mobile layout\n',
    })
  );
  fs.put(
    'Demo/work/review-pr.md',
    taskFile('work', {
      id: 'review-pr',
      title: 'Review release checklist',
      bucket: 'doing',
      position: 1000,
      priority: 'medium',
      planned_date: today,
      tags: ['release'],
    })
  );

  const registry = new VaultRegistry(fs, kv);
  const vault = await registry.add({ name: 'Demo Vault', path: 'Demo' });
  // Clear any leftover cache from an earlier demo session so reloads truly reset to the seed data
  await deleteDb(`jotter:${vault.id}`);
  return new VaultRepository(fs, registry);
}
