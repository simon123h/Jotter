<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { CheckCircle2, ChevronDown, Plus, TriangleAlert } from '@lucide/vue';
import AppBar from '@/components/AppBar.vue';
import BottomNav from '@/components/BottomNav.vue';
import BulkToolbar from '@/components/BulkToolbar.vue';
import ColumnTabs from '@/components/ColumnTabs.vue';
import ColumnTargets from '@/components/ColumnTargets.vue';
import TaskRow from '@/components/TaskRow.vue';
import { useCardDrag } from '@/composables/useCardDrag';
import { useTaskActions } from '@/composables/useTaskActions';
import { t } from '@/i18n';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import type { Column } from '@/stores/columns';
import type { Task } from '@jotter/vault-format';

const app = useAppStore();
const ui = useUiStore();

const scroller = ref<HTMLElement | null>(null);
const active = computed({
  get: () => ui.activeColumn,
  set: (index: number) => (ui.activeColumn = index),
});

const actions = useTaskActions();
const listed = computed(() => app.layout === 'list');
const columnTitle = (col: Column) => (col.key === '__other' ? t('board.other') : col.title);

const drag = useCardDrag({
  scroller,
  siblings: (bucket, excludeId) => app.positionsIn(bucket, excludeId),
  move: async (id, bucket, position) => {
    const before = app.taskById(id);
    await app.moveTask(id, bucket, position);
    // Only a change of column is announced, not a new place within the same one
    if (before && before.bucket !== bucket) actions.announceMove(id, { bucket: before.bucket, position: before.position }, bucket);
  },
  onHoldRelease: (task) => app.toggleSelected(task.id),
  onError: (err) => ui.showToast(err instanceof Error ? err.message : String(err)),
  // The order of tasks belongs to the board's columns
  canReorder: () => app.view === 'board' && !app.scoped,
});

/**
 * The card being dragged is drawn under the finger instead of in the list. Its element must stay in the page,
 * though: the browser cancels a touch gesture when the element it started on goes away.
 */
const isDragged = (task: Task) => task.id === drag.dragging.value?.id;
const shown = (tasks: Task[]) => tasks.filter((t) => !isDragged(t));
const dropIndex = (key: string) => (drag.target.value?.columnKey === key ? drag.target.value.index : -1);

/** A tap opens a task, or ticks it while others are selected. */
function onTap(task: Task) {
  if (drag.consumeClick(task.id)) return;
  if (app.selectedCount > 0) app.toggleSelected(task.id);
  else ui.open({ type: 'task', id: task.id });
}

/** Scrolling down clears the navigation bar away, scrolling up (or reaching the top) brings it back. */
const lastTop = new WeakMap<Element, number>();
function onListScroll(e: Event) {
  const el = e.currentTarget as HTMLElement;
  const top = el.scrollTop;
  const delta = top - (lastTop.get(el) ?? 0);
  lastTop.set(el, top);
  if (top <= 0 || delta < -6) ui.navHidden = false;
  else if (delta > 6) ui.navHidden = true;
}

/**
 * A hard flick must move one column, not several. `snap-always` asks the browser for that, but a WebView's momentum
 * can still carry past it, so a swipe also holds the scroll within one column of where the finger went down.
 */
let swipeFrom: number | null = null;
let swipeIdle: ReturnType<typeof setTimeout> | undefined;

function onTouchStart() {
  if (listed.value) return;
  // A finger on the columns takes over from a tab that was tapped
  stopNavigating();
  const el = scroller.value;
  if (!el?.clientWidth || ui.dragging) return;
  clearTimeout(swipeIdle);
  swipeFrom = Math.round(el.scrollLeft / el.clientWidth);
}

function holdWithinOneColumn(el: HTMLElement) {
  if (swipeFrom === null || ui.dragging) return;
  const lowest = Math.max(swipeFrom - 1, 0) * el.clientWidth;
  const highest = Math.min(swipeFrom + 1, Math.max(app.columns.length - 1, 0)) * el.clientWidth;
  if (el.scrollLeft < lowest) el.scrollLeft = lowest;
  else if (el.scrollLeft > highest) el.scrollLeft = highest;
  // The swipe is over once the column has stopped moving
  clearTimeout(swipeIdle);
  swipeIdle = setTimeout(() => (swipeFrom = null), 200);
}

/**
 * A tapped tab is the active one at once, and stays so while the columns scroll there: the scroll passes every column
 * in between, and following it would let the highlight and the centred tab walk back and forth. The underline
 * follows the scroll position all the same.
 */
let navigatingTo: number | null = null;
let navigatingTimer: ReturnType<typeof setTimeout> | undefined;
let scrollFrame = 0;

