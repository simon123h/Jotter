<script setup lang="ts">
import { ref, nextTick, computed, watch, onMounted, onUnmounted } from 'vue';
import { useEventListener, useStorage } from '@vueuse/core';
import {
  Folder,
  Hash,
  MoreHorizontal,
  Plus,
  Pin,
  GitBranch,
  Settings,
  BookOpen,
  History,
  Layers,
  Bookmark,
  List,
  Columns3,
  Calendar,
  Tag,
  Database,
  Settings2,
  ChevronDown,
  X,
} from '@lucide/vue';
import { storeToRefs } from 'pinia';
import Sortable from 'sortablejs';
import { useSettingsStore } from '@/stores/settings';
import { useModalStore } from '@/stores/modal';
import { useProjectStore } from '@/stores/project';
import { useVaultStore } from '@/stores/vault';
import { isDemoMode } from '@/platform';
import type { Project } from '@/types';
import { useI18n } from '@/composables/useI18n';
import { isServerOnline, checkServerStatus } from '@/api';
import { useSelectionStore } from '@/stores/selection';
import { compareTitles, groupTermToLayout, normalizedQuery, parseQuery, stringifyQuery, type ViewLayout } from '@jotter/task-filter';
import { useRoute } from 'vue-router';
import { filtersToRouteQuery, routeQueryToFilters, viewRouteName } from '@/utils/filterRoute';

const { t } = useI18n();
const route = useRoute();

const props = defineProps<{
  projects: Project[];
  activeProjectId: string;
  syncLoading?: boolean;
  syncSuccess?: boolean;
}>();

const emit = defineEmits<{
  (e: 'create-project', title: string): void;
  (e: 'edit-project', project: Project): void;
  (e: 'enable-git'): void;
  (e: 'save-view'): void;
  (e: 'move-tasks-to-project', payload: { taskIds: string[]; projectId: string }): void;
  (e: 'close'): void;
}>();

const selectionStore = useSelectionStore();
const draggingOverProjectId = ref<string | null>(null);

const onDragOver = (event: DragEvent, projectId: string) => {
  if (selectionStore.draggingTaskIds.length > 0 && projectId !== props.activeProjectId) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    // dragover keeps firing while the pointer is over the row, so the highlight comes back after any stray dragleave
    draggingOverProjectId.value = projectId;
  }
};

const onDragEnter = (projectId: string) => {
  if (selectionStore.draggingTaskIds.length > 0 && projectId !== props.activeProjectId) {
    draggingOverProjectId.value = projectId;
  }
};

const onDragLeave = (event: DragEvent) => {
  // Moving onto a child of the row (icon, title, buttons) fires dragleave for the row too: still inside
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as Node | null)?.contains(next)) return;
  draggingOverProjectId.value = null;
};

const onDrop = (projectId: string) => {
  draggingOverProjectId.value = null;
  const taskIds = selectionStore.draggingTaskIds;
  if (taskIds.length > 0 && projectId !== props.activeProjectId) {
    emit('move-tasks-to-project', { taskIds, projectId });
  }
};

const settingsStore = useSettingsStore();
const { pinnedProjectIds, sortBy } = storeToRefs(settingsStore);

const togglePin = (projectId: string) => {
  if (pinnedProjectIds.value.includes(projectId)) {
    settingsStore.unpinProject(projectId);
  } else {
    settingsStore.pinProject(projectId);
  }
};

// Server Status Checking & Automatic Revalidation
let pingInterval: any = null;
const projectStore = useProjectStore();

const revalidateAndCheckStatus = () => {
  checkServerStatus();
  projectStore.invalidate();
};

const handleFocusOrVisible = () => {
  if (document.visibilityState === 'visible') {
    revalidateAndCheckStatus();
  }
};

const projectsListEl = ref<HTMLElement | null>(null);
let sortableInstance: Sortable | null = null;

