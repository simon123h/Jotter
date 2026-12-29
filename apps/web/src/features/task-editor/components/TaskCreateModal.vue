<script setup lang="ts">
import { ref, watch, nextTick, onUnmounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import { Plus, X } from '@lucide/vue';
import type { BucketName } from '@/types';
import type { Weekday } from '@jotter/vault-format/types';
import { createTask } from '@/api';
import { useI18n } from '@/composables/useI18n';
import { useProjectStore } from '@/stores/project';
import { parseTitleState } from '@jotter/shared/title-parser';
import { duplicateOf } from '@jotter/shared/links';
import { useTaskAutocomplete } from '@/composables/useTaskAutocomplete';
import BaseModal from '@/components/ui/BaseModal.vue';
import TaskFormFields from './TaskFormFields.vue';
import TaskRepeatDetails from './TaskRepeatDetails.vue';
import TaskRemindersField from './TaskRemindersField.vue';
import { repeatOf } from '../composables/useTaskEditor';
import { REPEAT_UNITS } from '@/utils/repeat';
import { useAheadNotice } from '@/composables/useAheadNotice';
import { keywordDates } from '@/utils/keywordDates';
import { sanitizeTags } from '@/utils/tagUtils';

const { locale, t } = useI18n();
const route = useRoute();
const projectStore = useProjectStore();
const { buckets, projects } = storeToRefs(projectStore);

const activeProjectId = computed(() => (route?.params?.projectId as string) || '');
const isAllProjects = computed(() => !activeProjectId.value || activeProjectId.value === 'all');
const selectedProjectId = ref('');

const props = defineProps<{
  isOpen: boolean;
  defaultBucket?: BucketName;
  initialPriority?: string;
  initialColor?: string | null;
  initialPlanned?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'success'): void;
}>();

const title = ref('');
const ignoredKeywords = ref<Set<string>>(new Set());
const bucket = ref<BucketName>(props.defaultBucket || 'todo');
const tags = ref('');
const body = ref('');
const dueDate = ref('');
const plannedDate = ref(props.initialPlanned || '');
const priority = ref(props.initialPriority || '');
const color = ref<string | null>(props.initialColor || null);
const repeatKind = ref('');
const repeatUnit = ref('');
const repeatEvery = ref(1);
const repeatFrom = ref('completion');
const repeatWeekdays = ref<Weekday[]>([]);
const reminders = ref<string[]>([]);
const loading = ref(false);

const pickRepeat = () => {
  if (repeatKind.value === 'custom') {
    repeatUnit.value = repeatUnit.value || 'week';
    repeatEvery.value = repeatEvery.value > 1 ? repeatEvery.value : 2;
  } else {
    repeatUnit.value = repeatKind.value;
    repeatEvery.value = 1;
  }
};
const error = ref<string | null>(null);

/** A task of this project that already holds the address in the title or the notes. */
const duplicate = computed(() => duplicateOf(`${title.value}\n${body.value}`, projectStore.tasks));

const formFieldsRef = ref<InstanceType<typeof TaskFormFields> | null>(null);
const titleInput = computed(() => formFieldsRef.value?.titleInputRef);
const markdownEditor = computed(() => formFieldsRef.value?.markdownEditorRef);

const addChecklistItem = () => {
  nextTick(() => {
    markdownEditor.value?.appendTextAndFocus('- [ ] ');
  });
};

const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' || event.key === 'Esc') {
    emit('close');
  } else if (event.ctrlKey && event.key === 'Enter') {
    event.preventDefault();
    handleSubmit();
  }
};

const lastMatchedKeyword = ref<string | null>(null);
/** The date the keyword in the title stands for, and taking it back (see keywordDates). */
const keywordDate = keywordDates(
  (field) => (field === 'dueDate' ? dueDate : plannedDate).value,
  (field, value) => ((field === 'dueDate' ? dueDate : plannedDate).value = value)
);
const lastMatchedPriority = ref<string | null>(null);
const matchedRepeat = ref<string | null>(null);
const lastExtractedTags = ref<string[]>([]);

// Autocomplete State and Logic
const { showAutocomplete, autocompleteIndex, filteredBuckets, checkAutocomplete, selectAutocompleteItem, handleTitleKeyDown } =
  useTaskAutocomplete(title, titleInput);

