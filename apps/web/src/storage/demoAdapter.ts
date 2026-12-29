import { filterTasks } from '@jotter/shared/task-filter';
import type {
  UpcomingReminder,
  Task,
  Bucket,
  Project,
  TaskFilterParams,
  SystemInfo,
  CanvasDocument,
  CanvasMeta,
  AppSettings,
  GitCommit,
  Timeblock,
  Vault,
} from '@/types';
import type { StorageAdapter } from './types';
import { appVersion } from '@/platform';

// ==========================================
// LOCAL STORAGE MOCK CLIENT (DEMO MODE)
// ==========================================

/** Raised whenever the seed data changes: a visitor with an older copy gets the new demo (and loses their edits once). */
const DEMO_SEED_VERSION = 2;
const DEMO_SEED_VERSION_KEY = 'jotter_demo_seed_version';
const DEMO_KEY_PREFIXES = ['jotter_demo_', 'jotter-demo-'];

/** Forgets everything the demo stored in this browser: the next read seeds the initial state again. */
export function clearDemoData() {
  for (const key of Object.keys(localStorage)) {
    if (DEMO_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) localStorage.removeItem(key);
  }
}

/** Back to the initial state of the demo, and the page reloaded so that every store reads it again. */
export function resetDemo() {
  clearDemoData();
  window.location.reload();
}

