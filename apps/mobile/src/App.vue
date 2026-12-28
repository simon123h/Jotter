<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { App as CapApp } from '@capacitor/app';
import OnboardingScreen from '@/screens/OnboardingScreen.vue';
import BoardScreen from '@/screens/BoardScreen.vue';
import TaskPage from '@/components/TaskPage.vue';
import QuickAddSheet from '@/components/QuickAddSheet.vue';
import ProjectsSheet from '@/components/ProjectsSheet.vue';
import ProjectSwitchSheet from '@/components/ProjectSwitchSheet.vue';
import ColumnsSheet from '@/components/ColumnsSheet.vue';
import VaultsSheet from '@/components/VaultsSheet.vue';
import FilterSheet from '@/components/FilterSheet.vue';
import SortSheet from '@/components/SortSheet.vue';
import MoveSheet from '@/components/MoveSheet.vue';
import PlannedSheet from '@/components/PlannedSheet.vue';
import HorizonSheet from '@/components/HorizonSheet.vue';
import PrioritySheet from '@/components/PrioritySheet.vue';
import TagsSheet from '@/components/TagsSheet.vue';
import ProjectPickerSheet from '@/components/ProjectPickerSheet.vue';
import BulkMoreSheet from '@/components/BulkMoreSheet.vue';
import NavDrawer from '@/components/NavDrawer.vue';
import SettingsSheet from '@/components/SettingsSheet.vue';
import ViewSheet from '@/components/ViewSheet.vue';
import { t } from '@/i18n';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';
import { useAutoRefresh } from '@/composables/useAutoRefresh';
import { runShortcut, openReminder } from '@/shortcuts';
import { notifications } from '@/reminders';

const app = useAppStore();
const ui = useUiStore();

const { scanNow } = useAutoRefresh();
const listeners: Array<{ remove: () => Promise<void> }> = [];
const relinkError = ref('');

async function relink() {
  relinkError.value = '';
  try {
    await app.relinkActiveVault();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== 'cancelled') relinkError.value = msg;
  }
}

onMounted(async () => {
  try {
    // Android back closes the open sheet before it leaves the app
    listeners.push(
      await CapApp.addListener('backButton', ({ canGoBack }) => {
        if (ui.isOpen) ui.close();
        else if (app.selectedCount > 0) app.clearSelection();
        else if (ui.searching) {
          app.resetFilter();
          ui.searching = false;
        } else if (!canGoBack) void CapApp.exitApp();
      })
    );
    // Coming back to the app: pick up changes a sync tool made meanwhile
    listeners.push(
      await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) void scanNow();
      })
    );
    // Recover a SAF folder selection if Android killed the process while the system picker was open
    listeners.push(
      await CapApp.addListener('appRestoredResult', (event) => {
        if (event.pluginId !== 'SafFs' || event.methodName !== 'pickFolder' || !event.success) return;
        const data = event.data as { treeUri?: unknown; name?: unknown } | undefined;
        if (typeof data?.treeUri !== 'string' || !data.treeUri) return;
        app.restoredFolder = {
          treeUri: data.treeUri,
          name: typeof data.name === 'string' && data.name ? data.name : 'Vault',
        };
      })
    );
    // Launcher shortcuts: a link while the app runs, or the one that started it
    listeners.push(await CapApp.addListener('appUrlOpen', ({ url }) => void runShortcut(url)));
    const launch = await CapApp.getLaunchUrl();
    if (launch?.url) void runShortcut(launch.url);
  } catch {
    // Not running inside Capacitor (browser, tests)
  }
  // A tap on a reminder's notification opens its task
  try {
    const stop = await notifications.port.onTap((ref) => void openReminder(ref));
    listeners.push({ remove: async () => stop() });
  } catch {
    // No notifications here
  }
});

onBeforeUnmount(() => listeners.forEach((l) => void l.remove()));

// If a folder selection was restored after process death while on the legacy re-link screen, apply it automatically
watch(
  [() => app.needsRelink, () => app.restoredFolder],
  async ([needsRelink, folder]) => {
    if (!needsRelink || !folder) return;
    app.restoredFolder = null;
    relinkError.value = '';
    try {
      await app.applyRelinkFolder(folder.treeUri);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'cancelled') relinkError.value = msg;
    }
  },
  { immediate: true }
);

// Opening another vault or project must not leave a sheet for a task that is no longer there
watch(
  () => app.projectId,
  () => {
    if (ui.sheet?.type === 'task') ui.close();
    ui.searching = false;
  }
);
let toastStartX = 0;
let toastPointerId: number | null = null;
const toastDragX = ref(0);

function onToastPointerDown(e: PointerEvent) {
  toastPointerId = e.pointerId;
  toastStartX = e.clientX;
  toastDragX.value = 0;
}

function onToastPointerMove(e: PointerEvent) {
  if (toastPointerId !== e.pointerId) return;
  toastDragX.value = e.clientX - toastStartX;
}

function onToastPointerUp(e: PointerEvent) {
  if (toastPointerId !== e.pointerId) return;
  if (Math.abs(toastDragX.value) > 50) {
    ui.toast = null;
  }
  toastPointerId = null;
  toastDragX.value = 0;
}
</script>

