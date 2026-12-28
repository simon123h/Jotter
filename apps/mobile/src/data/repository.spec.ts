import { describe, it, expect, beforeEach, vi } from 'vitest';
import { VaultRepository, TaskConflictError, bodyHash } from './repository';
import { VaultRegistry } from './vaults';
import { VaultDb } from './db';
import { MemoryFs } from './memoryFs';
import { MemoryKeyValue } from './keyValue';
import { isoDay } from '@jotter/shared/task-filter';

let counter = 0;
let fs: MemoryFs;
let repo: VaultRepository;

const newRepo = (files: MemoryFs) => {
  const prefix = `test-${++counter}`;
  return new VaultRepository(files, new VaultRegistry(files, new MemoryKeyValue()), (name) => new VaultDb(`${prefix}:${name}`));
};

/** A vault another app (desktop, a sync tool) already wrote. */
const seedDesktopVault = (files: MemoryFs) => {
  files.put(
    'Jotter/work/index.md',
    '---\ntitle: Work\nowner: sam\nbuckets:\n  - name: todo\n    title: To Do\n  - name: done\n    title: Done\n---\n\n# Work\n\nKeep this text.\n'
  );
  files.put('Jotter/work/a.md', '---\ntitle: Alpha\nstatus: todo\nposition: 1000\ntags: [x, y]\nassignee: sam\n---\nAlpha body\n');
  files.put('Jotter/work/b.md', '---\ntitle: Beta\nstatus: done\nposition: 2000\npriority: high\n---\nBeta body\n');
};

beforeEach(() => {
  fs = new MemoryFs();
  repo = newRepo(fs);
});

describe('vaults', () => {
  it('starts empty on first launch and opens the first vault that is added', async () => {
    expect(await repo.open()).toBeNull();
    expect(await repo.listVaults()).toEqual([]);

    const vault = await repo.addVault({ name: 'Notes', path: 'Jotter', create: true });

    expect(vault).toMatchObject({ id: 'notes', path: 'Jotter' });
    expect((await repo.activeVault())?.id).toBe('notes');
    expect(await repo.listProjects()).toEqual([]);
    expect(await fs.exists('Jotter')).toBe(true);
  });

  it('refuses a missing folder, a duplicate, and paths that leave Documents', async () => {
    await expect(repo.addVault({ name: 'Ghost', path: 'Ghost' })).rejects.toThrow('Folder not found');
    await repo.addVault({ name: 'A', path: 'A', create: true });
    await expect(repo.addVault({ name: 'Again', path: 'A', create: true })).rejects.toThrow('already exists');
    await expect(repo.addVault({ name: 'Evil', path: '../outside', create: true })).rejects.toThrow('inside Documents');
  });

  it('keeps a separate cache per vault and leaves the files when a vault is removed', async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
    await repo.addVault({ name: 'Other', path: 'Other', create: true });
    expect((await repo.listProjects()).map((p) => p.id)).toEqual(['work']);

    await repo.switchVault('other');
    expect(await repo.listProjects()).toEqual([]);
    await repo.createProject('Elsewhere');

    await repo.switchVault('jotter');
    expect((await repo.listProjects()).map((p) => p.id)).toEqual(['work']);

    await repo.removeVault('other');
    expect((await repo.listVaults()).map((v) => v.id)).toEqual(['jotter']);
    expect(fs.files.has('Other/elsewhere/index.md')).toBe(true);
  });
});

