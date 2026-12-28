<script setup lang="ts">
import { ref, computed } from 'vue';
import { Trash2 } from '@lucide/vue';
import { useRouter } from 'vue-router';
import { useSettingsStore } from '@/stores/settings';
import { useI18n } from '@/composables/useI18n';
import BaseModal from '@/components/ui/BaseModal.vue';
import type { SavedView } from '@/types';
import { parseQuery, groupTermToLayout, setQueryLayout, type ViewLayout } from '@jotter/shared/task-filter';
import { filtersToRouteQuery, viewRouteName } from '@/utils/filterRoute';

const props = defineProps<{
  isOpen: boolean;
  /** The view to change; none: a new one is made from `initialQuery`. */
  view?: SavedView;
  initialQuery?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const { t } = useI18n();
const router = useRouter();
const settingsStore = useSettingsStore();

const name = ref(props.view?.name ?? '');
const query = ref(props.view?.query ?? props.initialQuery ?? '');
const scopeProject = ref(props.view?.scope === 'project');
const canSave = computed(() => !!name.value.trim() && !!query.value.trim());

const layoutOptions: { value: ViewLayout; labelKey: string }[] = [
  { value: 'list', labelKey: 'savedViews.layoutList' },
  { value: 'board', labelKey: 'savedViews.layoutBoard' },
  { value: 'planning', labelKey: 'savedViews.layoutPlanning' },
  { value: 'tag', labelKey: 'savedViews.layoutTag' },
];
const selectedLayout = computed(() => groupTermToLayout(query.value));
const setLayout = (layout: ViewLayout) => {
  query.value = setQueryLayout(query.value, layout);
};

const save = () => {
  if (!canSave.value) return;
  const scope = scopeProject.value ? 'project' : undefined;
  if (props.view) {
    settingsStore.updateView(props.view.id, { name: name.value.trim(), query: query.value.trim(), scope });
  } else {
    const created = settingsStore.addView(name.value, query.value);
    if (scope === 'project') settingsStore.updateView(created.id, { scope });
    // The new view is the one in view: the address says so, and the sidebar marks it
    const filters = parseQuery(created.query);
    router.push({ name: viewRouteName(filters), params: { projectId: 'all' }, query: filtersToRouteQuery(filters) });
  }
  emit('close');
};

const remove = () => {
  if (props.view) settingsStore.removeView(props.view.id);
  emit('close');
};
</script>

<template>
  <BaseModal
    :is-open="isOpen"
    max-width="max-w-xl"
    :title="view ? t('savedViews.editTitle') : t('savedViews.saveTitle')"
    @close="emit('close')"
  >
    <form class="p-4 space-y-4" @submit.prevent="save">
      <label class="block space-y-1">
        <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('savedViews.name') }}</span>
        <input
          v-model="name"
          type="text"
          autofocus
          :placeholder="t('savedViews.namePlaceholder')"
          class="w-full bg-theme-card border border-theme-border rounded px-3 py-2 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary"
          data-testid="view-name"
        />
      </label>
      <div class="space-y-1">
        <span class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('savedViews.layout') }}</span>
        <div
          class="grid grid-cols-4 gap-1 p-1 bg-theme-card border border-theme-border rounded"
          role="group"
          :aria-label="t('savedViews.layout')"
        >
          <button
            v-for="opt in layoutOptions"
            :key="opt.value"
            type="button"
            class="px-2 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer"
            :class="
              selectedLayout === opt.value
                ? 'bg-theme-primary text-white'
                : 'text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/40'
            "
            :data-testid="`view-layout-${opt.value}`"
            @click="setLayout(opt.value)"
          >
            {{ t(opt.labelKey) }}
          </button>
        </div>
      </div>

      <label class="block space-y-1">
        <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('savedViews.query') }}</span>
        <input
          v-model="query"
          type="text"
          class="w-full bg-theme-card border border-theme-border rounded px-3 py-2 text-sm font-mono text-theme-text-input focus:outline-none focus:border-theme-primary"
          data-testid="view-query"
        />
        <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('savedViews.scope') }}</span>
        <label class="flex items-center gap-2 text-sm text-theme-text-main cursor-pointer select-none">
          <input v-model="scopeProject" type="checkbox" class="rounded border-theme-border text-theme-primary" />
          <span>{{ t('savedViews.scopeProject') }}</span>
        </label>
      </label>

      <div class="flex items-center justify-between gap-2 pt-2 border-t border-theme-border">
        <button
          v-if="view"
          type="button"
          class="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/10 rounded transition-all cursor-pointer"
          data-testid="view-delete"
          @click="remove"
        >
          <Trash2 class="w-4 h-4" /> {{ t('savedViews.delete') }}
        </button>
        <span v-else></span>
        <div class="flex gap-2">
          <button
            type="button"
            class="px-4 py-2 border border-theme-border rounded text-sm font-semibold text-theme-text-muted hover:text-theme-text-main hover:bg-theme-column/30 transition-all cursor-pointer"
            @click="emit('close')"
          >
            {{ t('buttons.cancel') }}
          </button>
          <button
            type="submit"
            :disabled="!canSave"
            class="px-5 py-2 bg-theme-primary hover:bg-theme-primary-hover text-white rounded text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer"
            data-testid="view-save"
          >
            {{ t('buttons.save') }}
          </button>
        </div>
      </div>
    </form>
  </BaseModal>
</template>
