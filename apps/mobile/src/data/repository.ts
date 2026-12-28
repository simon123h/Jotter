import {
  parseTaskMarkdown,
  dumpTaskMarkdown,
  parseProjectManifest,
  dumpProjectManifest,
  rollOver,
  DEFAULT_MOBILE_BUCKETS,
  type Task,
  type Project,
  type Bucket,
  type RepeatRule,
  taskSlug,
  RESERVED_TASK_NAMES,
} from '@jotter/vault-format';
import { compareTitles, filterTasks, type TaskFilter } from '@jotter/shared/task-filter';
import { VaultDb, type CachedTask } from './db';
import type { FsPort } from './fs';
import { isSafAvailable, isSafPath } from './safFs';
import { isoDay } from '@jotter/shared/task-filter';
import { VaultRegistry, type Vault } from './vaults';

export interface NewTask {
  title: string;
  /** Defaults to the project's default bucket. */
  bucket?: string;
  body?: string;
  tags?: string[];
  due_date?: string;
  planned_date?: string;
  priority?: string;
  color?: string | null;
  repeat?: RepeatRule;
}

export type TaskUpdate = Partial<Omit<Task, 'id' | 'project_id' | 'created_at' | 'updated_at' | 'extra_frontmatter'>>;

/** SHA-256 hex digest of a task's notes body, used for optimistic locking across mobile and desktop. */
export async function bodyHash(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Thrown by `updateTask` when the file's notes changed on disk since the editor loaded them. */
export class TaskConflictError extends Error {
  readonly remote: Task;

  constructor(remote: Task) {
    super('Task notes changed on disk');
    this.name = 'TaskConflictError';
    this.remote = remote;
  }
}

export interface SyncProgress {
  done: number;
  total: number;
}

export interface SyncResult {
  /** Task files read (new or changed since the last scan). */
  read: number;
  /** Task files that could not be read (for example invalid YAML). They are left untouched. */
  unreadable: string[];
  /** Anything the cache learned from the files: a changed, new or removed task, manifest or project. */
  changed: boolean;
}

const slug = (text: string, fallback: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || fallback;

const NO_INDEX = -1;

const isTaskFile = (entry: { name: string; type: string }) => {
  const lower = entry.name.toLowerCase();
  return entry.type === 'file' && lower.endsWith('.md') && !entry.name.startsWith('.') && lower !== 'index.md' && lower !== 'readme.md';
};

/** A reminder that has not come yet, with what a notification shows. */
export interface UpcomingReminder {
  projectId: string;
  projectTitle: string;
  taskId: string;
  title: string;
  /** Local date-time, `YYYY-MM-DDTHH:mm`. */
  at: string;
}

function toTask(row: CachedTask): Task {
  const { file, size, mtime, ...task } = row;
  return task;
}

/**
 * Reads and writes the open vault: its files are the source of truth, an IndexedDB cache makes listing and
 * filtering fast. Every write goes to the file first, then to the cache.
 */
export class VaultRepository {
  private db: VaultDb | null = null;
  private vault: Vault | null = null;
  private readonly fs: FsPort;
  private readonly registry: VaultRegistry;
  private readonly openDb: (name: string) => VaultDb;
  /** True when the most recent `open()` ran a full `sync()`, so callers avoid an immediate duplicate sync. */
  lastOpenSynced = false;
  /** Slugs reserved by in-flight `createTask()` calls so rapid optimistic quick-adds never collide. */
  private readonly pendingTaskNames = new Set<string>();

  constructor(fs: FsPort, registry: VaultRegistry, openDb: (name: string) => VaultDb = (name) => new VaultDb(name)) {
    this.fs = fs;
    this.registry = registry;
    this.openDb = openDb;
  }

  private current() {
    if (!this.db || !this.vault) throw new Error('No vault is open');
    return { db: this.db, vault: this.vault };
  }

  private projectDir(projectId: string) {
    return `${this.current().vault.path}/${projectId}`;
  }

  // ==========================================
  // VAULTS
  // ==========================================

  listVaults(): Promise<Vault[]> {
    return this.registry.list();
  }

  /** The vault that is open, or null on first launch. */
  activeVault(): Promise<Vault | null> {
    return this.registry.active();
  }

  /** Opens the active vault and scans it (or uses the existing cache when `backgroundSync` is true). */
  async open(options: { backgroundSync?: boolean; onProgress?: (progress: SyncProgress) => void } = {}): Promise<Vault | null> {
    const vault = await this.registry.active();
    this.vault = vault;
    this.db = vault ? this.openDb(`jotter:${vault.id}`) : null;
    this.lastOpenSynced = false;
    if (vault) {
      if (isSafAvailable() && !isSafPath(vault.path)) return vault;
      const hasCache = options.backgroundSync && (await this.db!.projects.count()) > 0;
      if (!hasCache) {
        await this.sync(options.onProgress);
        this.lastOpenSynced = true;
      }
    }
    return vault;
  }

  async addVault(input: { name: string; path: string; create?: boolean; onProgress?: (progress: SyncProgress) => void }): Promise<Vault> {
    const hadActive = this.vault !== null;
    const vault = await this.registry.add({ name: input.name, path: input.path, create: input.create });
    if (!hadActive) await this.open({ onProgress: input.onProgress });
    return vault;
  }

  renameVault(id: string, name: string): Promise<Vault> {
    return this.registry.rename(id, name);
  }

  relinkVault(id: string, path: string): Promise<Vault> {
    return this.registry.relink(id, path);
  }

  async switchVault(id: string): Promise<Vault> {
    const vault = await this.registry.activate(id);
    await this.open();
    return vault;
  }

  /** Forgets a vault and its cache. The folder and its files stay on disk. */
  async removeVault(id: string): Promise<void> {
    const wasOpen = this.vault?.id === id;
    await this.registry.remove(id);
    await this.openDb(`jotter:${id}`).delete();
    if (wasOpen) await this.open();
  }

  // ==========================================
  // SETTINGS (settings.json in the vault, shared with the desktop app)
  // ==========================================

  private settingsWrites: Promise<unknown> = Promise.resolve();

  private async readSettingsFile(path: string): Promise<Record<string, unknown>> {
    if (!(await this.fs.exists(path))) return {};
    const parsed: unknown = JSON.parse(await this.fs.readText(path));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  }

  /** The vault's settings.json as an object. A missing or unreadable file reads as empty. */
  async readSettings(): Promise<Record<string, unknown>> {
    try {
      return await this.readSettingsFile(`${this.current().vault.path}/settings.json`);
    } catch {
      return {};
    }
  }

  /**
   * Changes some keys of settings.json and keeps all others (the desktop app has many more). A file that cannot be
   * read is not overwritten. Writes run one after the other, so two quick changes do not lose each other. The patch can
   * be a function of the settings as they are when the write runs; it answers null to write nothing.
   */
  updateSettings(patch: Record<string, unknown> | ((current: Record<string, unknown>) => Record<string, unknown> | null)): Promise<void> {
    const path = `${this.current().vault.path}/settings.json`;
    const write = this.settingsWrites.then(async () => {
      const current = await this.readSettingsFile(path);
      const change = typeof patch === 'function' ? patch(current) : patch;
      if (!change) return;
      await this.fs.writeText(path, `${JSON.stringify({ ...current, ...change }, null, 2)}\n`);
    });
    this.settingsWrites = write.catch(() => undefined);
    return write;
  }

  // ==========================================
  // SCAN: files -> cache
  // ==========================================

  /** Brings the cache in line with the files. Only files whose size or modification time changed are read. */
  async sync(onProgress?: (progress: SyncProgress) => void): Promise<SyncResult> {
    const { db, vault } = this.current();
    const result: SyncResult = { read: 0, unreadable: [], changed: false };
    const progress: SyncProgress = { done: 0, total: 0 };

    const entries = await this.fs.list(vault.path);
    const projectIds = entries.filter((e) => e.type === 'directory' && !e.name.startsWith('.') && e.name !== 'tasks.db').map((e) => e.name);
    for (const id of projectIds) await this.syncProject(id, result, progress, onProgress);

    for (const cached of await db.projects.toArray()) {
      if (!projectIds.includes(cached.id)) {
        await this.dropProjectCache(cached.id);
        result.changed = true;
      }
    }
    return result;
  }

  private async dropProjectCache(id: string) {
    const { db } = this.current();
    await db.tasks.where('project_id').equals(id).delete();
    await db.buckets.where('project_id').equals(id).delete();
    await db.projects.delete(id);
  }

  private async syncProject(id: string, result: SyncResult, progress: SyncProgress, onProgress?: (progress: SyncProgress) => void) {
    const { db } = this.current();
    const dir = this.projectDir(id);
    const entries = await this.fs.list(dir);
    const taskEntries = entries.filter(isTaskFile);
    progress.total += taskEntries.length;
    onProgress?.({ ...progress });

    // The manifest: a missing one behaves like an empty one and is not written just for reading
    const index = entries.find((e) => e.type === 'file' && e.name === 'index.md');
    const stamp = index ? { size: index.size, mtime: index.mtime } : { size: NO_INDEX, mtime: NO_INDEX };
    const cached = await db.projects.get(id);
    if (!cached || cached.size !== stamp.size || cached.mtime !== stamp.mtime) {
      const { project, buckets } = parseProjectManifest(index ? await this.fs.readText(`${dir}/index.md`) : '', id);
      result.changed = true;
      await db.projects.put({ ...project, ...stamp });
      await db.buckets.where('project_id').equals(id).delete();
      await db.buckets.bulkPut(buckets.map((b) => ({ ...b, project_id: id })));
    }

    const seen = new Set<string>();
    const toRead: Array<{ entry: (typeof taskEntries)[number]; file: string; row: CachedTask | undefined }> = [];
    for (const entry of taskEntries) {
      const file = entry.name.slice(0, -3);
      seen.add(file);
      const row = await db.tasks.where('[project_id+file]').equals([id, file]).first();
      if (row && row.size === entry.size && row.mtime === entry.mtime) {
        progress.done++;
        continue;
      }
      toRead.push({ entry, file, row });
    }
    onProgress?.({ ...progress });

    // Read changed files in small parallel batches to overlap Binder IPC latency during cold sync
    const BATCH = 4;
    for (let i = 0; i < toRead.length; i += BATCH) {
      const batch = toRead.slice(i, i + BATCH);
      await Promise.all(
        batch.map(async ({ entry, file, row }) => {
          try {
            const task = parseTaskMarkdown(await this.fs.readText(`${dir}/${entry.name}`), id, entry.name);
            if (row && row.id !== task.id) await db.tasks.delete([id, row.id]);
            await db.tasks.put({ ...task, file, size: entry.size, mtime: entry.mtime });
            result.read++;
            result.changed = true;
          } catch {
            // Unreadable (invalid YAML, say): never cached, so it can never be edited and overwritten
            result.unreadable.push(`${dir}/${entry.name}`);
            if (row) {
              await db.tasks.delete([id, row.id]);
              result.changed = true;
            }
          } finally {
            progress.done++;
            onProgress?.({ ...progress });
          }
        })
      );
    }
    const gone = await db.tasks
      .where('project_id')
      .equals(id)
      .filter((t) => !seen.has(t.file))
      .delete();
    if (gone > 0) result.changed = true;
  }

  // ==========================================
  // PROJECTS AND BUCKETS
  // ==========================================

  async listProjects(): Promise<Project[]> {
    const { db } = this.current();
    const rows = await db.projects.toArray();

    return rows.map(({ size, mtime, ...project }) => project).sort((a, b) => compareTitles(a.title, b.title));
  }

  async createProject(title: string): Promise<Project> {
    const { db } = this.current();
    const clean = title.trim();
    if (!clean) throw new Error('Project title cannot be empty');

    const base = slug(clean, 'project');
    let id = base;
    for (let n = 2; (await db.projects.get(id)) || (await this.fs.exists(this.projectDir(id))); n++) id = `${base}-${n}`;

    const project: Project = { id, title: clean, created_at: new Date().toISOString() };
    const buckets = DEFAULT_MOBILE_BUCKETS.map((b) => ({ ...b }));
    await this.fs.mkdir(this.projectDir(id));
    await db.projects.put({ ...project, size: NO_INDEX, mtime: NO_INDEX });
    await db.buckets.bulkPut(buckets.map((b) => ({ ...b, project_id: id })));
    await this.persistManifest(id);
    return project;
  }

  async updateProject(
    id: string,
    updates: Partial<Pick<Project, 'title' | 'description' | 'done_clean_period' | 'archived'>>
  ): Promise<Project> {
    const { db } = this.current();
    const existing = await db.projects.get(id);
    if (!existing) throw new Error(`Project ${id} not found`);
    if (updates.title !== undefined && !updates.title.trim()) throw new Error('Project title cannot be empty');
    await db.projects.put({ ...existing, ...updates, title: updates.title?.trim() ?? existing.title });
    await this.persistManifest(id);
    return (await this.listProjects()).find((p) => p.id === id)!;
  }

  /** Deletes the project's folder with all its tasks and attachments. */
  async deleteProject(id: string): Promise<void> {
    await this.fs.removeDir(this.projectDir(id));
    await this.dropProjectCache(id);
  }

  async listBuckets(projectId: string): Promise<Bucket[]> {
    const { db } = this.current();
    const rows = await db.buckets.where('project_id').equals(projectId).toArray();
    return rows.map(({ project_id: _project, ...bucket }) => bucket).sort((a, b) => a.position - b.position);
  }

  async createBucket(projectId: string, input: { title: string; color?: string | null; layout?: Bucket['layout'] }): Promise<Bucket> {
    const { db } = this.current();
    const title = input.title.trim();
    if (!title) throw new Error('Bucket title cannot be empty');
    const existing = await this.listBuckets(projectId);

    const base = slug(title, 'bucket');
    let name = base;
    for (let n = 2; existing.some((b) => b.name === name); n++) name = `${base}-${n}`;

    const bucket: Bucket = {
      name,
      title,
      subtitle: '',
      position: Math.max(0, ...existing.map((b) => b.position)) + 1000,
      color: input.color ?? null,
      layout: input.layout ?? 'list',
      max_tasks: null,
      is_default: false,
    };
    await db.buckets.put({ ...bucket, project_id: projectId });
    await this.persistManifest(projectId);
    return bucket;
  }

  async updateBucket(projectId: string, name: string, updates: Partial<Omit<Bucket, 'name'>>): Promise<Bucket> {
    const { db } = this.current();
    const existing = await db.buckets.get([projectId, name]);
    if (!existing) throw new Error(`Bucket ${name} not found`);
    const updated = { ...existing, ...updates };
    await db.buckets.put(updated);
    await this.persistManifest(projectId);
    const { project_id: _project, ...bucket } = updated;
    return bucket;
  }

  /** Refuses while tasks are still in the bucket, so no task is left pointing at a bucket that is gone. */
  async deleteBucket(projectId: string, name: string): Promise<void> {
    const { db } = this.current();
    const inUse = await db.tasks
      .where('project_id')
      .equals(projectId)
      .filter((t) => t.bucket === name)
      .count();
    if (inUse > 0) throw new Error(`${inUse} task(s) are still in this column. Move or delete them first`);
    await db.buckets.delete([projectId, name]);
    await this.persistManifest(projectId);
  }

  /** Rewrites index.md from the cache. Its body and unknown keys are kept (they live on the project row). */
  private async persistManifest(projectId: string) {
    const { db } = this.current();
    const row = await db.projects.get(projectId);
    if (!row) return;
    const path = `${this.projectDir(projectId)}/index.md`;

    const { size, mtime, ...project } = row;
    await this.fs.writeText(path, dumpProjectManifest(project, await this.listBuckets(projectId)));
    await db.projects.put({ ...row, ...(await this.stamp(path)) });
  }

  // ==========================================
  // TASKS
  // ==========================================

  /** Tasks of one project, or of all projects when `projectId` is null. Sorted by position. */
  async listTasks(projectId: string | null, filter: TaskFilter = {}): Promise<Task[]> {
    const { db } = this.current();
    const rows = projectId === null ? await db.tasks.toArray() : await db.tasks.where('project_id').equals(projectId).toArray();
    return filterTasks(rows, filter)
      .sort((a, b) => a.position - b.position)
      .map(toTask);
  }

  /**
   * The reminders of open tasks in all projects that are due at `from` (`YYYY-MM-DDTHH:mm`, local time) or later,
   * the nearest first. Done and archived tasks do not remind, and neither do the tasks of an archived project.
   */
  async upcomingReminders(from: string, limit = 100): Promise<UpcomingReminder[]> {
    const all = await this.listProjects();
    const projects = new Map(all.map((p) => [p.id, p.title]));
    const shelved = new Set(all.filter((p) => p.archived).map((p) => p.id));
    const found: UpcomingReminder[] = [];
    for (const task of await this.listTasks(null)) {
      if (task.bucket === 'done' || task.bucket === 'archive' || shelved.has(task.project_id)) continue;
      for (const at of task.reminders ?? []) {
        if (at >= from)
          found.push({
            projectId: task.project_id,
            projectTitle: projects.get(task.project_id) ?? task.project_id,
            taskId: task.id,
            title: task.title,
            at,
          });
      }
    }
    return found.sort((a, b) => a.at.localeCompare(b.at) || a.taskId.localeCompare(b.taskId)).slice(0, limit);
  }

  async getTask(projectId: string, id: string): Promise<Task> {
    return toTask(await this.row(projectId, id));
  }

  private async row(projectId: string, id: string): Promise<CachedTask> {
    const row = await this.current().db.tasks.get([projectId, id]);
    if (!row) throw new Error(`Task ${id} not found`);
    return row;
  }

  /**
   * The id of a new task: its title as a slug, made unique among the tasks of the whole vault. The desktop's index
   * keys tasks by id alone (so do its time blocks), so a name that is free in this project but used in another one
   * would still collide there.
   */
  private async reserveTaskName(title: string): Promise<string> {
    const { db } = this.current();
    const known = new Set((await db.tasks.toArray()).map((t) => t.id.toLowerCase()));
    const base = taskSlug(title);
    const isTaken = (name: string) => RESERVED_TASK_NAMES.has(name) || known.has(name) || this.pendingTaskNames.has(name);
    // Reserve synchronously after the DB read so same-tick createTask() calls cannot collide
    let candidate = base;
    while (isTaken(candidate)) {
      candidate = `${base}-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
    }
    this.pendingTaskNames.add(candidate.toLowerCase());
    return candidate;
  }

  async createTask(projectId: string, input: NewTask): Promise<Task> {
    const { db } = this.current();
    const title = input.title.trim();
    if (!title) throw new Error('Task title cannot be empty');
    if (!(await db.projects.get(projectId))) throw new Error(`Project ${projectId} not found`);

    const buckets = await this.listBuckets(projectId);
    const bucket = input.bucket || (buckets.find((b) => b.is_default) ?? buckets[0])?.name || 'todo';
    const inBucket = await db.tasks
      .where('project_id')
      .equals(projectId)
      .filter((t) => t.bucket === bucket)
      .toArray();
    const now = new Date().toISOString();
    const id = await this.reserveTaskName(title);

    const task: Task = {
      id,
      project_id: projectId,
      title,
      bucket,
      position: Math.max(0, ...inBucket.map((t) => t.position)) + 1000,
      tags: input.tags ?? [],
      attachments: [],
      body: input.body ?? '',
      due_date: input.due_date,
      planned_date: input.planned_date,
      priority: input.priority,
      color: input.color ?? undefined,
      repeat: input.repeat,
      created_at: now,
      updated_at: now,
      extra_frontmatter: {},
    };
    try {
      await this.writeTask(task, id);
      return task;
    } finally {
      this.pendingTaskNames.delete(id.toLowerCase());
    }
  }

  async updateTask(projectId: string, id: string, updates: TaskUpdate, options?: { expectedBodyHash?: string }): Promise<Task> {
    const row = await this.row(projectId, id);
    if (updates.title !== undefined && !updates.title.trim()) throw new Error('Task title cannot be empty');
    let current = toTask(row);
    // If another app (e.g. Syncthing) modified the file since our last scan, re-read it first so we don't clobber its changes
    const path = `${this.projectDir(projectId)}/${row.file}.md`;
    try {
      const live = await this.fs.stat(path);
      if (row.size !== NO_INDEX && (live.size !== row.size || live.mtime !== row.mtime)) {
        current = parseTaskMarkdown(await this.fs.readText(path), projectId, `${row.file}.md`);
        // Optimistic lock for notes: don't silently overwrite external body edits when the editor started from an older body hash
        if (
          updates.body !== undefined &&
          options?.expectedBodyHash !== undefined &&
          (await bodyHash(current.body)) !== options.expectedBodyHash
        ) {
          await this.current().db.tasks.put({ ...current, file: row.file, size: live.size, mtime: live.mtime });
          throw new TaskConflictError(current);
        }
      }
    } catch (err) {
      if (err instanceof TaskConflictError) throw err;
      // File missing or unreadable: keep the cached copy
    }
    const edited: Task = { ...current, ...updates, updated_at: new Date().toISOString() };
    // Moving a recurring task into Done rolls it over instead: it stays where it is and comes back on its next day
    const completes = !!current.repeat && updates.bucket === 'done' && current.bucket !== 'done';
    const task = completes
      ? rollOver({ ...edited, bucket: current.bucket, position: current.position }, isoDay(), current.bucket, current.bucket)
      : edited;
    await this.writeTask(task, row.file);
    return task;
  }

  moveTask(projectId: string, id: string, bucket: string, position: number): Promise<Task> {
    return this.updateTask(projectId, id, { bucket, position });
  }

  async deleteTask(projectId: string, id: string): Promise<void> {
    const row = await this.row(projectId, id);
    await this.fs.remove(`${this.projectDir(projectId)}/${row.file}.md`);
    // Skip folder scan when the task has no attachments
    if (row.attachments?.length) {
      await this.fs.removeDir(`${this.projectDir(projectId)}/attachments/${id}`);
    }
    await this.current().db.tasks.delete([projectId, id]);
  }

  /**
   * Moves a task, with its attachments, into another project. It keeps its bucket when the target has one of that
   * name, otherwise it goes to the target's default bucket, and lands at the end of it. The new file is written
   * first and the old one removed last, so a failure in between leaves a copy, never a loss.
   */
  async moveToProject(projectId: string, id: string, targetProjectId: string): Promise<Task> {
    const { db } = this.current();
    const row = await this.row(projectId, id);
    if (projectId === targetProjectId) return toTask(row);
    if (!(await db.projects.get(targetProjectId))) throw new Error(`Project ${targetProjectId} not found`);

    const buckets = await this.listBuckets(targetProjectId);
    const bucket = buckets.some((b) => b.name === row.bucket)
      ? row.bucket
      : ((buckets.find((b) => b.is_default) ?? buckets[0])?.name ?? row.bucket);
    const inBucket = await db.tasks
      .where('project_id')
      .equals(targetProjectId)
      .filter((t) => t.bucket === bucket)
      .toArray();
    const newPath = `${this.projectDir(targetProjectId)}/${row.file}.md`;
    if (await this.fs.exists(newPath)) throw new Error('A task with the same id is already in that project');

    const task: Task = {
      ...toTask(row),
      project_id: targetProjectId,
      bucket,
      position: Math.max(0, ...inBucket.map((t) => t.position)) + 1000,
      updated_at: new Date().toISOString(),
    };
    await this.fs.writeText(newPath, dumpTaskMarkdown(task));

    const oldAttachments = `${this.projectDir(projectId)}/attachments/${id}`;
    if (await this.fs.exists(oldAttachments)) await this.fs.rename(oldAttachments, `${this.projectDir(targetProjectId)}/attachments/${id}`);

    await this.fs.remove(`${this.projectDir(projectId)}/${row.file}.md`);
    await db.tasks.delete([projectId, id]);
    await db.tasks.put({ ...task, file: row.file, ...(await this.stamp(newPath)) });
    return task;
  }

  private async writeTask(task: Task, file: string) {
    const { db } = this.current();
    const path = `${this.projectDir(task.project_id)}/${file}.md`;
    const written = await this.fs.writeText(path, dumpTaskMarkdown(task));
    // What is written is in the new form: the file is no longer one that the scan must read again
    const stamp = written ?? (await this.stamp(path));
    await db.tasks.put({ ...task, file, ...stamp });
  }

  /**
   * Size and modification time of a file just written, for the cache. They are only bookkeeping: when the file cannot
   * be statted (a sync tool replaced it that moment), the stamp matches nothing, so the next scan reads it again.
   */
  private async stamp(path: string): Promise<{ size: number; mtime: number }> {
    try {
      return await this.fs.stat(path);
    } catch {
      return { size: NO_INDEX, mtime: NO_INDEX };
    }
  }

  // ==========================================
  // ATTACHMENTS
  // ==========================================

  private attachmentPath(projectId: string, taskId: string, name: string) {
    return `${this.projectDir(projectId)}/attachments/${taskId}/${name}`;
  }

  /** Keeps only the file name: no directories, no traversal. */
  private safeName(name: string): string {
    const base = name.split(/[\\/]/).pop()?.trim() ?? '';
    if (!base || base === '.' || base === '..') throw new Error('Invalid attachment file name');
    return base;
  }

  async addAttachment(projectId: string, taskId: string, file: File): Promise<Task> {
    const task = await this.getTask(projectId, taskId);
    const name = this.safeName(file.name || 'attachment');
    await this.fs.writeBase64(this.attachmentPath(projectId, taskId, name), await readAsBase64(file));
    const attachments = task.attachments.includes(name) ? task.attachments : [...task.attachments, name];
    return this.updateTask(projectId, taskId, { attachments });
  }

  async removeAttachment(projectId: string, taskId: string, name: string): Promise<Task> {
    const task = await this.getTask(projectId, taskId);
    const clean = this.safeName(name);
    await this.fs.remove(this.attachmentPath(projectId, taskId, clean));
    return this.updateTask(projectId, taskId, { attachments: task.attachments.filter((a) => a !== clean) });
  }

  attachmentUrl(projectId: string, taskId: string, name: string): string {
    return this.fs.fileUrl(this.attachmentPath(projectId, taskId, name));
  }

  fullAttachmentPath(projectId: string, taskId: string, name: string): string {
    return this.attachmentPath(projectId, taskId, name);
  }
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}