function seedDemoData() {
  if (localStorage.getItem(DEMO_SEED_VERSION_KEY) === String(DEMO_SEED_VERSION)) return;
  clearDemoData();
  localStorage.setItem(DEMO_SEED_VERSION_KEY, String(DEMO_SEED_VERSION));

  const now = new Date().toISOString();

  const projects: Project[] = [
    {
      id: 'demo-project',
      title: 'Demo Project',
      created_at: now,
      done_clean_period: null,
    },
    { id: 'reading-list', title: 'Reading list', created_at: now, done_clean_period: null },
    { id: 'summer-trip', title: 'Summer trip', created_at: now, done_clean_period: null, archived: true },
  ];
  localStorage.setItem('jotter_demo_projects', JSON.stringify(projects));

  const bucketsMap: Record<string, Bucket[]> = {
    'demo-project': [
      { name: 'backlog', title: 'Backlog', subtitle: 'Ideas and incoming items', position: 1000.0, is_default: true },
      { name: 'todo', title: 'To Do', subtitle: 'Ready to work on', position: 2000.0, is_default: false },
      {
        name: 'in-progress',
        title: 'In Progress',
        subtitle: 'At most three at a time',
        position: 3000.0,
        is_default: false,
        max_tasks: 3,
      },
      { name: 'done', title: 'Done', subtitle: 'Completed tasks', position: 4000.0, is_default: false, color: 'green' },
    ],
    'reading-list': [
      { name: 'inbox', title: 'Inbox', subtitle: 'Saved links', position: 1000.0, is_default: true },
      { name: 'to-read', title: 'To read', subtitle: '', position: 2000.0, is_default: false },
      { name: 'done', title: 'Done', subtitle: '', position: 3000.0, is_default: false, color: 'green' },
    ],
    'summer-trip': [
      { name: 'todo', title: 'To Do', subtitle: '', position: 1000.0, is_default: true },
      { name: 'done', title: 'Done', subtitle: '', position: 2000.0, is_default: false, color: 'green' },
    ],
  };
  localStorage.setItem('jotter_demo_buckets', JSON.stringify(bucketsMap));

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const nextWeekStr = nextWeek.toISOString().split('T')[0];

  const nextMonth = new Date();
  nextMonth.setDate(nextMonth.getDate() + 30);
  const monthStr = nextMonth.toISOString().split('T')[0];

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  const tasksMap: Record<string, Task[]> = {
    'demo-project': [
      {
        id: '1',
        project_id: 'demo-project',
        title: 'Finalize API rate limiting',
        bucket: 'todo',
        position: 1000,
        tags: ['backend', 'v1'],
        attachments: [],
        body: 'Configure per-token rate limits before the public release.\n\n- [x] Add sliding-window middleware\n- [ ] Document headers in OpenAPI spec\n- [ ] Verify burst handling under load',
        due_date: nextWeekStr,
        priority: 'medium',
        created_at: now,
        updated_at: now,
      },
      {
        id: '2',
        project_id: 'demo-project',
        title: 'Audit OAuth token refresh flow',
        bucket: 'backlog',
        position: 2000,
        tags: ['security'],
        attachments: [],
        body: 'Review refresh token rotation and expiry edge cases.',
        due_date: tomorrowStr,
        priority: 'high',
        created_at: now,
        updated_at: now,
      },
      {
        id: '3',
        project_id: 'demo-project',
        title: 'Write migration guide for v2.0',
        bucket: 'backlog',
        position: 1000,
        tags: ['docs'],
        attachments: [],
        body: 'Cover breaking frontmatter changes and the new CLI flags.',
        priority: 'low',
        created_at: now,
        updated_at: now,
      },
      {
        id: '4',
        project_id: 'demo-project',
        title: 'Update dependencies & run audit',
        bucket: 'done',
        position: 1000,
        tags: ['chore'],
        attachments: [],
        body: 'Updated lockfiles and verified all unit and integration tests pass.',
        priority: 'medium',
        created_at: now,
        updated_at: now,
        due_date: '',
        color: null,
      },
      {
        id: '01KTD0KVDH5P44EDDS2347A2FT',
        project_id: 'demo-project',
        title: 'Fix mobile drawer swipe gesture',
        bucket: 'in-progress',
        position: 1000,
        tags: ['mobile'],
        attachments: [],
        body: '',
        color: null,
        created_at: now,
        updated_at: now,
        due_date: '',
        priority: 'high',
      },
      {
        id: '01KTD0SASJPTVZ0Y7R6KSEFYJR',
        project_id: 'demo-project',
        title: 'Benchmark SQLite FTS5 query latency',
        bucket: 'todo',
        position: 2000,
        tags: ['perf'],
        attachments: [],
        body: 'Measure search response times across 1,000+ tasks.\n\n- [x] Seed 1,000 test tasks\n- [ ] Profile prefix queries\n- [ ] Compare cold vs warm cache',
        color: 'yellow',
        created_at: now,
        updated_at: now,
        due_date: tomorrowStr,
        priority: 'high',
      },
      {
        id: '7',
        project_id: 'demo-project',
        title: 'Water the plants (planned for next month)',
        bucket: 'todo',
        position: 3000,
        tags: ['demo'],
        attachments: [],
        body: 'A task planned far ahead stays in its own column and is hidden until then. Change *Show planned tasks up to* on the board to see it, or open the task and change the date.',
        planned_date: monthStr,
        created_at: now,
        updated_at: now,
      },
    ],
    'reading-list': [
      {
        id: 'r1',
        project_id: 'reading-list',
        title: 'Links are tasks, too 🔗',
        bucket: 'inbox',
        position: 1000,
        tags: ['demo', 'guide'],
        attachments: [],
        body: 'A task whose title or notes hold a web address is a bookmark: its domain shows on the card and opens the page. Nothing special is stored, the address is plain text in the Markdown file.\n\nTry it: create a task with `https://obsidian.md` in the title. Jotter says **Already saved** and names the task below.\n\nOn Android, a link shared from the browser becomes a task, and its title is read from the page.',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'r2',
        project_id: 'reading-list',
        title: 'Obsidian: a second brain in Markdown',
        bucket: 'inbox',
        position: 2000,
        tags: ['tools', 'markdown'],
        attachments: [],
        body: 'https://obsidian.md\n\nJotter vaults open in Obsidian: every task is a Markdown file.',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'r3',
        project_id: 'reading-list',
        title: 'https://en.wikipedia.org/wiki/Kanban',
        bucket: 'to-read',
        position: 1000,
        tags: ['background'],
        attachments: [],
        body: '',
        priority: 'low',
        created_at: now,
        updated_at: now,
      },
      {
        id: 'r4',
        project_id: 'reading-list',
        title: 'The Jotter documentation',
        bucket: 'to-read',
        position: 2000,
        tags: ['jotter'],
        attachments: [],
        body: 'https://simon123h.github.io/Jotter/\n\n- [x] Quick start\n- [ ] Search and filters\n- [ ] The vault format',
        priority: 'medium',
        created_at: now,
        updated_at: now,
      },
    ],
    'summer-trip': [
      {
        id: 't1',
        project_id: 'summer-trip',
        title: 'Book the ferry',
        bucket: 'todo',
        position: 1000,
        tags: ['travel'],
        attachments: [],
        body: 'This project is archived: it is out of the project list, the "all" view, reminders and the MCP server, but nothing is deleted. Restore it from the project settings.',
        created_at: now,
        updated_at: now,
      },
    ],
  };
  localStorage.setItem('jotter_demo_tasks', JSON.stringify(tasksMap));
}