const initSortable = () => {
  if (!projectsListEl.value) return;

  if (sortableInstance) {
    sortableInstance.destroy();
    sortableInstance = null;
  }

  sortableInstance = Sortable.create(projectsListEl.value, {
    animation: 150,
    draggable: '[data-project-id]',
    disabled: sortBy.value !== 'manual',
    filter: 'button, input, select, textarea',
    onEnd: (evt) => {
      const { oldDraggableIndex: oldIndex, newDraggableIndex: newIndex } = evt;
      if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return;

      const reordered = [...sortedProjects.value];
      const [moved] = reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, moved);
      settingsStore.setProjectOrder(reordered.map((p) => p.id));
    },
  });
};

watch(sortBy, (newSortBy) => {
  if (sortableInstance) {
    sortableInstance.option('disabled', newSortBy !== 'manual');
  }
});

useEventListener(window, 'focus', revalidateAndCheckStatus);
useEventListener(document, 'visibilitychange', handleFocusOrVisible);

onMounted(() => {
  initSortable();
  revalidateAndCheckStatus();

  pingInterval = setInterval(checkServerStatus, 30000);
});

onUnmounted(() => {
  if (sortableInstance) {
    sortableInstance.destroy();
    sortableInstance = null;
  }
  if (pingInterval) clearInterval(pingInterval);
});

// Computed sorted and pinned projects list
const sortedProjects = computed(() => {
  return props.projects
    .filter((p) => !p.archived)
    .sort((a, b) => {
      const aPinned = pinnedProjectIds.value.includes(a.id);
      const bPinned = pinnedProjectIds.value.includes(b.id);

      // 1. Pinned projects are always displayed first at the top
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;

      // 2. Sort by the user's selected sorting order
      if (sortBy.value === 'manual') {
        const aIndex = settingsStore.projectOrder.indexOf(a.id);
        const bIndex = settingsStore.projectOrder.indexOf(b.id);
        const aHasOrder = aIndex !== -1;
        const bHasOrder = bIndex !== -1;
        if (aHasOrder && bHasOrder) {
          if (aIndex !== bIndex) return aIndex - bIndex;
        } else if (aHasOrder) {
          return -1;
        } else if (bHasOrder) {
          return 1;
        }
      }

      // Fallback/Default: Alphabetical sorting
      return compareTitles(a.title, b.title);
    });
});

// Projects that are put away are listed apart, to open or restore them
const archivedProjects = computed(() => props.projects.filter((p) => p.archived).sort((a, b) => compareTitles(a.title, b.title)));
const showArchived = ref(false);

// Add project input states
const showAddProjectInput = ref(false);
const newProjectTitle = ref('');
const addProjectInput = ref<HTMLInputElement | null>(null);

const triggerAddProject = () => {
  projectsExpanded.value = true;
  showAddProjectInput.value = true;
  nextTick(() => {
    addProjectInput.value?.focus();
  });
};

const handleCreateProject = () => {
  const title = newProjectTitle.value.trim();
  if (!title) {
    showAddProjectInput.value = false;
    return;
  }
  emit('create-project', title);
  newProjectTitle.value = '';
  showAddProjectInput.value = false;
};

const modalStore = useModalStore();

// The saved views of the vault, and the one whose search is in the address. Until the vault has a list of its own, the
// example views are offered once its settings are read.
const savedViews = computed(() => settingsStore.views ?? []);
const viewsExpanded = useStorage('jotter:sidebar:viewsExpanded', true);
const projectsExpanded = useStorage('jotter:sidebar:projectsExpanded', true);

const VIEW_LAYOUT_ICONS: Record<ViewLayout, typeof List> = {
  list: List,
  board: Columns3,
  planning: Calendar,
  tag: Tag,
};
const viewIcon = (query: string) => VIEW_LAYOUT_ICONS[groupTermToLayout(query)];
watch(
  () => settingsStore.loaded,
  (loaded) => {
    if (loaded) settingsStore.offerExampleViews({ upcoming: t('savedViews.upcoming'), recent: t('savedViews.recent') });
  },
  { immediate: true }
);
const viewLocation = (query: string) => {
  const filters = parseQuery(query);
  return { name: viewRouteName(filters), params: { projectId: 'all' }, query: filtersToRouteQuery(filters) };
};
const currentQuery = computed(() => stringifyQuery(routeQueryToFilters(route.query as Record<string, unknown>)));
const isViewActive = (query: string) => props.activeProjectId === 'all' && currentQuery.value === normalizedQuery(query);