describe('scan', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('reads the projects, buckets and tasks another app wrote', async () => {
    expect((await repo.listProjects()).map((p) => p.title)).toEqual(['Work']);
    expect((await repo.listBuckets('work')).map((b) => b.name)).toEqual(['todo', 'done']);
    const tasks = await repo.listTasks('work');
    expect(tasks.map((t) => [t.id, t.title, t.bucket])).toEqual([
      ['a', 'Alpha', 'todo'],
      ['b', 'Beta', 'done'],
    ]);
  });

  it('never deletes an old done task, whatever the retention period of the project says: it only reads', async () => {
    const files = new MemoryFs();
    files.put('Jotter/work/index.md', '---\ntitle: Work\ndone_clean_period: 7\nbuckets:\n  - name: done\n    title: Done\n---\n');
    const old = "updated_at: '2020-01-01T00:00:00+00:00'";
    files.put('Jotter/work/plain.md', `---\ntitle: Plain\nstatus: done\n${old}\n---\n`);
    files.put('Jotter/work/later.md', `---\ntitle: Later\nstatus: done\npostponed_until: '2999-01-01'\n${old}\n---\n`);
    files.put('Jotter/work/weekly.md', `---\ntitle: Weekly\nstatus: done\nrepeat:\n  every: 1\n  unit: week\n${old}\n---\n`);
    const other = newRepo(files);
    await other.addVault({ name: 'Jotter', path: 'Jotter' });

    await other.sync();
    await other.sync();

    expect((await other.listTasks('work')).map((t) => t.id).sort()).toEqual(['later', 'plain', 'weekly']);
    for (const name of ['plain', 'later', 'weekly']) expect(await files.exists(`Jotter/work/${name}.md`)).toBe(true);
  });

  it('saves a task even when the file cannot be statted right after the write, and reads it again at the next scan', async () => {
    vi.spyOn(fs, 'stat').mockRejectedValue(new Error("'stat' failed because file does not exist."));

    await expect(repo.updateTask('work', 'a', { title: 'Alpha, edited' })).resolves.toMatchObject({ title: 'Alpha, edited' });

    expect((await repo.getTask('work', 'a')).title).toBe('Alpha, edited');
    expect((await repo.sync()).read).toBe(1);
  });

  it('only reads files that changed since the last scan', async () => {
    expect((await repo.sync()).read).toBe(0);

    fs.put('Jotter/work/a.md', '---\ntitle: Alpha 2\nstatus: todo\n---\n');
    expect((await repo.sync()).read).toBe(1);
    expect((await repo.getTask('work', 'a')).title).toBe('Alpha 2');
  });

  it('says whether a scan found anything, so that a quiet scan can leave the screen alone', async () => {
    expect((await repo.sync()).changed).toBe(false);

    fs.put('Jotter/work/a.md', '---\ntitle: Alpha 2\nstatus: todo\n---\n');
    expect((await repo.sync()).changed).toBe(true);
    expect((await repo.sync()).changed).toBe(false);

    fs.put('Jotter/work/new.md', '---\ntitle: New\n---\n');
    expect((await repo.sync()).changed).toBe(true);
    expect((await repo.sync()).changed).toBe(false);

    fs.put('Jotter/work/index.md', '---\ntitle: Work renamed\n---\n');
    expect((await repo.sync()).changed).toBe(true);

    fs.files.delete('Jotter/work/b.md');
    expect((await repo.sync()).changed).toBe(true);

    await fs.removeDir('Jotter/work');
    expect((await repo.sync()).changed).toBe(true);
    expect((await repo.sync()).changed).toBe(false);
  });

  it('does not report its own writes as changes', async () => {
    await repo.createTask('work', { title: 'Mine', bucket: 'todo' });
    await repo.updateTask('work', 'a', { title: 'Alpha, edited' });
    expect((await repo.sync()).changed).toBe(false);
  });

  it('forgets files and projects that disappeared', async () => {
    fs.files.delete('Jotter/work/b.md');
    await repo.sync();
    expect((await repo.listTasks('work')).map((t) => t.id)).toEqual(['a']);

    await fs.removeDir('Jotter/work');
    await repo.sync();
    expect(await repo.listProjects()).toEqual([]);
  });

  it('reads a project without index.md with defaults and does not write one', async () => {
    fs.put('Jotter/bare/t.md', '---\ntitle: Loose\n---\n');
    fs.writes.length = 0;

    await repo.sync();

    expect((await repo.listProjects()).find((p) => p.id === 'bare')?.title).toBe('Bare');
    expect((await repo.listBuckets('bare')).map((b) => b.name)).toContain('backlog');
    expect(fs.writes).toEqual([]);
  });

  it('leaves a file with invalid YAML untouched, uncached and still syncs the rest', async () => {
    fs.put('Jotter/work/broken.md', '---\ntitle: [unclosed\n---\nPrecious\n');
    fs.writes.length = 0;

    const result = await repo.sync();

    expect(result.unreadable).toEqual(['Jotter/work/broken.md']);
    expect((await repo.listTasks('work')).map((t) => t.id)).toEqual(['a', 'b']);
    expect(fs.writes).toEqual([]);
    expect(fs.files.get('Jotter/work/broken.md')?.data).toContain('Precious');
  });
});

