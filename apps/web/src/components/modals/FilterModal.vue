<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import { storeToRefs } from 'pinia';
import { X, SlidersHorizontal, Calendar, Tag, Trash2, Check } from '@lucide/vue';
import { HORIZONS, isoDay, type Horizon, type TaskSort } from '@jotter/task-filter';
import { useI18n } from '@/composables/useI18n';
import { useSettingsStore } from '@/stores/settings';
import { useProjectStore } from '@/stores/project';
import BaseModal from '@/components/ui/BaseModal.vue';
import type { TaskFilterParams } from '@/types';

const { t } = useI18n();
const settingsStore = useSettingsStore();
const projectStore = useProjectStore();
const { buckets, tasks } = storeToRefs(projectStore);

const props = defineProps<{
  isOpen: boolean;
  currentFilters?: TaskFilterParams;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'apply', filters: TaskFilterParams): void;
}>();

const allTags = computed(() => {
  const tagsSet = new Set<string>();
  tasks.value.forEach((t) => {
    if (t.tags) {
      t.tags.forEach((tag) => tagsSet.add(tag.toLowerCase()));
    }
  });
  return Array.from(tagsSet).sort();
});

// Local state for filters
const search = ref('');
const sortBy = ref<TaskSort | ''>('');
const selectedBuckets = ref<string[]>([]);
const selectedPriorities = ref<string[]>([]);
const selectedTags = ref<string[]>([]);
const tagMode = ref<'any' | 'all'>('any');
const dueDateStatus = ref<'all' | 'has' | 'none'>('all');
const dueAfter = ref('');
const dueBefore = ref('');
const plannedDate = ref('');
const createdAfter = ref('');
const createdBefore = ref('');
const updatedAfter = ref('');
const updatedBefore = ref('');
const hideDoneColumnLocal = ref(false);
const hideArchiveColumnLocal = ref(false);
const planningHorizonLocal = ref<Horizon>('today');

// Watch for isOpen changes to call showModal() / close()
watch(
  () => props.isOpen,
  async (open) => {
    if (open) {
      const filters = props.currentFilters || {};
      // Initialize local state from currentFilters
      search.value = filters.search || '';
      sortBy.value = filters.sort || '';

      selectedBuckets.value = filters.buckets
        ? filters.buckets
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean)
        : [];

      selectedPriorities.value = filters.priorities
        ? filters.priorities
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
        : [];

      selectedTags.value = filters.tags
        ? filters.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      tagMode.value = filters.tag_mode || 'any';

      if (filters.has_due_date === true) {
        dueDateStatus.value = 'has';
      } else if (filters.has_due_date === false) {
        dueDateStatus.value = 'none';
      } else {
        dueDateStatus.value = 'all';
      }

      dueAfter.value = filters.due_after || '';
      dueBefore.value = filters.due_before || '';
      plannedDate.value = filters.planned_date || '';
      createdAfter.value = filters.created_after || '';
      createdBefore.value = filters.created_before || '';
      updatedAfter.value = filters.updated_after || '';
      updatedBefore.value = filters.updated_before || '';
      hideDoneColumnLocal.value = settingsStore.hideDoneColumn;
      hideArchiveColumnLocal.value = settingsStore.hideArchiveColumn;
      planningHorizonLocal.value = settingsStore.planningHorizon;
    }
  },
  { immediate: true }
);

const handleClose = () => {
  handleApply();
};

/** The start of a preset range, as a day: today, or 7 or 30 days back. */
const presetStart = (preset: 'today' | '7days' | '30days') => isoDay(preset === 'today' ? 0 : preset === '7days' ? -7 : -30);

const setCreatedPreset = (preset: 'today' | '7days' | '30days') => {
  createdBefore.value = isoDay();
  createdAfter.value = presetStart(preset);
};

const setUpdatedPreset = (preset: 'today' | '7days' | '30days') => {
  updatedBefore.value = isoDay();
  updatedAfter.value = presetStart(preset);
};