function getDemoProjects(): Project[] {
  seedDemoData();
  const data = localStorage.getItem('jotter_demo_projects');
  return data ? JSON.parse(data) : [];
}

function saveDemoProjects(projects: Project[]) {
  localStorage.setItem('jotter_demo_projects', JSON.stringify(projects));
}

function getDemoBucketsMap(): Record<string, Bucket[]> {
  seedDemoData();
  const data = localStorage.getItem('jotter_demo_buckets');
  return data ? JSON.parse(data) : {};
}

function saveDemoBucketsMap(map: Record<string, Bucket[]>) {
  localStorage.setItem('jotter_demo_buckets', JSON.stringify(map));
}

function getDemoTasksMap(): Record<string, Task[]> {
  seedDemoData();
  const data = localStorage.getItem('jotter_demo_tasks');
  return data ? JSON.parse(data) : {};
}

function saveDemoTasksMap(map: Record<string, Task[]>) {
  localStorage.setItem('jotter_demo_tasks', JSON.stringify(map));
}

function pruneDemoTasks(projectId: string) {
  const projects = getDemoProjects();
  const proj = projects.find((p) => p.id === projectId);
  if (!proj || !proj.done_clean_period) return;

  const cleanPeriod = proj.done_clean_period;
  const tasksMap = getDemoTasksMap();
  const projectTasks = tasksMap[projectId] || [];

  const prunedTasks: Task[] = [];
  const now = new Date();

  for (const t of projectTasks) {
    if (t.bucket === 'done') {
      const dateToCheckStr = t.updated_at || t.created_at;
      if (dateToCheckStr) {
        try {
          const updatedDate = new Date(dateToCheckStr);
          const diffTime = Math.abs(now.getTime() - updatedDate.getTime());
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          if (diffDays >= cleanPeriod) {
            continue;
          }
        } catch {
          // ignore date parsing error
        }
      }
    }
    prunedTasks.push(t);
  }

  tasksMap[projectId] = prunedTasks;
  saveDemoTasksMap(tasksMap);
}

async function getProjects(): Promise<Project[]> {
  return getDemoProjects();
}

async function createProject(title: string): Promise<Project> {
  const id = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const newProj: Project = {
    id: id || 'project-' + Date.now(),
    title,
    created_at: new Date().toISOString(),
    done_clean_period: null,
  };
  const projects = getDemoProjects();
  if (projects.some((p) => p.id === newProj.id)) {
    throw new Error(`Project with ID '${newProj.id}' already exists.`);
  }
  projects.push(newProj);
  saveDemoProjects(projects);

  const bucketsMap = getDemoBucketsMap();
  bucketsMap[newProj.id] = [
    { name: 'backlog', title: 'Backlog', subtitle: '', position: 1000.0, is_default: true },
    { name: 'todo', title: 'To Do', subtitle: '', position: 2000.0, is_default: false },
    { name: 'in-progress', title: 'In Progress', subtitle: '', position: 3000.0, is_default: false },
    { name: 'done', title: 'Done', subtitle: '', position: 4000.0, is_default: false },
  ];
  saveDemoBucketsMap(bucketsMap);

  return newProj;
}