function stopNavigating() {
  navigatingTo = null;
  clearTimeout(navigatingTimer);
  if (scrollFrame) {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
  }
  if (scroller.value) scroller.value.style.scrollSnapType = '';
}

function onScroll() {
  const el = scroller.value;
  if (listed.value || !el || !el.clientWidth) return;
  holdWithinOneColumn(el);
  const position = el.scrollLeft / el.clientWidth;
  ui.columnProgress = position;
  if (navigatingTo !== null) {
    if (Math.abs(position - navigatingTo) < 0.02) stopNavigating();
    return;
  }
  active.value = Math.round(position);
}

function goTo(index: number) {
  active.value = index;
  const el = scroller.value;
  if (!el) return;
  // The swipe guard must not hold a scroll that is meant to travel further than one column
  swipeFrom = null;
  clearTimeout(swipeIdle);
  stopNavigating();
  const target = index * el.clientWidth;
  const start = el.scrollLeft;
  const distance = target - start;
  if (Math.abs(distance) < 1) return;

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    el.scrollTo({ left: target });
    return;
  }

  navigatingTo = index;
  // Disable scroll-snap while tweening so it does not fight intermediate frames
  el.style.scrollSnapType = 'none';
  const duration = 180;
  const startedAt = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - (1 - t) ** 3;
    el.scrollTo({ left: start + distance * eased });
    if (t < 1) {
      scrollFrame = requestAnimationFrame(step);
    } else {
      scrollFrame = 0;
      el.style.scrollSnapType = '';
      stopNavigating();
    }
  };
  scrollFrame = requestAnimationFrame(step);
  // Fallback if the animation is cut short (layout change, background tab)
  navigatingTimer = setTimeout(stopNavigating, duration + 200);
}

// A different project or view starts at its first tab, the planning view at today (Not planned is one tab to the left)
watch(
  () => [app.projectId, app.view],
  async () => {
    stopNavigating();
    const start =
      app.view === 'planning'
        ? Math.max(
            0,
            app.columns.findIndex((column) => column.key === 'planned:today')
          )
        : 0;
    active.value = start;
    ui.columnProgress = start;
    ui.navHidden = false;
    await nextTick();
    scroller.value?.scrollTo({ left: start * (scroller.value.clientWidth || 0), top: 0 });
  }
);

// A different column starts with the navigation bar visible, so a short list never traps it hidden
watch(active, () => {
  ui.navHidden = false;
});

// Hiding the done or archived columns can leave the tab in view without a column
watch(
  () => app.columns.length,
  (count) => {
    if (!listed.value && active.value >= count) goTo(Math.max(count - 1, 0));
  }
);

// The board must not be rescanned under a dragging finger (see useAutoRefresh)
watch(
  () => drag.busy.value,
  (busy) => (ui.dragging = busy)
);