describe('tasks', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('names a task after its title, makes the name unique in the whole vault, and keeps it when the title changes', async () => {
    const first = await repo.createTask('work', { title: 'Buy milk', bucket: 'todo' });
    const same = await repo.createTask('work', { title: 'Buy milk', bucket: 'todo' });
    const home = await repo.createProject('Home');
    const other = await repo.createTask(home.id, { title: 'Buy milk', bucket: 'todo' });
    const manifest = await repo.createTask('work', { title: 'Index', bucket: 'todo' });

    expect(first.id).toBe('buy-milk');
    expect(same.id).toMatch(/^buy-milk-[a-z0-9]{4}$/);
    expect(other.id).toMatch(/^buy-milk-[a-z0-9]{4}$/);
    expect(manifest.id).toMatch(/^index-[a-z0-9]{4}$/);

    await repo.updateTask('work', first.id, { title: 'Buy oat milk' });
    expect((await repo.getTask('work', 'buy-milk')).title).toBe('Buy oat milk');
    expect(fs.files.has('Jotter/work/buy-milk.md')).toBe(true);
  });

  it('creates a task file named after its title at the end of its bucket', async () => {
    const first = await repo.createTask('work', { title: '  New one  ', bucket: 'todo', tags: ['t'] });
    const second = await repo.createTask('work', { title: 'Second', bucket: 'todo' });

    expect(first.title).toBe('New one');
    expect(first.id).toBe('new-one');
    expect(second.position).toBe(first.position + 1000);
    expect(first.position).toBeGreaterThan(1000);
    expect(fs.files.get(`Jotter/work/${first.id}.md`)?.data).toContain('title: New one');
    expect((await repo.getTask('work', first.id)).tags).toEqual(['t']);
  });

  it('keeps the repeat rule and the reminders of a task when it is edited and moved', async () => {
    fs.put(
      'Jotter/work/r.md',
      '---\ntitle: Water\nstatus: todo\nrepeat:\n  every: 2\n  unit: week\nreminders:\n  - "2026-10-14T09:00"\n---\n'
    );
    await repo.sync();

    await repo.updateTask('work', 'r', { title: 'Water the plants' });
    await repo.moveTask('work', 'r', 'todo', 500);

    const written = fs.files.get('Jotter/work/r.md')?.data;
    expect(written).toContain('title: Water the plants');
    expect(written).toMatch(/repeat:\n\s+every: 2\n\s+unit: week\n\s+from: completion/);
    expect(written).toContain('2026-10-14T09:00');
    expect(await repo.getTask('work', 'r')).toMatchObject({
      repeat: { every: 2, unit: 'week', from: 'completion' },
      reminders: ['2026-10-14T09:00'],
    });
  });

  it('rolls a recurring task over instead of moving it to Done, and moves other tasks normally', async () => {
    fs.put('Jotter/work/r.md', '---\ntitle: Water\nstatus: todo\nposition: 1000\nrepeat:\n  every: 1\n  unit: day\n---\n- [x] fill can\n');
    await repo.sync();

    const rolled = await repo.moveTask('work', 'r', 'done', 9000);

    expect(rolled).toMatchObject({ bucket: 'todo', position: 1000, body: '- [ ] fill can\n' });
    expect(rolled.planned_date).toBe(isoDay(1));
    expect(fs.files.get('Jotter/work/r.md')?.data).toContain(`planned_date: ${isoDay(1)}`);
    expect((await repo.moveTask('work', 'a', 'done', 9000)).bucket).toBe('done');
  });

  it('lists the reminders still to come in all projects, the nearest first, without done and archived tasks', async () => {
    fs.put('Jotter/work/r1.md', '---\ntitle: Soon\nstatus: todo\nreminders: ["2030-05-01T09:00", "2020-01-01T09:00"]\n---\n');
    fs.put('Jotter/work/r2.md', '---\ntitle: Finished\nstatus: done\nreminders: ["2030-05-01T08:00"]\n---\n');
    fs.put('Jotter/home/index.md', '---\ntitle: Home\n---\n');
    fs.put('Jotter/home/r3.md', '---\ntitle: Later\nstatus: backlog\nreminders: ["2030-04-30T18:00"]\n---\n');
    await repo.sync();

    expect(await repo.upcomingReminders('2025-01-01T00:00')).toEqual([
      { projectId: 'home', projectTitle: 'Home', taskId: 'r3', title: 'Later', at: '2030-04-30T18:00' },
      { projectId: 'work', projectTitle: 'Work', taskId: 'r1', title: 'Soon', at: '2030-05-01T09:00' },
    ]);
    expect(await repo.upcomingReminders('2030-05-01T09:00', 1)).toHaveLength(1);
    expect(await repo.upcomingReminders('2031-01-01T00:00')).toEqual([]);
  });

  it('uses the default bucket and refuses empty titles and unknown projects', async () => {
    const task = await repo.createTask('work', { title: 'No bucket given' });
    expect(['todo', 'done']).toContain(task.bucket);
    await expect(repo.createTask('work', { title: '   ' })).rejects.toThrow('empty');
    await expect(repo.createTask('nope', { title: 'x' })).rejects.toThrow('not found');
  });

  it('keeps frontmatter keys it does not know when a task is edited', async () => {
    await repo.updateTask('work', 'a', { title: 'Alpha, edited' });

    const written = fs.files.get('Jotter/work/a.md')!.data;
    expect(written).toContain('title: Alpha, edited');
    expect(written).toContain('assignee: sam');
    expect(written).toContain('Alpha body');
  });

  it('moves and deletes tasks, taking their attachments along', async () => {
    const moved = await repo.moveTask('work', 'a', 'done', 5000);
    expect([moved.bucket, moved.position]).toEqual(['done', 5000]);

    await repo.addAttachment('work', 'a', new File(['x'], 'pic.png'));
    await repo.deleteTask('work', 'a');

    expect(fs.files.has('Jotter/work/a.md')).toBe(false);
    expect([...fs.files.keys()].some((f) => f.includes('attachments/a/'))).toBe(false);
    await expect(repo.getTask('work', 'a')).rejects.toThrow('not found');
  });

  it('filters by bucket, tags, priority and text, sorted by position', async () => {
    expect((await repo.listTasks('work', { bucket: 'done' })).map((t) => t.id)).toEqual(['b']);
    expect((await repo.listTasks('work', { tags: 'x,y', tag_mode: 'all' })).map((t) => t.id)).toEqual(['a']);
    expect((await repo.listTasks('work', { tags: 'x,nope', tag_mode: 'all' })).length).toBe(0);
    expect((await repo.listTasks('work', { priorities: 'high' })).map((t) => t.id)).toEqual(['b']);
    expect((await repo.listTasks(null, { search: 'BETA body' })).map((t) => t.id)).toEqual(['b']);
  });
});

