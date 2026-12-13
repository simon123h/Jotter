import { nextTick, type ComputedRef } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useSelectionStore } from '@/stores/selection';
import { useModalStore } from '@/stores/modal';
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts';
import type { Task, Bucket } from '@/types';

interface UseBoardNavigationOptions {
  visibleBuckets: ComputedRef<Bucket[]>;
  tasksByBucket: ComputedRef<Record<string, Task[]>>;
  tasks: ComputedRef<Task[]>;
  verticalNeighbors?: Record<string, { up?: string; down?: string }>;
}

export function useBoardNavigation({ visibleBuckets, tasksByBucket, tasks, verticalNeighbors }: UseBoardNavigationOptions) {
  const router = useRouter();
  const route = useRoute();
  const selectionStore = useSelectionStore();
  const modalStore = useModalStore();
  let activeBucketName: string | null = null;

  const scrollTaskIntoView = (taskId: string) => {
    nextTick(() => {
      const el = document.querySelector(`[data-task-id="${taskId}"]`);
      if (el) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    });
  };

  const navigateBoard = (direction: 'up' | 'down' | 'left' | 'right') => {
    if (modalStore.activeModal || route.params.taskId) return;

    const buckets = visibleBuckets.value;
    if (buckets.length === 0) return;

    const currentId = selectionStore.activeTaskId ?? Array.from(selectionStore.selectedIds)[0] ?? null;

    if (!currentId) {
      const lastId = selectionStore.lastActiveTaskId;
      const lastTaskExists = lastId && buckets.some((b) => (tasksByBucket.value[b.name] || []).some((t) => t.id === lastId));
      if (lastTaskExists && lastId) {
        selectionStore.setActiveTask(lastId);
        scrollTaskIntoView(lastId);
        return;
      }
      const firstBucketWithTasks = buckets.find((b) => (tasksByBucket.value[b.name] || []).length > 0);
      if (firstBucketWithTasks) {
        const firstTask = tasksByBucket.value[firstBucketWithTasks.name][0];
        activeBucketName = firstBucketWithTasks.name;
        selectionStore.setActiveTask(firstTask.id);
        scrollTaskIntoView(firstTask.id);
      }
      return;
    }
    let currentBucketName = '';
    let currentTaskIndex = -1;

    if (activeBucketName) {
      const idx = (tasksByBucket.value[activeBucketName] || []).findIndex((t) => t.id === currentId);
      if (idx !== -1 && buckets.some((b) => b.name === activeBucketName)) {
        currentBucketName = activeBucketName;
        currentTaskIndex = idx;
      }
    }

    if (!currentBucketName) {
      for (const bucket of buckets) {
        const bucketTasks = tasksByBucket.value[bucket.name] || [];
        const idx = bucketTasks.findIndex((t) => t.id === currentId);
        if (idx !== -1) {
          currentBucketName = bucket.name;
          currentTaskIndex = idx;
          break;
        }
      }
    }

    if (!currentBucketName || currentTaskIndex === -1) {
      selectionStore.setActiveTask(null);
      return;
    }

    const getBucketCols = (bucket?: Bucket) => {
      if (bucket?.layout === 'grid-2') return 2;
      if (bucket?.layout === 'grid-3') return 3;
      return 1;
    };

    const currentBucket = buckets.find((b) => b.name === currentBucketName);
    const cols = getBucketCols(currentBucket);
    const currentBucketTasks = tasksByBucket.value[currentBucketName] || [];
    const rowsPerCol = cols > 1 ? Math.ceil(currentBucketTasks.length / cols) : currentBucketTasks.length;

    const moveToBucket = (targetBucketIdx: number, row: number, fromDirection: 'left' | 'right') => {
      const step = fromDirection === 'left' ? -1 : 1;
      let idx = targetBucketIdx;
      while (idx >= 0 && idx < buckets.length) {
        const targetBucket = buckets[idx];
        const targetBucketTasks = tasksByBucket.value[targetBucket.name] || [];
        if (targetBucketTasks.length > 0) {
          const targetCols = getBucketCols(targetBucket);
          const targetRowsPerCol = targetCols > 1 ? Math.ceil(targetBucketTasks.length / targetCols) : targetBucketTasks.length;
          const targetIndex =
            targetCols > 1
              ? Math.min((fromDirection === 'left' ? targetCols - 1 : 0) * targetRowsPerCol + row, targetBucketTasks.length - 1)
              : Math.min(row, targetBucketTasks.length - 1);

          const targetTask = targetBucketTasks[targetIndex];
          activeBucketName = targetBucket.name;
          selectionStore.setActiveTask(targetTask.id);
          scrollTaskIntoView(targetTask.id);
          return;
        }
        idx += step;
      }
    };

    const findAdjacentInGrid = (dir: 'left' | 'right'): Task | null => {
      const currentEl = document.querySelector(`[data-task-id="${currentId}"]`);
      if (!currentEl) return null;
      const cur = currentEl.getBoundingClientRect();
      const curCy = cur.top + cur.height / 2;

      let best: { task: Task; dy: number; dx: number } | null = null;
      for (const t of currentBucketTasks) {
        if (t.id === currentId) continue;
        const el = document.querySelector(`[data-task-id="${t.id}"]`);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        if (dir === 'left' && cx >= cur.left) continue;
        if (dir === 'right' && cx <= cur.right) continue;
        const dx = Math.abs(cx - (cur.left + cur.width / 2));
        const dy = Math.abs(r.top + r.height / 2 - curCy);
        if (!best || dy < best.dy || (dy === best.dy && dx < best.dx)) {
          best = { task: t, dy, dx };
        }
      }
      return best?.task ?? null;
    };

    if (direction === 'up') {
      if (currentTaskIndex > 0) {
        const targetTask = currentBucketTasks[currentTaskIndex - 1];
        selectionStore.setActiveTask(targetTask.id);
        scrollTaskIntoView(targetTask.id);
      } else if (verticalNeighbors?.[currentBucketName]?.up) {
        const targetBucketName = verticalNeighbors[currentBucketName].up!;
        const targetTasks = tasksByBucket.value[targetBucketName] || [];
        if (targetTasks.length > 0) {
          const targetTask = targetTasks[targetTasks.length - 1];
          activeBucketName = targetBucketName;
          selectionStore.setActiveTask(targetTask.id);
          scrollTaskIntoView(targetTask.id);
        }
      }
    } else if (direction === 'down') {
      if (currentTaskIndex < currentBucketTasks.length - 1) {
        const targetTask = currentBucketTasks[currentTaskIndex + 1];
        selectionStore.setActiveTask(targetTask.id);
        scrollTaskIntoView(targetTask.id);
      } else if (verticalNeighbors?.[currentBucketName]?.down) {
        const targetBucketName = verticalNeighbors[currentBucketName].down!;
        const targetTasks = tasksByBucket.value[targetBucketName] || [];
        if (targetTasks.length > 0) {
          const targetTask = targetTasks[0];
          activeBucketName = targetBucketName;
          selectionStore.setActiveTask(targetTask.id);
          scrollTaskIntoView(targetTask.id);
        }
      }
    } else if (direction === 'left') {
      const gridTarget = cols > 1 ? findAdjacentInGrid('left') : null;
      if (gridTarget) {
        selectionStore.setActiveTask(gridTarget.id);
        scrollTaskIntoView(gridTarget.id);
      } else {
        const currentBucketIdx = buckets.findIndex((b) => b.name === currentBucketName);
        moveToBucket(currentBucketIdx - 1, currentTaskIndex % rowsPerCol, 'left');
      }
    } else if (direction === 'right') {
      const gridTarget = cols > 1 ? findAdjacentInGrid('right') : null;
      if (gridTarget) {
        selectionStore.setActiveTask(gridTarget.id);
        scrollTaskIntoView(gridTarget.id);
      } else {
        const currentBucketIdx = buckets.findIndex((b) => b.name === currentBucketName);
        moveToBucket(currentBucketIdx + 1, currentTaskIndex % rowsPerCol, 'right');
      }
    }
  };

  const toggleActiveSelection = (e?: KeyboardEvent) => {
    if (modalStore.activeModal || route.params.taskId) return;
    if (!selectionStore.activeTaskId) return;
    e?.preventDefault();
    selectionStore.toggleSelection(selectionStore.activeTaskId);
  };

  const openTask = (edit = false) => {
    if (modalStore.activeModal || route.params.taskId) return;
    const targetId =
      selectionStore.activeTaskId ?? (selectionStore.selectionCount === 1 ? Array.from(selectionStore.selectedIds)[0] : null);
    if (!targetId) return;

    const selectedTask = tasks.value.find((t) => t.id === targetId);

    if (selectedTask) {
      router.push({
        name: `${String(route.name)}-task`,
        params: {
          projectId: route.params.projectId === 'all' ? 'all' : selectedTask.project_id,
          taskId: String(selectedTask.id),
        },
        query: edit ? { ...route.query, edit: '1' } : route.query || {},
      });
    }
  };

  useKeyboardShortcuts([
    { key: 'ArrowUp', callback: () => navigateBoard('up') },
    { key: 'ArrowDown', callback: () => navigateBoard('down') },
    { key: 'ArrowLeft', callback: () => navigateBoard('left') },
    { key: 'ArrowRight', callback: () => navigateBoard('right') },
    { key: ' ', callback: toggleActiveSelection },
    { key: 'Enter', callback: () => openTask(false) },
    { key: 'e', callback: () => openTask(true) },
    {
      key: 'Escape',
      callback: () => {
        if (!modalStore.activeModal && !route.params.taskId) {
          selectionStore.clearSelection();
        }
      },
    },
  ]);
}
