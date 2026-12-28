import { ref } from 'vue';
import { defineStore } from 'pinia';
import type { Project, Task, Bucket, TaskQuery } from '@/types';
import { getProjects, deleteProject, getBuckets, getTasks, getTask, getAllTasks, updateTask, restoreCommit } from '@/api';
import { useSettingsStore } from '@/stores/settings';
import { useTimeblockStore } from '@/features/timeblock/stores/timeblock';

export const useProjectStore = defineStore('project', () => {
  const projects = ref<Project[]>([]);
  const buckets = ref<Bucket[]>([]);
  const tasks = ref<Task[]>([]);

  const loading = ref(false);
  const syncLoading = ref(false);
  const syncSuccess = ref(false);
  const error = ref<string | null>(null);
  const projectsLoaded = ref(false);

  const currentQuery = ref<TaskQuery | null>(null);
  const cachedQueryKey = ref<string | null>(null);
  let currentFetchId = 0;

  // Concurrency guards so background focus/BroadcastChannel reloads never revert optimistic writes
  const pendingMutations = ref(0);
  let mutationGen = 0;
  const taskReqSeq = new Map<string, number>();

  const beginMutation = () => {
    pendingMutations.value += 1;
    mutationGen += 1;
    return mutationGen;
  };

  const endMutation = () => {
    pendingMutations.value = Math.max(0, pendingMutations.value - 1);
  };

  const nextTaskReq = (taskId: string): number => {
    const next = (taskReqSeq.get(taskId) ?? 0) + 1;
    taskReqSeq.set(taskId, next);
    return next;
  };

  const isLatestTaskReq = (taskId: string, seq: number): boolean => {
    return (taskReqSeq.get(taskId) ?? 0) === seq;
  };

  const fetchProjects = async () => {
    try {
      projects.value = await getProjects();
      projectsLoaded.value = true;
      if (error.value && error.value.includes('project')) {
        error.value = null;
      }
    } catch (err: any) {
      error.value = err.message || 'Failed to fetch projects';
    }
  };

  const fetchBuckets = async (projectId: string) => {
    if (!projectId || projectId === '' || projectId === 'null' || projectId === 'undefined') {
      buckets.value = [];
      return;
    }
    // If projects are already loaded and the project doesn't exist, don't spam 404 errors
    if (projectsLoaded.value && projectId !== 'all' && projects.value.length > 0 && !projects.value.some((p) => p.id === projectId)) {
      buckets.value = [];
      return;
    }
    if (projectId === 'all') {
      try {
        if (projects.value.length === 0) {
          await fetchProjects();
        }
        const allBucketsPromises = projects.value.map((p) => getBuckets(p.id).catch(() => [] as Bucket[]));
        const allBucketsLists = await Promise.all(allBucketsPromises);

        const aggregatedMap = new Map<string, Bucket>();
        allBucketsLists.forEach((bucketsList) => {
          bucketsList.forEach((b) => {
            if (!aggregatedMap.has(b.name)) {
              aggregatedMap.set(b.name, { ...b });
            }
          });
        });

        buckets.value = Array.from(aggregatedMap.values()).sort((a, b) => a.position - b.position);
      } catch (err: any) {
        error.value = err.message || 'Failed to aggregate columns';
      }
      return;
    }
    try {
      buckets.value = await getBuckets(projectId);
    } catch (err: any) {
      error.value = err.message || 'Failed to fetch columns';
    }
  };

  const resolveExcludeBuckets = (query: TaskQuery): string => {
    if (query.excludeBuckets !== undefined) {
      return query.excludeBuckets;
    }
    const settingsStore = useSettingsStore();
    const excludeList = [];
    if (settingsStore.hideDoneColumn) excludeList.push('done');
    if (settingsStore.hideArchiveColumn) excludeList.push('archive');
    return excludeList.join(',');
  };

  const serializeQuery = (query: TaskQuery): string => {
    return JSON.stringify({
      projectId: query.projectId || '',
      isGlobal: !!query.isGlobal || query.projectId === 'all',
      excludeBuckets: resolveExcludeBuckets(query),
    });
  };

  const fetchTasks = async (query: TaskQuery, forceRefresh = false) => {
    if (!query.projectId || query.projectId === 'null' || query.projectId === 'undefined') {
      tasks.value = [];
      loading.value = false;
      return;
    }

    // If projects are already loaded and the queried project doesn't exist, don't spam 404 errors
    if (
      projectsLoaded.value &&
      query.projectId !== 'all' &&
      projects.value.length > 0 &&
      !projects.value.some((p) => p.id === query.projectId)
    ) {
      tasks.value = [];
      loading.value = false;
      return;
    }

    const queryKey = serializeQuery(query);
    const isSameQuery = cachedQueryKey.value === queryKey;
    if (!forceRefresh && isSameQuery) {
      return;
    }

    currentQuery.value = query;
    cachedQueryKey.value = queryKey;

    const resolvedExclude = resolveExcludeBuckets(query);
    const fetchId = ++currentFetchId;
    const startMutationGen = mutationGen;

    loading.value = true;
    try {
      let result: Task[] = [];
      if (query.projectId === 'all' || query.isGlobal) {
        result = await getAllTasks({
          exclude_buckets: resolvedExclude || undefined,
        });
      } else {
        const projectId = query.projectId || '';
        if (!projectId || projectId === '') {
          if (fetchId === currentFetchId) {
            tasks.value = [];
            loading.value = false;
          }
          return;
        }
        result = await getTasks(projectId, {
          exclude_buckets: resolvedExclude || undefined,
        });
      }
      if (fetchId === currentFetchId) {
        // Drop stale same-query background refreshes that overlapped an in-flight or newer mutation
        const mutationOverlapped = isSameQuery && (pendingMutations.value > 0 || mutationGen !== startMutationGen);
        if (!mutationOverlapped) {
          tasks.value = result;
        }
      }
    } catch (err: any) {
      if (fetchId === currentFetchId) {
        error.value = err.message || 'Failed to fetch tasks';
      }
    } finally {
      if (fetchId === currentFetchId) {
        loading.value = false;
      }
    }
  };

  // Delete a project and drop it from the list right away (before the refetch round-trip)
  const removeProject = async (projectId: string) => {
    await deleteProject(projectId);
    projects.value = projects.value.filter((p) => p.id !== projectId);
    await fetchProjects();
    await invalidate();
  };

  const invalidate = async () => {
    const promises: Promise<any>[] = [];
    if (currentQuery.value) {
      promises.push(fetchTasks(currentQuery.value, true));
    }
    const timeblockStore = useTimeblockStore();
    promises.push(timeblockStore.fetchTimeblocks().catch(() => {}));
    await Promise.all(promises);
  };

  // Drop all vault-specific data immediately (e.g. while switching vaults)
  const reset = () => {
    projects.value = [];
    buckets.value = [];
    tasks.value = [];
    projectsLoaded.value = false;
    cachedQueryKey.value = null;
    error.value = null;
    taskReqSeq.clear();
  };

  const restoreToCommit = async (commitHash: string, projectId?: string) => {
    syncLoading.value = true;
    syncSuccess.value = false;
    error.value = null;
    try {
      await restoreCommit(commitHash, projectId);
      syncSuccess.value = true;
      setTimeout(() => {
        syncSuccess.value = false;
      }, 2000);
      await fetchProjects();
      if (currentQuery.value) {
        if (currentQuery.value.projectId) {
          await fetchBuckets(currentQuery.value.projectId);
        }
        await invalidate();
      }
    } catch (err: any) {
      error.value = err.message || 'Failed to restore commit';
      throw err;
    } finally {
      syncLoading.value = false;
    }
  };

  const moveTasksToProject = async (
    taskIds: string[],
    targetProjectId: string,
    options?: { resetToDefaultBucket?: boolean; currentProjectId?: string }
  ) => {
    let targetBucket: string | undefined = undefined;

    if (options?.resetToDefaultBucket) {
      const targetBuckets = await getBuckets(targetProjectId);
      const defCol = targetBuckets.find((b) => b.is_default);
      targetBucket = defCol?.name || targetBuckets[0]?.name || 'todo';
    }

    for (const taskId of taskIds) {
      const task = tasks.value.find((t) => t.id === taskId);
      const currentProjId = task ? task.project_id : options?.currentProjectId || '';
      if (currentProjId && targetProjectId !== currentProjId) {
        const payload: any = { project_id: targetProjectId };
        if (targetBucket) {
          payload.bucket = targetBucket;
          payload.position = 1000.0;
        }
        await updateTask(currentProjId, taskId, payload);
      }
    }
  };

  const upsertTask = (task: Task) => {
    const idx = tasks.value.findIndex((t) => t.id === task.id);
    if (idx !== -1) {
      tasks.value[idx] = task;
    } else {
      tasks.value.push(task);
    }
  };

  const ensureTaskLoaded = async (projectId: string, taskId: string): Promise<Task | undefined> => {
    const existing = tasks.value.find((t) => t.id === taskId);
    if (existing) return existing;
    try {
      const fetched = await getTask(projectId, taskId);
      upsertTask(fetched);
      return fetched;
    } catch {
      return undefined;
    }
  };

  return {
    projects,
    buckets,
    tasks,
    loading,
    syncLoading,
    syncSuccess,
    error,
    projectsLoaded,
    currentQuery,
    cachedQueryKey,
    pendingMutations,
    beginMutation,
    endMutation,
    nextTaskReq,
    isLatestTaskReq,
    fetchProjects,
    fetchBuckets,
    fetchTasks,
    upsertTask,
    ensureTaskLoaded,
    invalidate,
    removeProject,
    reset,
    restoreToCommit,
    moveTasksToProject,
  };
});