<template>
  <div v-if="app.status === 'loading'" class="flex flex-1 items-center justify-center text-muted" data-testid="loading">…</div>

  <main
    v-else-if="app.status === 'error'"
    class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
    data-testid="error"
  >
    <h1 class="text-lg font-semibold">{{ t('error.title') }}</h1>
    <p class="text-sm text-muted">{{ app.error === 'storage' ? t('error.storage') : app.error }}</p>
    <button class="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-ink" @click="app.init()">{{ t('common.retry') }}</button>
  </main>

  <OnboardingScreen v-else-if="app.status === 'onboarding'" />

  <main
    v-else-if="app.needsRelink"
    class="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center"
    data-testid="relink"
  >
    <h1 class="text-lg font-semibold">{{ t('relink.title') }}</h1>
    <p class="text-sm leading-relaxed text-muted">{{ t('relink.body', { path: `Documents/${app.vault?.path ?? ''}` }) }}</p>
    <p v-if="relinkError" class="text-sm text-danger">{{ relinkError }}</p>
    <div v-if="app.syncProgress" class="w-full space-y-1.5" data-testid="relink-progress">
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-line/70">
        <div
          class="h-full rounded-full bg-accent transition-all duration-150"
          :style="{
            width:
              app.syncProgress.total > 0 ? `${Math.min(100, Math.round((app.syncProgress.done / app.syncProgress.total) * 100))}%` : '15%',
          }"
        />
      </div>
      <p class="text-center text-xs text-muted">
        {{ app.syncProgress.total > 0 ? `${app.syncProgress.done} / ${app.syncProgress.total}` : '…' }}
      </p>
    </div>
    <button
      class="rounded-xl bg-accent px-5 py-3 font-semibold text-accent-ink disabled:opacity-40"
      :disabled="!!app.syncProgress"
      data-testid="relink-button"
      @click="relink"
    >
      {{ t('relink.action') }}
    </button>
  </main>

  <template v-else>
    <BoardScreen />
    <Transition name="drawer" :duration="200">
      <NavDrawer v-if="ui.sheet?.type === 'drawer'" />
    </Transition>
    <!-- A task opens as a full page of its own, sliding subtly from the right like a native screen -->
    <Transition name="page" :duration="{ enter: 180, leave: 140 }">
      <TaskPage v-if="ui.sheet?.type === 'task'" :id="ui.sheet.id" :key="ui.sheet.id" />
    </Transition>
    <!-- A sheet slides out as well as in -->
    <Transition name="sheet" :duration="180">
      <QuickAddSheet v-if="ui.sheet?.type === 'quickadd'" :column="app.layout === 'list' ? null : (app.columns[ui.activeColumn] ?? null)" />
      <ProjectsSheet v-else-if="ui.sheet?.type === 'projects'" />
      <ProjectSwitchSheet v-else-if="ui.sheet?.type === 'project-switch'" />
      <ColumnsSheet v-else-if="ui.sheet?.type === 'columns'" />
      <VaultsSheet v-else-if="ui.sheet?.type === 'vaults'" />
      <FilterSheet v-else-if="ui.sheet?.type === 'filter'" />
      <SortSheet v-else-if="ui.sheet?.type === 'sort'" />
      <HorizonSheet v-else-if="ui.sheet?.type === 'horizon'" />
      <MoveSheet v-else-if="ui.sheet?.type === 'move'" :ids="ui.sheet.ids" />
      <PrioritySheet v-else-if="ui.sheet?.type === 'bulk-priority'" />
      <PlannedSheet v-else-if="ui.sheet?.type === 'bulk-planned'" :ids="ui.sheet.ids ?? [...app.selection]" />
      <TagsSheet v-else-if="ui.sheet?.type === 'bulk-tags'" :ids="ui.sheet.ids ?? [...app.selection]" />
      <ProjectPickerSheet v-else-if="ui.sheet?.type === 'bulk-project'" />
      <BulkMoreSheet v-else-if="ui.sheet?.type === 'bulk-more'" />
      <SettingsSheet v-else-if="ui.sheet?.type === 'settings'" />
      <ViewSheet v-else-if="ui.sheet?.type === 'view'" :id="ui.sheet.id" :query="ui.sheet.query" />
    </Transition>
  </template>

  <!-- The message bar sits at the bottom, left of the add button, or above the toolbar while tasks are selected; it makes room while a card is being dragged -->
  <Transition name="snack">
    <div
      v-if="ui.toast && !ui.dragging"
      class="fixed left-3 z-50 flex items-center gap-2 rounded-lg bg-ink py-2.5 pl-4 text-sm text-surface shadow-lg"
      :class="[
        ui.toast.action ? 'pr-1.5' : 'pr-4',
        ui.sheet
          ? 'top-4 right-3'
          : app.selectedCount > 0
            ? 'bottom-[5.5rem] right-3'
            : app.navVisible
              ? 'bottom-20 right-[5rem]'
              : 'bottom-4 right-[5rem]',
      ]"
      :style="{
        marginTop: ui.sheet ? 'env(safe-area-inset-top)' : undefined,
        marginBottom: ui.sheet ? undefined : 'env(safe-area-inset-bottom)',
        transform: toastDragX ? `translateX(${toastDragX}px)` : undefined,
        opacity: toastDragX ? Math.max(0.2, 1 - Math.abs(toastDragX) / 150) : undefined,
        touchAction: 'pan-y',
      }"
      role="status"
      data-testid="toast"
      @pointerdown="onToastPointerDown"
      @pointermove="onToastPointerMove"
      @pointerup="onToastPointerUp"
      @pointercancel="onToastPointerUp"
    >
      <span class="min-w-0 flex-1 line-clamp-6 break-words">{{ ui.toast.message }}</span>
      <button
        v-if="ui.toast.action"
        class="shrink-0 rounded-md px-3 py-1 font-semibold uppercase tracking-wide text-accent active:bg-white/10"
        data-testid="toast-action"
        @click="ui.toast.action.run()"
      >
        {{ ui.toast.action.label }}
      </button>
    </div>
  </Transition>
</template>