// Reset form when modal opens
watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      title.value = '';
      ignoredKeywords.value = new Set();
      bucket.value = props.defaultBucket || 'todo';
      if (projects.value.length === 0) {
        projectStore.fetchProjects().then(() => {
          if (!selectedProjectId.value) {
            selectedProjectId.value = projects.value[0]?.id || '';
          }
        });
      }
      selectedProjectId.value = projects.value[0]?.id || '';
      tags.value = '';
      body.value = '';
      dueDate.value = '';
      plannedDate.value = props.initialPlanned || '';
      priority.value = props.initialPriority || '';
      color.value = props.initialColor || null;
      repeatKind.value = '';
      repeatUnit.value = '';
      repeatEvery.value = 1;
      repeatFrom.value = 'completion';
      repeatWeekdays.value = [];
      reminders.value = [];
      error.value = null;
      lastMatchedKeyword.value = null;
      keywordDate.reset();
      lastMatchedPriority.value = null;
      lastExtractedTags.value = [];
      showAutocomplete.value = false;
      autocompleteIndex.value = 0;

      window.addEventListener('keydown', handleKeyDown);

      nextTick(() => {
        titleInput.value?.focus();
      });
    } else {
      window.removeEventListener('keydown', handleKeyDown);
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
});

// Watch for date keywords, hashtags, and bucket routing in the title in real-time
watch([title, () => ignoredKeywords.value], ([newTitle, newIgnored]) => {
  const bucketNames = buckets.value.map((b) => b.name);
  const result = parseTitleState(newTitle, locale.value, bucketNames, newIgnored);

  matchedRepeat.value = result.matchedRepeat;

  // 1. Due & Planned Date Sync
  if (result.matchedKeyword) {
    if (result.matchedKeyword !== lastMatchedKeyword.value) {
      // The keyword sets one of the two dates and leaves the other as it is; going away it gives the old value back
      keywordDate.apply(result);
      lastMatchedKeyword.value = result.matchedKeyword;
    }
  } else {
    keywordDate.clear();
    lastMatchedKeyword.value = null;
  }

  // 2. Tags Sync
  const currentTags = result.tags;
  const lastTags = lastExtractedTags.value;
  const isTagsEqual = currentTags.length === lastTags.length && currentTags.every((t, idx) => t === lastTags[idx]);
  if (!isTagsEqual) {
    const inputTags = tags.value
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const tagsToRemove = lastTags.filter((t) => !currentTags.includes(t));
    let updatedTags = inputTags.filter((t) => !tagsToRemove.includes(t));

    currentTags.forEach((t) => {
      if (!updatedTags.includes(t)) {
        updatedTags.push(t);
      }
    });

    tags.value = updatedTags.join(', ');
    lastExtractedTags.value = [...currentTags];
  }

  // 3. Bucket/Column Sync
  if (result.bucket) {
    bucket.value = result.bucket as BucketName;
  }

  // 4. Priority Sync
  if (result.matchedPriority) {
    if (result.matchedPriority !== lastMatchedPriority.value) {
      priority.value = result.priority || '';
      lastMatchedPriority.value = result.matchedPriority;
    }
  } else {
    if (lastMatchedPriority.value) {
      priority.value = '';
    }
    lastMatchedPriority.value = null;
  }
});

const notifyAhead = useAheadNotice();

