import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useProjects } from '../useProjects';
import { createMockProject } from '@/__tests__/factories';

const api = vi.hoisted(() => ({
  getProjects: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
}));

const showDialog = vi.hoisted(() => vi.fn());

vi.mock('@/api', () => api);
vi.mock('@/composables/useDialog', () => ({
  useDialog: () => ({ showDialog }),
}));

describe('useProjects', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('fetches, creates, edits, and saves projects', async () => {
    const p1 = createMockProject({ id: 'p1', title: 'One' });
    const p2 = createMockProject({ id: 'p2', title: 'Two' });
    api.getProjects.mockResolvedValue([p1]);
    api.createProject.mockResolvedValue(p2);
    api.updateProject.mockResolvedValue(p1);

    const onSelect = vi.fn();
    const store = useProjects(onSelect);

    await store.fetchProjects();
    expect(store.projects.value).toEqual([p1]);

    await store.handleCreateProject('Two');
    expect(api.createProject).toHaveBeenCalledWith('Two');
    expect(onSelect).toHaveBeenCalledWith('p2');

    store.handleEditProject(p1);
    expect(store.editingProject.value).toEqual(p1);
    expect(store.isProjectEditModalOpen.value).toBe(true);

    await store.handleSaveProject({ id: 'p1', title: 'Renamed', done_clean_period: 7 });
    expect(api.updateProject).toHaveBeenCalledWith('p1', { title: 'Renamed', done_clean_period: 7 });
  });

  it('deletes only after confirmation and closes the edit modal', async () => {
    const p1 = createMockProject({ id: 'p1', title: 'One' });
    api.getProjects.mockResolvedValue([]);
    api.deleteProject.mockResolvedValue(undefined);

    const store = useProjects(vi.fn());
    store.handleEditProject(p1);

    await store.handleDeleteProject(null);
    expect(showDialog).not.toHaveBeenCalled();

    showDialog.mockResolvedValueOnce(false);
    await store.handleDeleteProject(p1);
    expect(api.deleteProject).not.toHaveBeenCalled();

    showDialog.mockResolvedValueOnce(true);
    await store.handleDeleteProject(p1);
    expect(api.deleteProject).toHaveBeenCalledWith('p1');
    expect(store.isProjectEditModalOpen.value).toBe(false);
  });

  it('records error messages when API calls fail', async () => {
    api.getProjects.mockRejectedValueOnce(new Error('fetch failed'));
    api.createProject.mockRejectedValueOnce(new Error('create failed'));
    api.updateProject.mockRejectedValueOnce(new Error('update failed'));
    api.deleteProject.mockRejectedValueOnce(new Error('delete failed'));

    const store = useProjects(vi.fn());
    await store.fetchProjects();
    expect(store.error.value).toBe('fetch failed');

    await store.handleCreateProject('Bad');
    expect(store.error.value).toBe('create failed');

    await store.handleSaveProject({ id: 'p1', title: 'Bad', done_clean_period: null });
    expect(store.error.value).toBe('update failed');

    showDialog.mockResolvedValueOnce(true);
    await store.handleDeleteProject(createMockProject({ id: 'p1', title: 'One' }));
    expect(store.error.value).toBe('delete failed');
  });
});