async function updateProject(
  id: string,
  updates: { title?: string; done_clean_period?: number | null; archived?: boolean }
): Promise<Project> {
  const projects = getDemoProjects();
  const idx = projects.findIndex((p) => p.id === id);
  if (idx !== -1) {
    projects[idx] = { ...projects[idx], ...updates };
    saveDemoProjects(projects);
    return projects[idx];
  }
  throw new Error('Project not found');
}

async function deleteProject(id: string): Promise<void> {
  const projects = getDemoProjects();
  if (projects.length <= 1) {
    throw new Error('Cannot delete the last remaining project.');
  }
  const filtered = projects.filter((p) => p.id !== id);
  saveDemoProjects(filtered);

  const bucketsMap = getDemoBucketsMap();
  delete bucketsMap[id];
  saveDemoBucketsMap(bucketsMap);

  const tasksMap = getDemoTasksMap();
  delete tasksMap[id];
  saveDemoTasksMap(tasksMap);
}

async function getTasks(projectId: string, filters?: TaskFilterParams): Promise<Task[]> {
  pruneDemoTasks(projectId);
  let list = getDemoTasksMap()[projectId] || [];

  if (filters) list = filterTasks(list, filters);

  return [...list].sort((a, b) => a.position - b.position);
}

async function getTask(projectId: string, id: string): Promise<Task> {
  const list = getDemoTasksMap()[projectId] || [];
  const t = list.find((x) => x.id === id);
  if (t) return t;
  throw new Error(`Task with ID ${id} not found in project '${projectId}'`);
}

async function createTask(
  projectId: string,
  task: {
    title: string;
    bucket: string;
    tags?: string[];
    body?: string;
    due_date?: string;
    planned_date?: string;
    priority?: string;
    color?: string | null;
    repeat?: Task['repeat'];
    reminders?: string[];
  }
): Promise<Task> {
  const tasksMap = getDemoTasksMap();
  const list = tasksMap[projectId] || [];

  const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let ts = Date.now();
  let tsStr = '';
  for (let i = 0; i < 10; i++) {
    tsStr = ENCODING[ts % 32] + tsStr;
    ts = Math.floor(ts / 32);
  }
  let randStr = '';
  for (let i = 0; i < 16; i++) {
    randStr += ENCODING[Math.floor(Math.random() * 32)];
  }
  const newId = tsStr + randStr;

  const now = new Date().toISOString();

  const bucketTasks = list.filter((t) => t.bucket === task.bucket);
  let pos = 1000.0;
  if (bucketTasks.length > 0) {
    pos = Math.max(...bucketTasks.map((t) => t.position)) + 1000.0;
  }

  const newTask: Task = {
    id: newId,
    project_id: projectId,
    title: task.title,
    bucket: task.bucket,
    position: pos,
    tags: (task.tags || []).map((t) => t.toLowerCase()),
    attachments: [],
    body: task.body || '',
    due_date: task.due_date,
    planned_date: task.planned_date,
    priority: task.priority,
    color: task.color || null,
    repeat: task.repeat,
    reminders: task.reminders?.length ? [...task.reminders] : undefined,
    created_at: now,
    updated_at: now,
  };

  list.push(newTask);
  tasksMap[projectId] = list;
  saveDemoTasksMap(tasksMap);

  return newTask;
}

async function updateTask(projectId: string, id: string, task: Partial<Task>): Promise<Task> {
  if (projectId === '__proto__' || projectId === 'constructor' || projectId === 'prototype') {
    throw new Error('Invalid key');
  }
  const tasksMap = getDemoTasksMap();
  const list = tasksMap[projectId] || [];
  const idx = list.findIndex((t) => t.id === id);
  if (idx !== -1) {
    const now = new Date().toISOString();
    const updatedBucket = task.bucket || list[idx].bucket;
    list[idx] = {
      ...list[idx],
      ...task,
      bucket: updatedBucket,
      updated_at: now,
      tags: task.tags ? task.tags.map((t) => t.toLowerCase()) : list[idx].tags,
    };
    tasksMap[projectId] = list;
    saveDemoTasksMap(tasksMap);
    return list[idx];
  }
  throw new Error('Task not found');
}

