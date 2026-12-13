<script setup lang="ts">
import { ref } from 'vue';
import {
  Database,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  Folder,
  Pin,
  Pencil,
  Plus,
  ListFilter,
  Columns3,
  CalendarClock,
  Tag,
  LayoutGrid,
  Settings,
} from '@lucide/vue';
import { groupTermToLayout } from '@jotter/task-filter';
import { t } from '@/i18n';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';

const app = useAppStore();
const ui = useUiStore();
const projectsOpen = ref(true);
const viewsOpen = ref(true);

const VIEW_ICONS: Record<string, typeof ListFilter> = {
  board: Columns3,
  kanban: Columns3,
  planning: CalendarClock,
  schedule: CalendarClock,
  due: CalendarClock,
  tags: Tag,
  tag: Tag,
  matrix: LayoutGrid,
  list: ListFilter,
};
const viewIcon = (query: string) => VIEW_ICONS[groupTermToLayout(query)] ?? ListFilter;

async function select(id: string) {
  await app.selectProject(id);
  ui.close();
}

async function openView(id: string) {
  await app.openView(id);
  ui.close();
}

// A swipe towards the left edge closes the drawer, as it does in other Android apps
let start = { x: 0, y: 0 };
const onTouchStart = (e: TouchEvent) => (start = { x: e.touches[0].clientX, y: e.touches[0].clientY });
const onTouchEnd = (e: TouchEvent) => {
  const touch = e.changedTouches[0];
  if (touch.clientX - start.x < -60 && Math.abs(touch.clientY - start.y) < 40) ui.close();
};

const row = 'flex h-11 w-full items-center gap-3.5 rounded-full px-4 text-left text-[0.95rem] font-medium active:bg-line';
</script>

<template>
  <div class="fixed inset-0 z-40" role="dialog" aria-modal="true" :aria-label="t('nav.menu')" data-testid="drawer">
    <div class="drawer-scrim absolute inset-0 bg-black/40" data-testid="drawer-scrim" @click="ui.close()"></div>
    <aside
      class="drawer-panel absolute inset-y-0 left-0 flex w-[min(85%,20rem)] flex-col bg-card shadow-2xl"
      style="padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom)"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >
      <!-- App header & vault switcher -->
      <div class="shrink-0 border-b border-line px-4 pb-3 pt-4">
        <div class="flex items-center justify-between gap-3">
          <span class="text-xl font-semibold tracking-tight">{{ t('app.name') }}</span>
          <button
            class="flex min-h-10 min-w-0 max-w-[12.5rem] items-center gap-2 rounded-xl border border-line/80 bg-surface/70 px-3 py-1.5 text-sm font-medium text-ink active:bg-line"
            :aria-label="t('nav.switchVault')"
            data-testid="drawer-vault"
            @click="ui.open({ type: 'vaults' })"
          >
            <Database class="h-4 w-4 shrink-0 text-muted" />
            <span class="truncate">{{ app.vault?.name }}</span>
            <ChevronsUpDown class="h-4 w-4 shrink-0 text-muted" />
          </button>
        </div>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <div class="flex items-center justify-between px-4 pb-1 pt-3">
          <button class="flex items-center gap-1.5 text-sm font-medium text-muted active:text-ink" @click="projectsOpen = !projectsOpen">
            <ChevronDown v-if="projectsOpen" class="h-4 w-4" />
            <ChevronRight v-else class="h-4 w-4" />
            {{ t('nav.projects') }}
          </button>
          <button
            class="-mr-2 flex h-8 w-8 items-center justify-center rounded-full text-muted active:bg-line"
            :aria-label="t('nav.manageProjects')"
            data-testid="drawer-manage-projects"
            @click="ui.open({ type: 'projects' })"
          >
            <Pencil class="h-4 w-4" />
          </button>
        </div>

        <nav v-if="projectsOpen" aria-label="Projects">
          <button
            v-for="p in app.orderedProjects"
            :key="p.id"
            :class="[row, p.id === app.projectId && !app.scoped ? 'bg-accent/15 text-accent' : '']"
            :aria-current="p.id === app.projectId && !app.scoped ? 'page' : undefined"
            data-testid="drawer-project"
            @click="select(p.id)"
          >
            <Folder class="h-5 w-5 shrink-0" />
            <span class="min-w-0 flex-1 truncate">{{ p.title }}</span>
            <Pin v-if="app.pinned.includes(p.id)" class="h-4 w-4 shrink-0 fill-current opacity-60" data-testid="drawer-pinned" />
          </button>
          <button :class="`${row} text-muted`" data-testid="drawer-new-project" @click="ui.open({ type: 'projects' })">
            <Plus class="h-5 w-5 shrink-0" />{{ t('nav.newProject') }}
          </button>
        </nav>

        <!-- Saved searches, across all projects -->
        <div v-if="app.views.length" class="pt-2" data-testid="drawer-views">
          <button
            class="flex w-full items-center gap-1.5 px-4 pb-1 pt-2 text-sm font-medium text-muted active:text-ink"
            @click="viewsOpen = !viewsOpen"
          >
            <ChevronDown v-if="viewsOpen" class="h-4 w-4" />
            <ChevronRight v-else class="h-4 w-4" />
            {{ t('views.title') }}
          </button>
          <template v-if="viewsOpen">
            <div v-for="v in app.views" :key="v.id" class="flex items-center">
              <button
                :class="[row, 'min-w-0 flex-1', app.savedViewId === v.id ? 'bg-accent/15 text-accent' : '']"
                :aria-current="app.savedViewId === v.id ? 'page' : undefined"
                data-testid="drawer-view"
                @click="openView(v.id)"
              >
                <component :is="viewIcon(v.query)" class="h-5 w-5 shrink-0" />
                <span class="min-w-0 flex-1 truncate">{{ v.name }}</span>
              </button>
              <button
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted active:bg-line"
                :aria-label="t('views.edit')"
                data-testid="drawer-view-edit"
                @click="ui.open({ type: 'view', id: v.id })"
              >
                <Pencil class="h-4 w-4" />
              </button>
            </div>
          </template>
        </div>
      </div>

      <div class="shrink-0 border-t border-line px-3 py-2">
        <button :class="row" data-testid="drawer-settings" @click="ui.open({ type: 'settings' })">
          <Settings class="h-5 w-5 shrink-0 text-muted" />{{ t('nav.settings') }}
        </button>
      </div>
    </aside>
  </div>
</template>
