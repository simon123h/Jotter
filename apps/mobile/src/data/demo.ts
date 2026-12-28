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

const manifest = (id: string, title: string, description: string, buckets: { name: string; title: string; is_default?: boolean }[]) => {
  const lines = [
    '---',
    `id: ${id}`,
    `title: ${title}`,
    `description: ${description}`,
    'buckets:',
    ...buckets.flatMap((b, i) => [
      `  - name: ${b.name}`,
      `    title: ${b.title}`,
      `    position: ${(i + 1) * 1000}`,
      ...(b.is_default ? ['    is_default: true'] : []),
    ]),
    '---',
    '',
  ];
  return lines.join('\n');
};

const taskFile = (fields: {
  id: string;
  title: string;
  bucket: string;
  position: number;
  priority?: string;
  color?: string;
  due?: string;
  planned?: string;
  tags?: string[];
  body?: string;
}) => {
  const now = new Date().toISOString();
  const fm = [
    '---',
    `id: ${fields.id}`,
    `title: ${fields.title}`,
    `status: ${fields.bucket}`,
    `position: ${fields.position}`,
    ...(fields.priority ? [`priority: ${fields.priority}`] : []),
    ...(fields.color ? [`color: "${fields.color}"`] : []),
    ...(fields.due ? [`due: "${fields.due}"`] : []),
    ...(fields.planned ? [`planned: "${fields.planned}"`] : []),
    ...(fields.tags?.length ? ['tags:', ...fields.tags.map((t) => `  - ${t}`)] : ['tags: []']),
    'attachments: []',
    `created: "${now}"`,
    `updated: "${now}"`,
    '---',
    fields.body ?? '',
  ];
  return fm.join('\n');
};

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
    taskFile({
      id: 'groceries',
      title: 'Pick up groceries',
      bucket: 'todo',
      position: 1000,
      planned: today,
      tags: ['errands'],
      body: '- [x] Oats\n- [ ] Coffee beans\n- [ ] Olive oil\n',
    })
  );
  fs.put(
    'Demo/inbox/read-docs.md',
    taskFile({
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
    taskFile({
      id: 'try-swipe',
      title: 'Swipe right to mark a task done',
      bucket: 'doing',
      position: 1000,
      priority: 'high',
      planned: today,
      tags: ['demo'],
      body: 'Or long-press a card to select multiple tasks and reorder them.',
    })
  );
  fs.put(
    'Demo/inbox/welcome-done.md',
    taskFile({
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
    taskFile({
      id: 'prepare-demo',
      title: 'Prepare sprint demo',
      bucket: 'todo',
      position: 1000,
      priority: 'urgent',
      color: '#ec4899',
      due: inThreeDays,
      planned: tomorrow,
      tags: ['planning'],
      body: '- [ ] Update slides\n- [ ] Walk through mobile layout\n',
    })
  );
  fs.put(
    'Demo/work/review-pr.md',
    taskFile({
      id: 'review-pr',
      title: 'Review release checklist',
      bucket: 'doing',
      position: 1000,
      priority: 'medium',
      planned: today,
      tags: ['release'],
    })
  );

  const registry = new VaultRegistry(fs, kv);
  await registry.add({ name: 'Demo Vault', path: 'Demo' });
  return new VaultRepository(fs, registry);
}