async function moveTask(projectId: string, id: string, bucket: string, position: number): Promise<Task> {
  const tasksMap = getDemoTasksMap();
  const list = tasksMap[projectId] || [];
  const idx = list.findIndex((t) => t.id === id);
  if (idx !== -1) {
    const now = new Date().toISOString();
    list[idx].bucket = bucket;
    list[idx].position = position;
    list[idx].updated_at = now;
    tasksMap[projectId] = list;
    saveDemoTasksMap(tasksMap);
    return list[idx];
  }
  throw new Error('Task not found');
}

async function deleteTask(projectId: string, id: string): Promise<void> {
  const tasksMap = getDemoTasksMap();
  const list = tasksMap[projectId] || [];
  tasksMap[projectId] = list.filter((t) => t.id !== id);
  saveDemoTasksMap(tasksMap);
}

async function getBuckets(projectId: string): Promise<Bucket[]> {
  const bucketsMap = getDemoBucketsMap();
  if (!bucketsMap[projectId]) {
    bucketsMap[projectId] = [
      { name: 'backlog', title: 'Backlog', subtitle: '', position: 1000.0, is_default: true },
      { name: 'todo', title: 'To Do', subtitle: '', position: 2000.0, is_default: false },
      { name: 'in-progress', title: 'In Progress', subtitle: '', position: 3000.0, is_default: false },
      { name: 'done', title: 'Done', subtitle: '', position: 4000.0, is_default: false },
    ];
    saveDemoBucketsMap(bucketsMap);
  }
  return [...bucketsMap[projectId]].sort((a, b) => a.position - b.position);
}

async function createBucket(
  projectId: string,
  title: string,
  subtitle?: string,
  color?: string | null,
  layout?: 'list' | 'grid-2' | 'grid-3',
  max_tasks?: number | null
): Promise<Bucket> {
  if (!title) {
    throw new Error('Title is required');
  }
  const bucketsMap = getDemoBucketsMap();
  const list = bucketsMap[projectId] || [];

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const name = slug || 'column-' + Date.now();

  if (list.some((b) => b.name === name)) {
    throw new Error(`A column with a similar name '${name}' already exists.`);
  }

  let pos = 1000.0;
  if (list.length > 0) {
    pos = Math.max(...list.map((b) => b.position)) + 1000.0;
  }

  const newBucket: Bucket = {
    name,
    title,
    subtitle: subtitle || '',
    position: pos,
    color: color || null,
    layout: layout || 'list',
    max_tasks: max_tasks || null,
    is_default: false,
  };

  list.push(newBucket);
  bucketsMap[projectId] = list;
  saveDemoBucketsMap(bucketsMap);

  return newBucket;
}

async function updateBucket(projectId: string, name: string, bucketUpdates: Partial<Bucket>): Promise<Bucket> {
  if (projectId === '__proto__' || projectId === 'constructor' || projectId === 'prototype') {
    throw new Error('Invalid key');
  }
  const bucketsMap = getDemoBucketsMap();
  const list = bucketsMap[projectId] || [];
  const idx = list.findIndex((b) => b.name === name);
  if (idx !== -1) {
    if (bucketUpdates.is_default) {
      list.forEach((b) => (b.is_default = false));
    }
    list[idx] = { ...list[idx], ...bucketUpdates };
    bucketsMap[projectId] = list;
    saveDemoBucketsMap(bucketsMap);
    return list[idx];
  }
  throw new Error('Column not found');
}

async function deleteBucket(projectId: string, name: string): Promise<void> {
  const bucketsMap = getDemoBucketsMap();
  const list = bucketsMap[projectId] || [];
  bucketsMap[projectId] = list.filter((b) => b.name !== name);
  saveDemoBucketsMap(bucketsMap);
}

async function syncSystem(): Promise<{ status: string; synchronized_tasks: number }> {
  const projects = getDemoProjects();
  projects.forEach((p) => {
    pruneDemoTasks(p.id);
  });
  return { status: 'success', synchronized_tasks: 0 };
}