onBeforeUnmount(stopNavigating);
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-testid="board">
    <AppBar />

    <div
      v-if="app.unreadable.length"
      class="mx-3 mb-2 flex items-start gap-2 rounded-lg bg-amber-500/15 p-2 text-xs"
      data-testid="unreadable-banner"
    >
      <TriangleAlert class="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <span>{{ app.unreadable.length }} file(s) could not be read and were left untouched.</span>
    </div>

    <!-- A search found tasks planned beyond the horizon: the columns leave them out, so they would seem not to exist -->
    <div v-if="app.beyondFound" class="mx-3 mb-2 flex items-center gap-2 text-sm text-muted" data-testid="beyond-hint">
      <span class="min-w-0 flex-1">{{ t('horizon.moreFound', { count: app.beyondFound }) }}</span>
      <button
        class="rounded-full px-3 py-1 font-medium text-accent active:bg-accent/15"
        data-testid="beyond-show"
        @click="app.setHorizon('all')"
      >
        {{ t('horizon.show') }}
      </button>
    </div>

    <!-- No project yet -->
    <main v-if="!app.project" class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center" data-testid="no-projects">
      <h2 class="text-lg font-semibold">{{ t('board.noProjects') }}</h2>
      <p class="text-sm text-muted">{{ t('board.noProjectsHint') }}</p>
      <button
        class="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-ink"
        data-testid="create-first-project"
        @click="ui.open({ type: 'projects' })"
      >
        {{ t('board.createProject') }}
      </button>
    </main>

    <template v-else>
      <ColumnTabs v-if="!listed" @select="goTo" @step="(delta) => goTo(Math.min(Math.max(active + delta, 0), app.columns.length - 1))" />

      <div
        ref="scroller"
        class="min-h-0 flex-1"
        :class="
          listed
            ? 'overflow-y-auto overscroll-y-contain bg-card pb-36'
            : ['flex overflow-x-auto', drag.dragging.value ? 'snap-none' : 'snap-x snap-mandatory']
        "
        :data-layout="app.layout"
        data-testid="columns"
        @touchstart.passive="onTouchStart"
        @scroll.passive="listed ? onListScroll($event) : onScroll()"
      >
        <!-- snap-always: a hard flick stops at the next column instead of flying past several -->
        <section
          v-for="col in app.columns"
          :key="col.key"
          :class="listed ? '' : 'h-full w-full shrink-0 snap-center snap-always overflow-y-auto overscroll-y-contain bg-card pb-36'"
          :data-column="col.key"
          :data-bucket="col.bucket ?? undefined"
          data-testid="column"
          @scroll.passive="onListScroll"
        >
          <!-- The list layout: a header for each column, which folds its tasks away -->
          <h2 v-if="listed" class="sticky top-0 z-[1] flex items-center border-b border-line bg-card" data-testid="section-header">
            <button
              class="flex h-10 min-w-0 flex-1 items-center gap-2 px-4 text-left text-sm font-semibold text-muted active:bg-line"
              :aria-expanded="!app.isCollapsed(col)"
              @click="app.toggleCollapsed(col)"
            >
              <ChevronDown class="h-4 w-4 shrink-0 transition-transform" :class="app.isCollapsed(col) ? '-rotate-90' : ''" />
              <span class="min-w-0 flex-1 truncate">{{ columnTitle(col) }}</span>
            </button>
            <!-- While tasks are selected, a section takes them: it works on a folded one too -->
            <ColumnTargets :column="col" size="section" />
            <!-- The count stays at the right edge, after the button; a tap on it folds the section like the title does -->
            <span
              class="w-12 shrink-0 self-stretch py-2.5 pr-4 text-right text-sm font-normal text-muted"
              @click="app.toggleCollapsed(col)"
              >{{ col.tasks.length }}</span
            >
          </h2>
          <ul v-show="!listed || !app.isCollapsed(col)">
            <template v-for="task in col.tasks" :key="task.id">
              <li
                v-if="!isDragged(task) && dropIndex(col.key) === shown(col.tasks).indexOf(task)"
                class="h-0.5 bg-accent"
                data-testid="drop-line"
              ></li>
              <li
                :data-task-id="task.id"
                :class="isDragged(task) ? 'pointer-events-none invisible fixed' : ''"
                @pointerdown="drag.onPointerDown($event, task)"
                @contextmenu.prevent
              >
                <TaskRow
                  :task="task"
                  :selected="app.isSelected(task.id)"
                  :lifted="drag.holding.value?.id === task.id"
                  :selecting="app.selectedCount > 0"
                  @tap="onTap(task)"
                  @done="actions.markDone([task.id])"
                  @reopen="actions.reopen([task.id])"
                />
              </li>
            </template>
            <li v-if="dropIndex(col.key) >= shown(col.tasks).length" class="h-0.5 bg-accent" data-testid="drop-line"></li>
          </ul>
          <div v-if="!listed && !col.tasks.length" class="flex flex-col items-center justify-center gap-3 px-6 pt-16 text-center">
            <CheckCircle2 class="h-8 w-8 text-muted/40" />
            <p class="text-sm font-medium text-muted">
              {{ app.isFiltering ? t('board.noMatches') : t('board.emptyBucket') }}
            </p>
          </div>
        </section>
      </div>

      <!-- The card being dragged, under the finger -->
      <div
        v-if="drag.dragging.value"
        class="pointer-events-none fixed z-30 shadow-2xl transition-transform duration-150"
        :class="'rotate-1 scale-105 opacity-95'"
        :style="{
          left: `${drag.ghost.value.x - drag.ghost.value.offsetX}px`,
          top: `${drag.ghost.value.y - drag.ghost.value.offsetY}px`,
          width: `${drag.ghost.value.width}px`,
        }"
        data-testid="drag-ghost"
      >
        <TaskRow :task="drag.dragging.value" inert />
      </div>

      <BottomNav />
      <!-- The add button, above the navigation bar; while tasks are selected the bulk edits are in the toolbar instead -->
      <Transition name="snack">
        <BulkToolbar v-if="!drag.dragging.value && app.selectedCount > 0" />
      </Transition>
      <button
        v-if="!drag.dragging.value && app.selectedCount === 0"
        class="fixed right-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-ink shadow-lg shadow-black/25 transition-[bottom] duration-200 active:scale-95"
        :style="{ bottom: app.navVisible ? '5rem' : '1.25rem', marginBottom: 'env(safe-area-inset-bottom)' }"
        :aria-label="t('task.new')"
        data-testid="fab"
        @click="ui.open({ type: 'quickadd' })"
      >
        <Plus class="h-7 w-7" />
      </button>
    </template>
  </div>
</template>