describe('moving tasks to another project', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    fs.put(
      'Jotter/home/index.md',
      '---\ntitle: Home\nbuckets:\n  - name: backlog\n    title: Backlog\n    is_default: true\n  - name: done\n    title: Done\n---\n'
    );
    fs.put('Jotter/home/x.md', '---\ntitle: Existing\nstatus: done\nposition: 5000\n---\n');
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('moves the file, keeps unknown keys, and lands at the end of the same bucket when the target has it', async () => {
    const moved = await repo.moveToProject('work', 'b', 'home'); // b is in "done"

    expect(moved).toMatchObject({ project_id: 'home', bucket: 'done', position: 6000 });
    expect(fs.files.has('Jotter/work/b.md')).toBe(false);
    expect(fs.files.get('Jotter/home/b.md')?.data).toContain('project_id: home');
    expect(await repo.listTasks('work')).toHaveLength(1);
    expect((await repo.listTasks('home')).map((t) => t.id)).toEqual(['x', 'b']);
    expect((await repo.sync()).changed).toBe(false);
  });

  it('puts a task into the default bucket of the target when it has no bucket of that name', async () => {
    const moved = await repo.moveToProject('work', 'a', 'home'); // a is in "todo", Home has none
    expect(moved.bucket).toBe('backlog');
    expect(fs.files.get('Jotter/home/a.md')?.data).toContain('assignee: sam');
  });

  it('takes the attachments along', async () => {
    await repo.addAttachment('work', 'a', new File(['hello'], 'note.txt'));
    await repo.moveToProject('work', 'a', 'home');

    expect(fs.files.has('Jotter/work/attachments/a/note.txt')).toBe(false);
    expect(fs.files.get('Jotter/home/attachments/a/note.txt')?.data).toBe(btoa('hello'));
    expect(repo.attachmentUrl('home', 'a', 'note.txt')).toContain('Jotter/home/attachments/a/note.txt');
  });

  it('refuses an unknown project and a clashing id, and changes nothing', async () => {
    await expect(repo.moveToProject('work', 'a', 'nowhere')).rejects.toThrow('not found');
    fs.put('Jotter/home/a.md', '---\ntitle: Same id\n---\n');
    await repo.sync();
    await expect(repo.moveToProject('work', 'a', 'home')).rejects.toThrow('same id');
    expect(fs.files.get('Jotter/work/a.md')?.data).toContain('Alpha');
  });
});