async function getSystemInfo(): Promise<SystemInfo> {
  return {
    version: `${appVersion} (demo)`,
    data_dir: '/demo-local-storage',
  };
}

// ==========================================
// DEMO CANVAS API
// ==========================================

const DEMO_CANVAS_PREFIX = 'jotter_demo_canvas_';

async function getCanvases(projectId: string): Promise<CanvasMeta[]> {
  const key = `${DEMO_CANVAS_PREFIX}${projectId}_list`;
  const data = localStorage.getItem(key);
  if (!data) {
    const defaultList: CanvasMeta[] = [{ id: 'main', title: 'main' }];
    localStorage.setItem(key, JSON.stringify(defaultList));
    return defaultList;
  }
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

async function getCanvas(projectId: string, canvasId: string): Promise<CanvasDocument> {
  const key = `${DEMO_CANVAS_PREFIX}${projectId}_doc_${canvasId}`;
  const data = localStorage.getItem(key);
  if (!data) {
    return { nodes: [], edges: [] };
  }
  try {
    return JSON.parse(data);
  } catch {
    return { nodes: [], edges: [] };
  }
}

async function saveCanvas(projectId: string, canvasId: string, doc: CanvasDocument): Promise<CanvasDocument> {
  const key = `${DEMO_CANVAS_PREFIX}${projectId}_doc_${canvasId}`;
  localStorage.setItem(key, JSON.stringify(doc));

  const listKey = `${DEMO_CANVAS_PREFIX}${projectId}_list`;
  const list = await getCanvases(projectId);
  if (!list.some((c) => c.id === canvasId)) {
    list.push({ id: canvasId, title: canvasId });
    localStorage.setItem(listKey, JSON.stringify(list));
  }
  return doc;
}

async function deleteCanvas(projectId: string, canvasId: string): Promise<void> {
  const key = `${DEMO_CANVAS_PREFIX}${projectId}_doc_${canvasId}`;
  localStorage.removeItem(key);

  const listKey = `${DEMO_CANVAS_PREFIX}${projectId}_list`;
  const list = await getCanvases(projectId);
  const updated = list.filter((c) => c.id !== canvasId);
  localStorage.setItem(listKey, JSON.stringify(updated));
}

// ==========================================
// DEMO SETTINGS & TIMEBLOCKS
// ==========================================

const DEMO_SETTINGS_KEY = 'jotter-demo-settings';
const DEFAULT_DEMO_SETTINGS: AppSettings = {
  hideDoneColumn: true,
  hideArchiveColumn: true,
  planningHorizon: 'today',
  isSidebarOpen: true,
  currentTheme: 'nordic-light',
  thresholdDays: 7,
  pinnedProjectIds: [],
  captureProjectId: null,
  sortBy: 'alpha',
  hideAddTaskButton: true,
  hideShortcutHints: false,
  highlightPriorityCards: true,
  projectOrder: [],
};

async function getSettings(): Promise<AppSettings> {
  const stored = localStorage.getItem(DEMO_SETTINGS_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      return { ...DEFAULT_DEMO_SETTINGS };
    }
  }
  return { ...DEFAULT_DEMO_SETTINGS };
}

const DEMO_TIMEBLOCKS_KEY = 'jotter_demo_timeblocks';