const handleSubmit = async () => {
  if (loading.value) return;

  const bucketNames = buckets.value.map((b) => b.name);
  const parseResult = parseTitleState(title.value, locale.value, bucketNames, ignoredKeywords.value);
  const finalTitle = parseResult.cleanTitle;

  if (!finalTitle) {
    error.value = t('errors.titleRequired');
    return;
  }

  loading.value = true;
  error.value = null;
  try {
    const tagArray = sanitizeTags(tags.value);

    const targetProjectId = isAllProjects.value ? selectedProjectId.value : activeProjectId.value;
    await createTask(targetProjectId, {
      title: finalTitle,
      bucket: bucket.value,
      tags: tagArray,
      body: body.value,
      due_date: dueDate.value || undefined,
      priority: priority.value || undefined,
      repeat:
        (parseResult.repeat
          ? { ...parseResult.repeat, from: dueDate.value ? 'due' : 'completion' }
          : repeatOf({
              repeatKind: repeatKind.value,
              repeatUnit: repeatUnit.value,
              repeatEvery: repeatEvery.value,
              repeatFrom: repeatFrom.value,
              repeatWeekdays: repeatWeekdays.value,
            })) ?? undefined,
      color: color.value || undefined,
      planned_date: plannedDate.value || undefined,
      reminders: [...new Set(reminders.value.filter(Boolean))].sort(),
    });

    notifyAhead(plannedDate.value);
    emit('success');
    emit('close');
  } catch (err: any) {
    error.value = t('errors.createTask', { message: err.message || err });
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="max-w-5xl" content-class="md:max-h-[90vh]" :title="t('createModalTitle')" @close="emit('close')">
    <!-- Error Alert -->
    <div v-if="error" class="mx-4 mt-3 p-2.5 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded shrink-0">
      {{ error }}
    </div>

    <!-- Form Body -->
    <form @submit.prevent="handleSubmit" class="p-4 overflow-y-auto flex-grow space-y-3.5 scroller-thin">
      <TaskFormFields
        ref="formFieldsRef"
        v-model:title="title"
        v-model:ignored-keywords="ignoredKeywords"
        v-model:bucket="bucket"
        v-model:priority="priority"
        v-model:tags="tags"
        v-model:planned-date="plannedDate"
        v-model:due-date="dueDate"
        v-model:color="color"
        v-model:body="body"
        :buckets="buckets"
        :show-autocomplete="showAutocomplete"
        :autocomplete-index="autocompleteIndex"
        :filtered-buckets="filteredBuckets"
        :title-placeholder="t('form.titlePlaceholder')"
        :markdown-label="t('form.markdownLabel')"
        :markdown-placeholder="t('form.markdownPlaceholder')"
        :markdown-rows="10"
        :title-required="true"
        :has-repeat-column="true"
        :has-reminders-column="true"
        @check-autocomplete="checkAutocomplete"
        @select-autocomplete="selectAutocompleteItem"
        @hover-autocomplete="autocompleteIndex = $event"
        @blur-title="showAutocomplete = false"
        @title-keydown="handleTitleKeyDown"
        @add-checklist="addChecklistItem"
      >
        <template #after-due>
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.repeatLabel') }}</label>
            <select
              v-model="repeatKind"
              class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
              data-testid="task-repeat"
              @change="pickRepeat"
            >
              <option value="">{{ t('form.repeatNever') }}</option>
              <option v-for="u in REPEAT_UNITS" :key="u" :value="u">{{ t('repeat.once.' + u) }}</option>
              <option value="custom">{{ t('form.repeatCustom') }}</option>
            </select>
          </div>
        </template>

        <template #repeat-details>
          <TaskRepeatDetails
            v-model:repeat-every="repeatEvery"
            v-model:repeat-unit="repeatUnit"
            v-model:repeat-from="repeatFrom"
            v-model:repeat-weekdays="repeatWeekdays"
            :repeat-kind="repeatKind"
          />
        </template>

        <template #after-color>
          <TaskRemindersField v-model="reminders" :due-date="dueDate" />
        </template>

        <template #after-title>
          <p
            v-if="duplicate"
            class="-mt-2 p-2 bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 text-xs rounded"
            data-testid="duplicate-hint"
          >
            {{ t('form.alreadySaved', { title: duplicate.title }) }}
          </p>
        </template>

        <template #before-meta>
          <!-- Project Selector (when in All Projects / Saved View) -->
          <div v-if="isAllProjects">
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.projectLabel') }}</label>
            <select
              v-model="selectedProjectId"
              data-testid="project-select"
              class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
            >
              <option v-for="p in projects" :key="p.id" :value="p.id">{{ p.title }}</option>
            </select>
          </div>
        </template>
      </TaskFormFields>
    </form>

    <!-- Footer Buttons -->
    <template #footer>
      <div class="px-4 py-3 border-t border-theme-border flex flex-wrap justify-end gap-2 bg-theme-card/30 shrink-0">
        <button
          type="button"
          @click="emit('close')"
          class="text-sm font-semibold px-2.5 sm:px-3 py-1.5 bg-theme-card hover:bg-theme-column/80 text-slate-200 border border-theme-border rounded transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          :disabled="loading"
          :title="t('buttons.cancel')"
        >
          <X class="w-4 h-4" />
          <span class="hidden sm:inline">{{ t('buttons.cancel') }}</span>
        </button>
        <button
          type="submit"
          @click="handleSubmit"
          class="text-sm font-semibold px-2.5 sm:px-3 py-1.5 bg-theme-primary hover:bg-theme-primary-hover text-white rounded shadow-sm transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          :disabled="loading"
          :title="t('buttons.create')"
        >
          <span v-if="loading" class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
          <Plus v-else class="w-4 h-4" />
          <span class="hidden sm:inline">{{ t('buttons.create') }}</span>
        </button>
      </div>
    </template>
  </BaseModal>
</template>