const openTimeMachineModal = () => {
  modalStore.openTimeMachine(props.activeProjectId || undefined);
};

// Vault management
const vaultStore = useVaultStore();
const { vaults, activeVault, gitInstalled, switching } = storeToRefs(vaultStore);

onMounted(() => {
  vaultStore.fetchVaults();
});

const onVaultSelected = async (event: Event) => {
  const target = event.target as HTMLSelectElement;
  if (target.value && target.value !== activeVault.value?.id) {
    await vaultStore.selectVault(target.value);
  }
};
</script>

<template>
  <aside
    class="w-64 border-r border-theme-border flex flex-col shrink-0 bg-theme-card fixed inset-y-0 left-0 z-40 shadow-2xl pt-safe pb-safe md:static md:z-auto md:shadow-none md:pt-0 md:pb-0"
  >
    <!-- Server Status Indicator (Only visible when offline) -->
    <div
      v-if="!isServerOnline"
      class="px-4 py-2.5 border-b border-red-500/20 flex items-center justify-between shrink-0 bg-red-500/10 text-red-400"
    >
      <span class="text-[10px] uppercase font-bold tracking-wider text-red-400/80">{{ t('projects.serverStatus') }}</span>
      <div class="flex items-center gap-1.5">
        <span class="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
        <span class="text-[11px] font-semibold font-mono text-red-400"> {{ t('projects.offline') }} </span>
      </div>
    </div>

    <!-- Vault Switcher Header -->
    <div class="px-3 py-2 border-b border-theme-border/60 bg-theme-base/40 flex items-center justify-between gap-1.5">
      <div class="flex items-center gap-1.5 min-w-0 flex-1">
        <Database class="w-3.5 h-3.5 text-theme-accent shrink-0" />
        <div class="relative flex-1 min-w-0">
          <select
            :value="activeVault?.id"
            @change="onVaultSelected"
            class="w-full text-xs font-semibold bg-transparent text-theme-text-main appearance-none pr-5 truncate cursor-pointer hover:text-theme-accent focus:outline-none"
            :title="activeVault?.path"
          >
            <option v-for="v in vaults" :key="v.id" :value="v.id" class="bg-theme-card text-theme-text-main">
              {{ v.name }}
            </option>
          </select>
          <ChevronDown class="w-3 h-3 text-theme-text-muted absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>
      <button
        @click="modalStore.openVaultManage()"
        class="p-1 rounded text-theme-text-muted hover:text-theme-accent hover:bg-theme-column transition-colors cursor-pointer shrink-0"
        :title="t('vaults.manage')"
        data-testid="manage-vaults-btn"
      >
        <Settings2 class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Sidebar Header -->
    <div class="px-4 py-1.5 border-b border-theme-border flex items-center justify-between shrink-0">
      <button
        type="button"
        class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-theme-text-main hover:text-theme-accent transition-colors cursor-pointer"
        :aria-expanded="projectsExpanded"
        data-testid="projects-toggle"
        @click="projectsExpanded = !projectsExpanded"
      >
        <Folder class="w-4 h-4 text-theme-accent shrink-0" />
        <span>{{ t('projects.sidebarTitle') }}</span>
        <ChevronDown
          class="w-3.5 h-3.5 text-theme-text-muted transition-transform duration-200"
          :class="{ '-rotate-90': !projectsExpanded }"
        />
      </button>

      <div class="flex items-center gap-1.5">
        <!-- New Project Button -->
        <button
          type="button"
          @click="triggerAddProject"
          class="p-1 rounded text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/40 transition-colors cursor-pointer"
          :title="t('projects.newProject')"
        >
          <Plus class="w-4 h-4" />
        </button>

        <!-- Close Button (Mobile Only) -->
        <button
          @click="emit('close')"
          class="md:hidden p-1 rounded text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/40"
          :title="t('buttons.close') || 'Close'"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- Inline New Project Input -->
    <div v-if="showAddProjectInput" v-show="projectsExpanded" class="px-2 pt-2 shrink-0">
      <input
        v-model="newProjectTitle"
        ref="addProjectInput"
        type="text"
        :placeholder="t('projects.newProjectPlaceholder')"
        class="w-full bg-theme-base border border-theme-border rounded px-2.5 py-1 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary"
        @keydown.enter="handleCreateProject"
        @blur="handleCreateProject"
      />
    </div>

    <!-- Projects List -->
    <div v-show="projectsExpanded" ref="projectsListEl" class="flex-grow overflow-y-auto p-2 space-y-1 scroller-thin">
      <div v-if="switching" class="flex items-center justify-center gap-2 py-6 text-xs text-theme-text-muted" data-testid="vault-switching">
        <span class="w-3.5 h-3.5 border-2 border-theme-accent border-t-transparent rounded-full animate-spin"></span>
        {{ t('vaults.loading') }}
      </div>

      <!-- Virtual "All Projects" Item -->
      <router-link
        v-if="!switching"
        :to="{
          name: 'project',
          params: { projectId: 'all' },
          query: $route.query,
        }"
        class="project-item group relative flex items-center justify-between px-3 py-1.5 rounded text-sm transition-all duration-200 font-medium animate-fade-in border"
        :class="[
          activeProjectId === 'all'
            ? 'bg-theme-primary/10 text-theme-accent border-theme-primary/15'
            : 'text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main border-transparent',
        ]"
      >
        <div class="flex items-center gap-2 overflow-hidden flex-grow mr-2">
          <Layers class="w-3.5 h-3.5 text-theme-text-muted shrink-0" :class="{ 'text-theme-accent': activeProjectId === 'all' }" />
          <span class="truncate font-sans font-semibold">
            {{ t('projects.allProjects') || 'All Projects' }}
          </span>
        </div>
      </router-link>

      <router-link
        v-for="project in switching ? [] : sortedProjects"
        :key="project.id"
        :data-project-id="project.id"
        :to="{
          name: 'project',
          params: { projectId: project.id },
          query: $route.query,
        }"
        class="project-item group relative flex items-center justify-between px-3 py-1.5 rounded text-sm transition-all duration-200 font-medium animate-fade-in"
        :class="[
          project.id === activeProjectId
            ? 'bg-theme-primary/10 text-theme-accent border border-theme-primary/15'
            : 'text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main border border-transparent',
          sortBy === 'manual' ? 'cursor-grab' : 'cursor-pointer',
          project.id === draggingOverProjectId
            ? '!border-theme-primary !bg-theme-primary/15 scale-[1.03] shadow-lg shadow-theme-primary/10 ring-2 ring-theme-primary/30 z-10 text-theme-accent'
            : '',
          selectionStore.draggingTaskIds.length > 0 ? 'dragging-active' : '',
        ]"
        @dragover="onDragOver($event, project.id)"
        @dragenter.prevent="onDragEnter(project.id)"
        @dragleave="onDragLeave"
        @drop="onDrop(project.id)"
      >
        <!-- Project Title -->
        <div class="flex items-center gap-2 overflow-hidden flex-grow mr-2">
          <Hash class="w-3.5 h-3.5 text-theme-text-muted shrink-0" :class="{ 'text-theme-accent': project.id === draggingOverProjectId }" />
          <span class="truncate font-sans">
            {{ project.title }}
          </span>
        </div>

        <!-- Project Actions -->
        <div class="flex items-center gap-1 shrink-0">
          <span
            v-if="project.id === draggingOverProjectId && selectionStore.draggingTaskIds.length > 0"
            class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-theme-primary text-white animate-pulse shadow-md shadow-theme-primary/50"
          >
            +{{ selectionStore.draggingTaskIds.length }}
          </span>
          <template v-else>
            <!-- Pin Toggle Button -->
            <button
              @click.stop.prevent="togglePin(project.id)"
              class="p-0.5 rounded transition-all cursor-pointer"
              :class="
                pinnedProjectIds.includes(project.id)
                  ? 'text-theme-accent opacity-100'
                  : 'text-theme-text-muted hover:text-theme-text-main opacity-70 md:opacity-0 md:group-hover:opacity-100'
              "
              :title="pinnedProjectIds.includes(project.id) ? t('projects.unpinProject') : t('projects.pinProject')"
            >
              <Pin class="w-3 h-3" :class="{ 'fill-theme-accent': pinnedProjectIds.includes(project.id) }" />
            </button>

            <!-- Edit Icon -->
            <div class="flex items-center gap-1 shrink-0 transition-opacity">
              <!-- Edit Project Button -->
              <button
                @click.stop.prevent="emit('edit-project', project)"
                class="p-1.5 text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column rounded transition-colors cursor-pointer"
                :title="t('projects.editProject')"
              >
                <MoreHorizontal class="w-3.5 h-3.5" />
              </button>
            </div>
          </template>
        </div>
      </router-link>
    </div>

    <!-- Archived projects: put away, opened and restored from here -->
    <div v-if="archivedProjects.length && !switching" class="px-2 pb-1 shrink-0" data-testid="archived-projects">
      <button
        class="w-full flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-theme-text-muted hover:text-theme-text-main cursor-pointer"
        :aria-expanded="showArchived"
        data-testid="archived-toggle"
        @click="showArchived = !showArchived"
      >
        <ChevronDown class="w-3 h-3 transition-transform" :class="{ '-rotate-90': !showArchived }" />
        {{ t('projects.archivedGroup', { count: archivedProjects.length }) }}
      </button>
      <div v-if="showArchived" class="space-y-0.5 max-h-40 overflow-y-auto scroller-thin">
        <router-link
          v-for="project in archivedProjects"
          :key="project.id"
          :to="{ name: 'project', params: { projectId: project.id }, query: $route.query }"
          class="group flex items-center justify-between px-3 py-1 rounded text-sm border"
          :class="
            project.id === activeProjectId
              ? 'bg-theme-primary/10 text-theme-accent border-theme-primary/15'
              : 'text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main border-transparent'
          "
          data-testid="archived-project"
        >
          <span class="truncate">{{ project.title }}</span>
          <button
            @click.stop.prevent="emit('edit-project', project)"
            class="p-1 text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column rounded cursor-pointer"
            :title="t('projects.editProject')"
          >
            <MoreHorizontal class="w-3.5 h-3.5" />
          </button>
        </router-link>
      </div>
    </div>

    <!-- Add Project Action at Bottom of Sidebar -->
    <!-- Saved views: searches kept under a name -->
    <div v-if="savedViews.length" class="shrink-0 border-t border-theme-border" data-testid="saved-views">
      <div class="px-4 py-1.5 border-b border-theme-border flex items-center justify-between shrink-0">
        <button
          type="button"
          class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-theme-text-main hover:text-theme-accent transition-colors cursor-pointer"
          :aria-expanded="viewsExpanded"
          data-testid="saved-views-toggle"
          @click="viewsExpanded = !viewsExpanded"
        >
          <Bookmark class="w-4 h-4 text-theme-accent shrink-0" />
          <span>{{ t('savedViews.title') }}</span>
          <ChevronDown
            class="w-3.5 h-3.5 text-theme-text-muted transition-transform duration-200"
            :class="{ '-rotate-90': !viewsExpanded }"
          />
        </button>
        <button
          type="button"
          class="p-1 rounded text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/40 transition-colors cursor-pointer"
          :title="t('savedViews.saveTitle')"
          data-testid="saved-views-add"
          @click="emit('save-view')"
        >
          <Plus class="w-4 h-4" />
        </button>
      </div>
      <div v-show="viewsExpanded" class="px-2 py-1.5 space-y-0.5">
        <router-link
          v-for="view in savedViews"
          :key="view.id"
          :to="viewLocation(view.query)"
          class="group relative flex items-center justify-between px-3 py-1.5 rounded text-sm transition-all duration-200 font-medium border"
          :class="
            isViewActive(view.query)
              ? 'bg-theme-primary/10 text-theme-accent border-theme-primary/15'
              : 'text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main border-transparent'
          "
          data-testid="saved-view"
        >
          <div class="flex items-center gap-2 overflow-hidden flex-grow mr-2">
            <component
              :is="viewIcon(view.query)"
              class="w-3.5 h-3.5 shrink-0"
              :class="isViewActive(view.query) ? 'text-theme-accent' : 'text-theme-text-muted'"
            />
            <span class="truncate font-sans font-semibold">{{ view.name }}</span>
          </div>
          <button
            type="button"
            class="opacity-0 group-hover:opacity-100 p-0.5 rounded text-theme-text-muted hover:text-theme-text-main transition-opacity cursor-pointer"
            :title="t('savedViews.edit')"
            data-testid="saved-view-edit"
            @click.stop.prevent="modalStore.openViewEdit(view)"
          >
            <MoreHorizontal class="w-3.5 h-3.5" />
          </button>
        </router-link>
      </div>
    </div>

    <!-- Sidebar Footer Actions -->
    <div class="mt-auto p-3 border-t border-theme-border flex flex-col gap-0.5 shrink-0 bg-transparent">
      <!-- Time Machine (Git vaults only); tints while a restore runs / succeeds -->
      <button
        v-if="activeVault?.is_git"
        @click="openTimeMachineModal"
        class="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded transition-all duration-300 cursor-pointer"
        :class="
          syncSuccess
            ? 'bg-emerald-500/10 text-emerald-500 dark:text-emerald-400'
            : syncLoading
              ? 'bg-theme-column/20 text-theme-text-main animate-pulse'
              : 'text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/30'
        "
        :title="t('sidebar.timeMachineTooltip')"
      >
        <History class="w-3.5 h-3.5" />
        <span>{{ t('timeMachineModal.title') }}</span>
      </button>

      <!-- Enable Git versioning for non-Git vaults -->
      <button
        v-else-if="activeVault && !isDemoMode"
        @click="emit('enable-git')"
        :disabled="!gitInstalled || syncLoading"
        :title="gitInstalled ? t('commit.enableTooltip') : t('commit.gitMissing')"
        class="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded text-theme-text-muted transition-all cursor-pointer hover:text-theme-text-main hover:bg-theme-column/30 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <GitBranch class="w-3.5 h-3.5" />
        <span>{{ t('commit.enable') }}</span>
      </button>

      <!-- Documentation Link -->
      <a
        href="https://simon123h.github.io/Jotter/"
        target="_blank"
        rel="noopener noreferrer"
        class="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded border border-transparent text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main transition-all cursor-pointer"
      >
        <BookOpen class="w-3.5 h-3.5" />
        <span>{{ t('views.documentation') }}</span>
      </a>

      <!-- Settings Button -->
      <router-link
        :to="{ name: 'settings', query: $route.query }"
        class="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded border transition-all cursor-pointer"
        :class="
          $route.name === 'settings'
            ? 'bg-theme-primary/10 border-theme-primary/15 text-theme-accent'
            : 'bg-transparent border-transparent text-theme-text-muted hover:bg-theme-column/30 hover:text-theme-text-main'
        "
      >
        <Settings class="w-3.5 h-3.5" />
        <span>{{ t('views.settings') }}</span>
      </router-link>
    </div>
  </aside>
</template>

<style scoped>
.project-item.dragging-active * {
  pointer-events: none;
}

/* Fade/Slide transition for premium micro-animations */
.fade-enter-active,
.fade-leave-active {
  transition:
    opacity 0.18s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.18s cubic-bezier(0.4, 0, 0.2, 1);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
