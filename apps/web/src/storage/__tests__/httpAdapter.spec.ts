import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpStorageAdapter, TaskConflictError } from '../httpAdapter';
import { isServerOnline } from '../connectionState';

describe('HttpStorageAdapter', () => {
  let adapter: HttpStorageAdapter;
  let fetchMock: any;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock;
    isServerOnline.value = true;
    adapter = new HttpStorageAdapter();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('checkStatus', () => {
    it('sets isServerOnline to true if status check returns 200', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
      const online = await adapter.checkStatus();
      expect(online).toBe(true);
      expect(isServerOnline.value).toBe(true);
    });

    it('sets isServerOnline to false on network error', async () => {
      fetchMock.mockRejectedValueOnce(new Error('Network offline'));
      const online = await adapter.checkStatus();
      expect(online).toBe(false);
      expect(isServerOnline.value).toBe(false);
    });
  });

  describe('Project & Task REST calls', () => {
    it('fetches, creates, updates, and deletes projects', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 'proj-1', title: 'P1' }] });
      const projects = await adapter.getProjects();
      expect(projects).toEqual([{ id: 'proj-1', title: 'P1' }]);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'proj-2', title: 'P2' }) });
      const created = await adapter.createProject('P2');
      expect(created.title).toBe('P2');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'proj-2', title: 'P2 Updated' }) });
      const updated = await adapter.updateProject('proj-2', { title: 'P2 Updated' });
      expect(updated.title).toBe('P2 Updated');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
      await expect(adapter.deleteProject('proj-2')).resolves.toBeUndefined();
    });

    it('handles tasks, filtering, attachments, and moves', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 't1', title: 'Task 1' }] });
      const tasks = await adapter.getTasks('proj-1', { bucket: 'todo', tag: 'urgent', search: 'test' });
      expect(tasks).toHaveLength(1);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 't1', title: 'Task 1' }) });
      const single = await adapter.getTask('proj-1', 't1');
      expect(single.id).toBe('t1');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 't1', bucket: 'done', position: 100 }) });
      const moved = await adapter.moveTask('proj-1', 't1', 'done', 100);
      expect(moved.bucket).toBe('done');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
      await expect(adapter.deleteTask('proj-1', 't1')).resolves.toBeUndefined();
    });

    it('manages buckets and settings', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ name: 'todo', title: 'To Do' }] });
      const buckets = await adapter.getBuckets('proj-1');
      expect(buckets).toHaveLength(1);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ currentTheme: 'midnight' }) });
      const settings = await adapter.getSettings();
      expect(settings.currentTheme).toBe('midnight');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
      await expect(adapter.saveSettings(settings as any)).resolves.toBeUndefined();
    });

    it('manages timeblocks, allocations, and git history', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 'tb-1', title: 'Focus' }] });
      const tbs = await adapter.getTimeblocks({ startDate: '2026-09-01', endDate: '2026-09-30' });
      expect(tbs).toHaveLength(1);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'tb-1', task_ids: ['t1'] }) });
      const alloc = await adapter.allocateTaskToTimeblock('tb-1', 't1', 'add');
      expect(alloc.task_ids).toContain('t1');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ hash: 'abc1234', message: 'commit 1' }] });
      const history = await adapter.getGitHistory('proj-1');
      expect(history).toHaveLength(1);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ synchronized_tasks: 5 }) });
      const syncRes = await adapter.syncSystem();
      expect(syncRes.synchronized_tasks).toBe(5);
    });

    it('manages canvas files (listing, getting, saving, and deleting)', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ id: 'sprint-1', title: 'Sprint 1', filename: 'sprint-1.canvas' }],
      });
      const canvases = await adapter.getCanvases('proj-1');
      expect(canvases).toHaveLength(1);
      expect(canvases[0].id).toBe('sprint-1');

      const mockDoc = { nodes: [], edges: [] };
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => mockDoc });
      const canvas = await adapter.getCanvas('proj-1', 'sprint-1');
      expect(canvas).toEqual(mockDoc);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => mockDoc });
      const saved = await adapter.saveCanvas('proj-1', 'sprint-1', mockDoc);
      expect(saved).toEqual(mockDoc);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
      await expect(adapter.deleteCanvas('proj-1', 'sprint-1')).resolves.toBeUndefined();
    });

    it('handles checkStatus 500 and gateway errors in customFetch', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
      await expect(adapter.checkStatus()).resolves.toBe(true);
      expect(isServerOnline.value).toBe(true);

      fetchMock.mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Unavailable', json: async () => ({}) });
      await expect(adapter.getProjects()).rejects.toThrow('Failed to fetch projects: Unavailable');
      expect(isServerOnline.value).toBe(false);
    });

    it('parses error details from JSON string, JSON object, and non-JSON responses', async () => {
      fetchMock.mockResolvedValueOnce({ ok: false, status: 400, statusText: 'Bad Request', json: async () => ({ detail: 'Invalid' }) });
      await expect(adapter.createProject('')).rejects.toThrow('Invalid');

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 422,
        statusText: 'Unprocessable',
        json: async () => ({ detail: [{ msg: 'bad' }] }),
      });
      await expect(adapter.updateProject('p1', {})).rejects.toThrow('[{"msg":"bad"}]');

      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 404,
        statusText: '',
        json: async () => {
          throw new Error('not json');
        },
      });
      await expect(adapter.deleteProject('missing')).rejects.toThrow('Failed to delete project: 404');
    });

    it('covers all task filter params, invalid projectId guards, and attachments', async () => {
      expect(await adapter.getTasks('', {})).toEqual([]);
      expect(await adapter.getTasks('null')).toEqual([]);
      expect(await adapter.getBuckets('undefined')).toEqual([]);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [] });
      await adapter.getAllTasks({
        bucket: 'todo',
        buckets: 'todo,doing',
        tag: 'a',
        tags: 'a,b',
        tag_mode: 'all',
        exclude_bucket: 'done',
        exclude_buckets: 'done,archive',
        priorities: 'high',
        search: 'query',
        due_before: '2026-12-31',
        due_after: '2026-01-01',
        planned_date: '2026-06-10',
        planned_before: '2026-06-20',
        planned_after: '2026-06-01',
        sort: 'position',
        has_due_date: true,
      });
      const calledUrl = new URL(fetchMock.mock.calls[0][0]);
      expect(calledUrl.searchParams.get('has_due_date')).toBe('true');
      expect(calledUrl.searchParams.get('exclude_buckets')).toBe('done,archive');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 't1' }) });
      expect((await adapter.createTask('p1', { title: 'New' })).id).toBe('t1');

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 't1', title: 'Upd' }) });
      expect((await adapter.updateTask('p1', 't1', { title: 'Upd' })).title).toBe('Upd');

      const remoteTask = { id: 't1', project_id: 'p1', title: 'Upd', body: 'Remote edit' };
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ detail: 'Task notes changed on disk', task: remoteTask }),
      });
      await expect(adapter.updateTask('p1', 't1', { body: 'Local edit', expected_body_hash: 'stale' })).rejects.toMatchObject({
        name: TaskConflictError.name,
        message: 'Task notes changed on disk',
        remoteTask,
      });

      const file = new File(['hi'], 'note.txt', { type: 'text/plain' });
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 't1', attachments: ['note.txt'] }) });
      expect((await adapter.uploadAttachment('p1', 't1', file)).attachments).toEqual(['note.txt']);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 't1', attachments: [] }) });
      expect((await adapter.deleteAttachment('p1', 't1', 'note.txt')).attachments).toEqual([]);

      expect(adapter.getAttachmentUrl('p1', 't1', 'note.txt')).toContain('/api/projects/p1/tasks/t1/attachments/note.txt');
    });

    it('covers bucket, timeblock, system, git restore, and vault endpoints', async () => {
      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ name: 'qa' }) });
      expect((await adapter.createBucket('p1', 'QA', 'sub', '#fff', 'list', 5)).name).toBe('qa');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ name: 'qa', title: 'QA2' }) });
      expect((await adapter.updateBucket('p1', 'qa', { title: 'QA2' })).title).toBe('QA2');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
      await expect(adapter.deleteBucket('p1', 'qa')).resolves.toBeUndefined();

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'tb/1' }) });
      expect((await adapter.getTimeblock('tb/1')).id).toBe('tb/1');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'tb-2' }) });
      expect(
        (await adapter.createTimeblock({ title: 'T', date: '2026-06-10', start_time: '09:00', end_time: '10:00', task_ids: [] })).id
      ).toBe('tb-2');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'tb-2', title: 'T2' }) });
      expect((await adapter.updateTimeblock('tb-2', { title: 'T2' })).title).toBe('T2');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
      await expect(adapter.deleteTimeblock('tb-2')).resolves.toBeUndefined();

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ version: '1.0' }) });
      expect((await adapter.getSystemInfo()).version).toBe('1.0');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ history: [{ hash: 'h1' }] }) });
      expect(await adapter.getGitHistory('all')).toEqual([{ hash: 'h1' }]);
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ synchronized_tasks: 2 }) });
      expect((await adapter.restoreCommit('h1', 'p1')).synchronized_tasks).toBe(2);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => [{ id: 'v1', name: 'Main' }] });
      expect(await adapter.getVaults()).toEqual([{ id: 'v1', name: 'Main' }]);
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'v1', name: 'Main' }) });
      expect((await adapter.getActiveVault()).id).toBe('v1');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'v2', name: 'Work' }) });
      expect((await adapter.createVault({ name: 'Work', path: '/tmp/work' })).id).toBe('v2');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'v2', name: 'Work' }) });
      expect((await adapter.switchVault('v2')).id).toBe('v2');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ id: 'v2', name: 'Office' }) });
      expect((await adapter.renameVault('v2', 'Office')).name).toBe('Office');
      fetchMock.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
      await expect(adapter.deleteVault('v2')).resolves.toBeUndefined();
    });
  });
});