function loadTimeblocks(): Timeblock[] {
  try {
    return JSON.parse(localStorage.getItem(DEMO_TIMEBLOCKS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveTimeblocks(blocks: Timeblock[]) {
  localStorage.setItem(DEMO_TIMEBLOCKS_KEY, JSON.stringify(blocks));
}

function requireTimeblock(blocks: Timeblock[], id: string): Timeblock {
  const block = blocks.find((b) => b.id === id);
  if (!block) throw new Error(`Timeblock ${id} not found`);
  return block;
}

// ==========================================
// ADAPTER
// ==========================================

/** Browser-only storage backed by localStorage, used by the static demo. */
export class DemoStorageAdapter implements StorageAdapter {
  async checkStatus(): Promise<boolean> {
    return true;
  }

  getProjects = getProjects;
  createProject = createProject;
  updateProject = updateProject;
  deleteProject = deleteProject;

  async getAllTasks(filters?: TaskFilterParams): Promise<Task[]> {
    const projects = (await getProjects()).filter((p) => !p.archived);
    const lists = await Promise.all(projects.map((p) => getTasks(p.id, filters)));
    return lists.flat();
  }
  async getUpcomingReminders(after: string): Promise<UpcomingReminder[]> {
    const projects = await getProjects();
    const found: UpcomingReminder[] = [];
    for (const project of projects) {
      if (project.archived) continue;
      for (const task of await getTasks(project.id)) {
        if (task.bucket === 'done' || task.bucket === 'archive') continue;
        for (const at of task.reminders ?? []) {
          if (at >= after) found.push({ project_id: project.id, project_title: project.title, task_id: task.id, title: task.title, at });
        }
      }
    }
    return found.sort((a, b) => a.at.localeCompare(b.at));
  }
  getTasks = getTasks;
  getTask = getTask;
  createTask = createTask;
  updateTask = updateTask;
  moveTask = moveTask;
  deleteTask = deleteTask;

  async uploadAttachment(): Promise<Task> {
    throw new Error('Attachments not supported in demo mode');
  }
  async deleteAttachment(): Promise<Task> {
    throw new Error('Attachments not supported in demo mode');
  }

  getBuckets = getBuckets;
  createBucket = createBucket;
  updateBucket = updateBucket;
  deleteBucket = deleteBucket;

  getSettings = getSettings;
  async saveSettings(settings: AppSettings): Promise<void> {
    localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(settings));
  }

  async getTimeblocks(params?: { startDate?: string; endDate?: string }): Promise<Timeblock[]> {
    return loadTimeblocks().filter(
      (b) => (!params?.startDate || b.date >= params.startDate) && (!params?.endDate || b.date <= params.endDate)
    );
  }
  async getTimeblock(id: string): Promise<Timeblock> {
    return requireTimeblock(loadTimeblocks(), id);
  }
  async createTimeblock(timeblock: Omit<Timeblock, 'id'>): Promise<Timeblock> {
    const blocks = loadTimeblocks();
    const created: Timeblock = { ...timeblock, id: `demo-tb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    blocks.push(created);
    saveTimeblocks(blocks);
    return created;
  }
  async updateTimeblock(id: string, updates: Partial<Timeblock>): Promise<Timeblock> {
    const blocks = loadTimeblocks();
    const block = requireTimeblock(blocks, id);
    Object.assign(block, updates, { id });
    saveTimeblocks(blocks);
    return block;
  }
  async deleteTimeblock(id: string): Promise<void> {
    saveTimeblocks(loadTimeblocks().filter((b) => b.id !== id));
  }
  async allocateTaskToTimeblock(timeblockId: string, taskId: string, action: 'add' | 'remove' = 'add'): Promise<Timeblock> {
    const blocks = loadTimeblocks();
    const block = requireTimeblock(blocks, timeblockId);
    const ids = new Set(block.task_ids);
    if (action === 'add') ids.add(taskId);
    else ids.delete(taskId);
    block.task_ids = [...ids];
    saveTimeblocks(blocks);
    return block;
  }

  getCanvases = getCanvases;
  getCanvas = getCanvas;
  saveCanvas = saveCanvas;
  deleteCanvas = deleteCanvas;

  syncSystem = syncSystem;
  getSystemInfo = getSystemInfo;
  // The demo has a single built-in vault; managing vaults is not supported
  private demoVault(): Vault {
    return { id: 'demo', name: 'Demo', path: '/demo-local-storage', is_active: true, is_git: false, created_at: '' };
  }
  async getVaults(): Promise<Vault[]> {
    return [this.demoVault()];
  }
  async getActiveVault(): Promise<Vault> {
    return this.demoVault();
  }
  async switchVault(): Promise<Vault> {
    return this.demoVault();
  }
  async getGitHistory(): Promise<GitCommit[]> {
    return [];
  }
  async restoreCommit(): Promise<{ synchronized_tasks: number }> {
    return { synchronized_tasks: 0 };
  }
}