describe('projects and buckets', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('creates a project folder with a manifest and the default buckets, with unique ids', async () => {
    const first = await repo.createProject('Home & Garden');
    const second = await repo.createProject('Home & Garden');

    expect([first.id, second.id]).toEqual(['home-garden', 'home-garden-2']);
    expect(fs.files.get('Jotter/home-garden/index.md')?.data).toContain('type: project');
    expect((await repo.listBuckets('home-garden')).map((b) => b.name)).toEqual(['backlog', 'todo', 'in-progress', 'done', 'archive']);
  });

  it('keeps the index.md text and unknown keys when buckets change', async () => {
    const bucket = await repo.createBucket('work', { title: 'Review' });
    await repo.updateBucket('work', 'done', { title: 'Finished' });

    const manifest = fs.files.get('Jotter/work/index.md')!.data;
    expect(bucket).toMatchObject({ name: 'review', position: 3000 });
    expect(manifest).toContain('owner: sam');
    expect(manifest).toContain('Keep this text.');
    expect(manifest).toContain('title: Finished');
    expect(manifest).toContain('name: review');
  });

  it('only deletes an empty bucket', async () => {
    await expect(repo.deleteBucket('work', 'todo')).rejects.toThrow('still in this column');
    await repo.createBucket('work', { title: 'Empty' });
    await repo.deleteBucket('work', 'empty');
    expect((await repo.listBuckets('work')).map((b) => b.name)).toEqual(['todo', 'done']);
  });

  it('renames and deletes projects, deleting only that folder', async () => {
    const renamed = await repo.updateProject('work', { title: 'Office' });
    expect(renamed.title).toBe('Office');
    expect(fs.files.get('Jotter/work/index.md')?.data).toContain('title: Office');

    await repo.deleteProject('work');
    expect(await repo.listProjects()).toEqual([]);
    expect([...fs.files.keys()].filter((f) => f.startsWith('Jotter/work'))).toEqual([]);
  });
});

describe('attachments', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('stores the file below the project attachments folder and records its name', async () => {
    const task = await repo.addAttachment('work', 'a', new File(['hello'], 'note.txt'));

    expect(task.attachments).toEqual(['note.txt']);
    expect(fs.files.get('Jotter/work/attachments/a/note.txt')?.data).toBe(btoa('hello'));
    expect(fs.files.get('Jotter/work/a.md')?.data).toContain('note.txt');
    expect(repo.attachmentUrl('work', 'a', 'note.txt')).toBe('memory://Jotter/work/attachments/a/note.txt');
  });

  it('strips directories from names and does not list a file twice', async () => {
    await repo.addAttachment('work', 'a', new File(['1'], '../../evil.txt'));
    const again = await repo.addAttachment('work', 'a', new File(['2'], 'evil.txt'));

    expect(again.attachments).toEqual(['evil.txt']);
    expect(fs.files.has('Jotter/work/attachments/a/evil.txt')).toBe(true);
  });

  it('removes the file and the reference', async () => {
    await repo.addAttachment('work', 'a', new File(['x'], 'a.png'));
    const task = await repo.removeAttachment('work', 'a', 'a.png');

    expect(task.attachments).toEqual([]);
    expect(fs.files.has('Jotter/work/attachments/a/a.png')).toBe(false);
  });
});