const handleClear = () => {
  search.value = '';
  sortBy.value = '';
  selectedBuckets.value = [];
  selectedPriorities.value = [];
  selectedTags.value = [];
  tagMode.value = 'any';
  dueDateStatus.value = 'all';
  dueAfter.value = '';
  dueBefore.value = '';
  plannedDate.value = '';
  createdAfter.value = '';
  createdBefore.value = '';
  updatedAfter.value = '';
  updatedBefore.value = '';
  hideDoneColumnLocal.value = true;
  hideArchiveColumnLocal.value = true;
  planningHorizonLocal.value = 'today';
};

const handleApply = () => {
  let has_due_date: boolean | null = null;
  if (dueDateStatus.value === 'has') has_due_date = true;
  else if (dueDateStatus.value === 'none') has_due_date = false;

  const filters: TaskFilterParams = {
    search: search.value.trim() || undefined,
    sort: sortBy.value || undefined,
    buckets: selectedBuckets.value.length ? selectedBuckets.value.join(',') : undefined,
    priorities: selectedPriorities.value.length ? selectedPriorities.value.join(',') : undefined,
    tags: selectedTags.value.length ? selectedTags.value.join(',') : undefined,
    tag_mode: selectedTags.value.length ? tagMode.value : undefined,
    has_due_date,
    due_after: dueDateStatus.value !== 'none' && dueAfter.value ? dueAfter.value : undefined,
    due_before: dueDateStatus.value !== 'none' && dueBefore.value ? dueBefore.value : undefined,
    planned_date: plannedDate.value.trim() || undefined,
    created_after: createdAfter.value ? createdAfter.value : undefined,
    created_before: createdBefore.value ? createdBefore.value : undefined,
    updated_after: updatedAfter.value ? updatedAfter.value : undefined,
    updated_before: updatedBefore.value ? updatedBefore.value : undefined,
  };

  settingsStore.hideDoneColumn = hideDoneColumnLocal.value;
  settingsStore.hideArchiveColumn = hideArchiveColumnLocal.value;
  settingsStore.planningHorizon = planningHorizonLocal.value;

  emit('apply', filters);
  emit('close');
};
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="max-w-4xl" content-class="md:max-h-[90vh] focus:outline-none" @close="handleClose">
    <template #header>
      <div class="px-4 py-3 border-b border-theme-border flex justify-between items-center bg-theme-card/50 shrink-0">
        <h3 class="text-sm font-bold text-theme-text-main uppercase tracking-wider flex items-center gap-1.5">
          <SlidersHorizontal class="w-4 h-4 shrink-0 text-theme-accent" />
          {{ t('filterModal.title') }}
        </h3>
        <button
          type="button"
          @click="handleClose"
          class="text-theme-text-muted hover:text-theme-text-main transition-colors p-1 hover:bg-theme-card rounded cursor-pointer"
        >
          <X class="w-4 h-4 shrink-0" />
        </button>
      </div>
    </template>

    <!-- Body -->
    <div class="flex-grow p-6 overflow-y-auto max-h-[70vh] scroller-thin">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <!-- Search Input (Full Width) -->
        <div class="md:col-span-2">
          <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
            {{ t('filterModal.searchLabel') }}
          </label>
          <input
            v-model="search"
            type="text"
            :placeholder="t('filterModal.searchPlaceholder')"
            class="w-full bg-theme-card border border-theme-border rounded px-3 py-2 text-sm text-theme-text-input placeholder-theme-text-muted/40 focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary"
          />
        </div>

        <!-- Columns/Buckets Filter (Full Width) -->
        <div v-if="buckets.length" class="md:col-span-2">
          <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
            {{ t('filterModal.columnsLabel') }}
          </label>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label
              v-for="b in buckets"
              :key="b.name"
              class="flex items-center gap-2 px-3 py-2 rounded border border-theme-border/50 bg-theme-card/30 hover:bg-theme-column/30 transition-all cursor-pointer text-xs text-theme-text-main animate-fade-in"
            >
              <input type="checkbox" :value="b.name" v-model="selectedBuckets" class="accent-theme-primary" />
              <span class="truncate" :title="b.title">{{ b.title }}</span>
            </label>
          </div>
        </div>

        <!-- Left Column: Priorities & Due Date Section -->
        <div class="space-y-6">
          <!-- Priorities Filter -->
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('filterModal.prioritiesLabel') }}
            </label>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <label
                v-for="p in ['none', 'low', 'medium', 'high', 'urgent']"
                :key="p"
                class="flex items-center gap-2 px-2.5 py-1.5 rounded border border-theme-border/50 bg-theme-card/30 hover:bg-theme-column/30 transition-all cursor-pointer text-xs text-theme-text-main"
              >
                <input type="checkbox" :value="p" v-model="selectedPriorities" class="accent-theme-primary" />
                <span>{{ t(`priorityOptions.${p}`) }}</span>
              </label>
            </div>
          </div>

          <!-- Due Date Section -->
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('filterModal.sortLabel') }}
            </label>
            <div class="flex bg-theme-card border border-theme-border rounded-lg p-1 gap-1 mb-4">
              <label
                v-for="option in [
                  { value: '', label: t('filterModal.sortDefault') },
                  { value: 'priority', label: t('filterModal.sortPriority') },
                  { value: 'due', label: t('filterModal.sortDue') },
                  { value: 'position', label: t('filterModal.sortPosition') },
                ] as const"
                :key="option.value"
                class="flex-1 flex items-center justify-center whitespace-nowrap px-2 py-1 rounded text-xs font-semibold cursor-pointer transition-all select-none"
                :class="
                  sortBy === option.value ? 'bg-theme-primary text-white font-bold' : 'text-theme-text-muted hover:text-theme-text-main'
                "
              >
                <input type="radio" :value="option.value" v-model="sortBy" class="hidden" />
                {{ option.label }}
              </label>
            </div>
          </div>

          <!-- Due Date Section -->
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('filterModal.dueDateLabel') }}
            </label>

            <div class="flex items-center gap-2 bg-theme-card border border-theme-border/50 rounded p-1 mb-3">
              <label
                v-for="status in ['all', 'has', 'none'] as const"
                :key="status"
                class="flex-1 flex items-center justify-center whitespace-nowrap px-2 py-1 rounded text-xs font-semibold cursor-pointer transition-all select-none"
                :class="
                  dueDateStatus === status ? 'bg-theme-primary text-white font-bold' : 'text-theme-text-muted hover:text-theme-text-main'
                "
              >
                <input type="radio" :value="status" v-model="dueDateStatus" class="hidden" />
                {{ t(`filterModal.dueDate${status.charAt(0).toUpperCase() + status.slice(1)}`) }}
              </label>
            </div>

            <!-- Date ranges, only editable if not 'none' -->
            <div v-if="dueDateStatus !== 'none'" class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.dueAfterLabel') }}
                </label>
                <input
                  v-model="dueAfter"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.dueBeforeLabel') }}
                </label>
                <input
                  v-model="dueBefore"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
            </div>
          </div>

          <!-- Created Date Section -->
          <div>
            <div class="flex justify-between items-center gap-2 mb-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">
                {{ t('filterModal.createdDateLabel') }}
              </label>
              <div class="flex items-center gap-1 text-[10px] shrink-0">
                <button
                  type="button"
                  @click="setCreatedPreset('today')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer whitespace-nowrap"
                >
                  {{ t('filterModal.presetToday') }}
                </button>
                <button
                  type="button"
                  @click="setCreatedPreset('7days')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer whitespace-nowrap"
                >
                  {{ t('filterModal.presetLast7Days') }}
                </button>
                <button
                  type="button"
                  @click="setCreatedPreset('30days')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer whitespace-nowrap"
                >
                  {{ t('filterModal.presetLast30Days') }}
                </button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.createdAfterLabel') }}
                </label>
                <input
                  v-model="createdAfter"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.createdBeforeLabel') }}
                </label>
                <input
                  v-model="createdBefore"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
            </div>
          </div>

          <!-- Updated Date Section -->
          <div>
            <div class="flex justify-between items-center mb-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">
                {{ t('filterModal.updatedDateLabel') }}
              </label>
              <div class="flex items-center gap-1 text-[10px]">
                <button
                  type="button"
                  @click="setUpdatedPreset('today')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer"
                >
                  {{ t('filterModal.presetToday') }}
                </button>
                <button
                  type="button"
                  @click="setUpdatedPreset('7days')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer"
                >
                  {{ t('filterModal.presetLast7Days') }}
                </button>
                <button
                  type="button"
                  @click="setUpdatedPreset('30days')"
                  class="px-1.5 py-0.5 rounded bg-theme-card border border-theme-border/50 text-theme-text-muted hover:text-theme-text-main cursor-pointer"
                >
                  {{ t('filterModal.presetLast30Days') }}
                </button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.updatedAfterLabel') }}
                </label>
                <input
                  v-model="updatedAfter"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
              <div>
                <label class="block text-[10px] font-bold uppercase tracking-wider text-theme-text-muted mb-1 flex items-center gap-1">
                  <Calendar class="w-3 h-3 text-theme-text-muted" />
                  {{ t('filterModal.updatedBeforeLabel') }}
                </label>
                <input
                  v-model="updatedBefore"
                  type="date"
                  class="w-full bg-theme-card border border-theme-border rounded px-2 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- Right Column: Tags & Layout Options -->
        <div class="space-y-6">
          <!-- Tags Filter -->
          <div v-if="allTags.length">
            <div class="flex justify-between items-center mb-1.5">
              <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">
                {{ t('filterModal.tagsLabel') }}
              </label>

              <!-- Tag matching mode selection -->
              <div class="flex items-center gap-2 bg-theme-card border border-theme-border/50 rounded p-0.5 text-[10px]">
                <button
                  type="button"
                  @click="tagMode = 'any'"
                  class="px-1.5 py-0.5 rounded font-semibold transition-all cursor-pointer"
                  :class="tagMode === 'any' ? 'bg-theme-primary text-white font-bold' : 'text-theme-text-muted hover:text-theme-text-main'"
                >
                  {{ t('filterModal.tagModeAny') }}
                </button>
                <button
                  type="button"
                  @click="tagMode = 'all'"
                  class="px-1.5 py-0.5 rounded font-semibold transition-all cursor-pointer"
                  :class="tagMode === 'all' ? 'bg-theme-primary text-white font-bold' : 'text-theme-text-muted hover:text-theme-text-main'"
                >
                  {{ t('filterModal.tagModeAll') }}
                </button>
              </div>
            </div>

            <div
              class="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto border border-theme-border/40 p-2 rounded bg-theme-card/25 scroller-thin animate-fade-in"
            >
              <label
                v-for="tag in allTags"
                :key="tag"
                class="flex items-center gap-1.5 px-2 py-1 rounded-full border border-theme-border/45 bg-theme-card/40 hover:bg-theme-column/45 cursor-pointer text-[11px] text-theme-text-main transition-all"
                :class="{ 'border-theme-primary/30 bg-theme-primary/10 text-theme-accent font-semibold': selectedTags.includes(tag) }"
              >
                <input type="checkbox" :value="tag" v-model="selectedTags" class="hidden" />
                <Tag class="w-2.5 h-2.5 shrink-0 text-theme-text-muted" />
                <span>{{ tag }}</span>
              </label>
            </div>
          </div>

          <!-- Planned Date Section -->
          <div class="border-t border-theme-border/30 pt-4">
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('filterModal.plannedDateLabel') }}
            </label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="option in [
                  { value: '', label: t('filterModal.plannedAny') },
                  { value: 'today', label: t('filterModal.plannedToday') },
                  { value: 'thisWeek', label: t('filterModal.plannedThisWeek') },
                  { value: 'nextWeek', label: t('filterModal.plannedNextWeek') },
                  { value: 'thisMonth', label: t('filterModal.plannedThisMonth') },
                  { value: 'nextMonth', label: t('filterModal.plannedNextMonth') },
                  { value: 'none', label: t('filterModal.plannedNone') },
                ]"
                :key="option.value"
                type="button"
                @click="plannedDate = option.value"
                class="px-2.5 py-1 rounded text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap"
                :class="
                  plannedDate === option.value
                    ? 'bg-theme-primary text-white border-theme-primary font-bold'
                    : 'bg-theme-card border-theme-border text-theme-text-muted hover:text-theme-text-main'
                "
              >
                {{ option.label }}
              </button>
            </div>
          </div>

          <!-- Layout Options -->
          <div class="border-t border-theme-border/30 pt-4">
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('settingsView.general') }}
            </label>
            <label
              class="flex items-center gap-2 px-3 py-2 rounded border border-theme-border/50 bg-theme-card/30 hover:bg-theme-column/30 transition-all cursor-pointer text-xs text-theme-text-main w-full"
            >
              <input id="hide-done-column-checkbox" type="checkbox" v-model="hideDoneColumnLocal" class="accent-theme-primary" />
              <span>{{ t('doneBucket.hide') }}</span>
            </label>
            <label
              class="flex items-center gap-2 px-3 py-2 mt-2 rounded border border-theme-border/50 bg-theme-card/30 hover:bg-theme-column/30 transition-all cursor-pointer text-xs text-theme-text-main w-full"
            >
              <input id="hide-archive-column-checkbox" type="checkbox" v-model="hideArchiveColumnLocal" class="accent-theme-primary" />
              <span>{{ t('archiveBucket.hide') }}</span>
            </label>
            <label
              class="flex items-center gap-2 px-3 py-2 mt-2 rounded border border-theme-border/50 bg-theme-card/30 transition-all text-xs text-theme-text-main w-full"
            >
              <span>{{ t('planningHorizon.label') }}</span>
              <select
                id="planning-horizon-select"
                v-model="planningHorizonLocal"
                class="ml-auto bg-transparent text-theme-text-main cursor-pointer"
              >
                <option v-for="horizon in HORIZONS" :key="horizon" :value="horizon">{{ t('planningHorizon.' + horizon) }}</option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>

    <!-- Footer Buttons -->
    <template #footer>
      <div class="p-3 border-t border-theme-border flex flex-wrap justify-between items-center gap-2 bg-theme-card/30 shrink-0">
        <button
          type="button"
          @click="handleClear"
          class="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 border border-theme-border hover:bg-theme-column/30 text-theme-text-muted hover:text-theme-text-main rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
          :title="t('filterModal.clearAll')"
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">{{ t('filterModal.clearAll') }}</span>
        </button>

        <div class="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            @click="emit('close')"
            class="px-2.5 sm:px-3.5 py-1.5 border border-theme-border rounded text-xs font-semibold text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/30 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            :title="t('buttons.cancel')"
          >
            <X class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">{{ t('buttons.cancel') }}</span>
          </button>
          <button
            type="button"
            @click="handleApply"
            class="px-3 sm:px-4 py-1.5 bg-theme-primary hover:bg-theme-primary-hover text-white rounded text-xs font-semibold transition-all shadow-sm hover:shadow-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            :title="t('filterModal.apply')"
          >
            <Check class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">{{ t('filterModal.apply') }}</span>
          </button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