describe('SAF performance and concurrency guards', () => {
  beforeEach(async () => {
    seedDesktopVault(fs);
    await repo.addVault({ name: 'Jotter', path: 'Jotter' });
  });

  it('assigns distinct slugs to concurrent createTask calls with the same title', async () => {
    const [first, second] = await Promise.all([
      repo.createTask('work', { title: 'Buy milk', bucket: 'todo' }),
      repo.createTask('work', { title: 'Buy milk', bucket: 'todo' }),
    ]);

    expect(first.id).not.toBe(second.id);
    expect(fs.files.has(`Jotter/work/${first.id}.md`)).toBe(true);
    expect(fs.files.has(`Jotter/work/${second.id}.md`)).toBe(true);
  });

  it('tracks lastOpenSynced and skips blocking sync when backgroundSync has a warm cache', async () => {
    const syncSpy = vi.spyOn(repo, 'sync');

    await repo.open({ backgroundSync: true });
    expect(repo.lastOpenSynced).toBe(false);
    expect(syncSpy).not.toHaveBeenCalled();

    const freshKv = new MemoryKeyValue();
    const freshRegistry = new VaultRegistry(fs, freshKv);
    await freshRegistry.add({ name: 'Jotter', path: 'Jotter' });
    const freshRepo = new VaultRepository(fs, freshRegistry, (name) => new VaultDb(`fresh-${++counter}:${name}`));
    const freshSyncSpy = vi.spyOn(freshRepo, 'sync');
    await freshRepo.open({ backgroundSync: true });
    expect(freshRepo.lastOpenSynced).toBe(true);
    expect(freshSyncSpy).toHaveBeenCalledTimes(1);
  });

  it('skips removeDir on deleteTask when a task has no attachments, and calls it when it does', async () => {
    const removeDirSpy = vi.spyOn(fs, 'removeDir');

    await repo.deleteTask('work', 'a');
    expect(removeDirSpy).not.toHaveBeenCalled();

    await repo.addAttachment('work', 'b', new File(['hi'], 'note.txt'));
    await repo.deleteTask('work', 'b');
    expect(removeDirSpy).toHaveBeenCalledWith('Jotter/work/attachments/b');
  });

  it('uses the stamp returned by writeText instead of calling fs.stat', async () => {
    const realWrite = fs.writeText.bind(fs);
    const statSpy = vi.spyOn(fs, 'stat');
    vi.spyOn(fs, 'writeText').mockImplementation((async (path: string, data: string) => {
      await realWrite(path, data);
      return { size: data.length, mtime: 123456 };
    }) as unknown as typeof fs.writeText);

    await repo.updateTask('work', 'a', { title: 'Updated report' });
    // Only the pre-write freshness check calls stat(); the post-write stamp comes from writeText()
    expect(statSpy).toHaveBeenCalledTimes(1);
  });

  it('re-reads externally modified task files before writing in updateTask', async () => {
    const path = 'Jotter/work/a.md';
    const current = fs.files.get(path)!;
    const externalBody = `${current.data}Added externally by Syncthing\n`;
    fs.put(path, externalBody);

    const updated = await repo.updateTask('work', 'a', { bucket: 'done' });
    expect(updated.body).toContain('Added externally by Syncthing');
    expect(fs.files.get(path)?.data).toContain('Added externally by Syncthing');
    expect(fs.files.get(path)?.data).toContain('status: done');
  });

  it('exposes the full attachment path for SAF preview and opening', () => {
    expect(repo.fullAttachmentPath('work', 'a', 'photo.png')).toBe('Jotter/work/attachments/a/photo.png');
  });

  it('throws TaskConflictError instead of overwriting when notes changed externally', async () => {
    const path = 'Jotter/work/a.md';
    const current = fs.files.get(path)!;
    const originalBody = (await repo.getTask('work', 'a')).body;
    fs.put(path, `${current.data}External note line\n`);

    await expect(
      repo.updateTask('work', 'a', { body: 'Local edit' }, { expectedBodyHash: await bodyHash(originalBody) })
    ).rejects.toBeInstanceOf(TaskConflictError);

    // File on disk keeps the external note untouched
    expect(fs.files.get(path)?.data).toContain('External note line');
    expect(fs.files.get(path)?.data).not.toContain('Local edit');
  });
});
