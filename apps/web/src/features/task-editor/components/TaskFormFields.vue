<script setup lang="ts">
import { ref, defineAsyncComponent } from 'vue';
import { Slash, ClipboardList } from '@lucide/vue';
import { useI18n } from '@/composables/useI18n';
import type { Bucket, BucketName } from '@/types';
import { TASK_COLORS } from '@/utils/constants';
import KeywordHighlightInput from '@/components/ui/KeywordHighlightInput.vue';
import TagInput from '@/components/ui/TagInput.vue';
import PlannedSelect from '@/components/ui/PlannedSelect.vue';
import DeadlineField from '@/components/ui/DeadlineField.vue';

const MarkdownEditor = defineAsyncComponent(() => import('@/components/ui/MarkdownEditor.vue'));

const { locale, t, tBucket } = useI18n();
const colors = TASK_COLORS;

const title = defineModel<string>('title', { required: true });
const ignoredKeywords = defineModel<Set<string>>('ignoredKeywords', { required: true });
const bucket = defineModel<BucketName>('bucket', { required: true });
const priority = defineModel<string>('priority', { required: true });
const tags = defineModel<string>('tags', { required: true });
const plannedDate = defineModel<string>('plannedDate', { required: true });
const dueDate = defineModel<string>('dueDate', { required: true });
const color = defineModel<string | null>('color', { required: true });
const body = defineModel<string>('body', { required: true });

const props = withDefaults(
  defineProps<{
    buckets: Bucket[];
    showAutocomplete: boolean;
    autocompleteIndex: number;
    filteredBuckets: Bucket[];
    titlePlaceholder?: string;
    markdownLabel?: string;
    markdownPlaceholder?: string;
    markdownRows?: number;
    titleRequired?: boolean;
    hasRepeatColumn?: boolean;
    hasRemindersColumn?: boolean;
  }>(),
  {
    titlePlaceholder: '',
    markdownLabel: '',
    markdownPlaceholder: '',
    markdownRows: 12,
    titleRequired: false,
    hasRepeatColumn: false,
    hasRemindersColumn: false,
  }
);

const emit = defineEmits<{
  (e: 'check-autocomplete'): void;
  (e: 'select-autocomplete', name: string): void;
  (e: 'hover-autocomplete', index: number): void;
  (e: 'blur-title'): void;
  (e: 'title-keydown', event: KeyboardEvent): void;
  (e: 'add-checklist'): void;
}>();

const titleInputRef = ref<any>(null);
const markdownEditorRef = ref<any>(null);

const onTitleKeyDown = (event: KeyboardEvent) => {
  emit('title-keydown', event);
  if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  markdownEditorRef.value?.focus();
};

const focusTitle = () => {
  const input = titleInputRef.value?.$el?.querySelector('input') || titleInputRef.value;
  input?.focus();
  if (input && typeof input.setSelectionRange === 'function') {
    const len = input.value?.length || 0;
    input.setSelectionRange(len, len);
  }
};

defineExpose({
  focusTitle,
  titleInputRef,
  markdownEditorRef,
});
</script>

<template>
  <div class="space-y-4">
    <!-- Title -->
    <div class="relative">
      <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.titleLabel') }}</label>
      <KeywordHighlightInput
        ref="titleInputRef"
        v-model="title"
        :locale="locale"
        :bucket-names="props.buckets.map((b) => b.name)"
        :ignored-keywords="ignoredKeywords"
        :placeholder="props.titlePlaceholder"
        :required="props.titleRequired"
        type="text"
        @input="emit('check-autocomplete')"
        @click="emit('check-autocomplete')"
        @keyup="emit('check-autocomplete')"
        @keydown="onTitleKeyDown"
        @blur="emit('blur-title')"
        @dismiss-keyword="ignoredKeywords.add($event)"
      />

      <!-- Autocomplete Dropdown -->
      <div
        v-if="props.showAutocomplete && props.filteredBuckets.length > 0"
        class="absolute left-0 top-full mt-1 w-64 bg-theme-modal border border-theme-border rounded-lg shadow-xl z-50 overflow-hidden"
      >
        <div
          class="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-theme-text-muted border-b border-theme-border flex items-center gap-1.5"
        >
          <Slash class="w-3 h-3" />
          <span>{{ t('form.columnLabel') }}</span>
        </div>
        <div class="max-h-48 overflow-y-auto py-1">
          <button
            v-for="(b, idx) in props.filteredBuckets"
            :key="b.name"
            type="button"
            data-testid="autocomplete-option"
            :class="[
              'w-full text-left px-3 py-1.5 text-xs flex items-center justify-between transition-colors cursor-pointer',
              idx === props.autocompleteIndex
                ? 'bg-theme-primary text-white font-semibold'
                : 'text-theme-text-main hover:bg-theme-column/60',
            ]"
            @mousedown.prevent="emit('select-autocomplete', b.name)"
            @mouseenter="emit('hover-autocomplete', idx)"
          >
            <span>/{{ b.name }}</span>
            <span class="text-[10px] opacity-70 truncate max-w-[100px]">{{ tBucket(b.name, b.title) }}</span>
          </button>
        </div>
      </div>
    </div>

    <slot name="after-title" />

    <!-- Body (Markdown Editor) -->
    <div>
      <div class="flex items-center justify-between mb-1">
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">
          {{ props.markdownLabel || t('form.markdownLabelEdit') }}
        </label>
        <button
          type="button"
          tabindex="-1"
          class="text-xs px-2 py-0.5 bg-theme-column/60 hover:bg-theme-column text-theme-text-muted hover:text-theme-text-main rounded transition-colors flex items-center gap-1 border border-theme-border/50"
          data-testid="add-checklist-btn"
          @click="emit('add-checklist')"
        >
          <ClipboardList class="w-3.5 h-3.5" /> {{ t('form.quickAddChecklist') }}
        </button>
      </div>
      <div class="max-h-64 overflow-y-auto">
        <MarkdownEditor
          ref="markdownEditorRef"
          v-model="body"
          :rows="props.markdownRows"
          :placeholder="props.markdownPlaceholder || t('form.markdownPlaceholderEdit')"
        />
      </div>
    </div>

    <slot name="before-meta" />

    <!-- Column, Priority & Tags -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
      <div>
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.columnLabel') }}</label>
        <select
          v-model="bucket"
          class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
        >
          <option v-for="b in props.buckets" :key="b.name" :value="b.name">{{ tBucket(b.name, b.title) }}</option>
        </select>
      </div>
      <div>
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.priorityLabel') }}</label>
        <select
          v-model="priority"
          class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
        >
          <option value="">{{ t('priorityOptions.none') }}</option>
          <option value="low">{{ t('priorityOptions.low') }}</option>
          <option value="medium">{{ t('priorityOptions.medium') }}</option>
          <option value="high">{{ t('priorityOptions.high') }}</option>
          <option value="urgent">{{ t('priorityOptions.urgent') }}</option>
        </select>
      </div>
      <div class="relative">
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.tagsLabel') }}</label>
        <TagInput v-model="tags" :placeholder="t('form.tagsPlaceholder')" />
      </div>
    </div>

    <!-- Planned, due date & optional repeat -->
    <div :class="['grid grid-cols-1 gap-3.5', props.hasRepeatColumn ? 'md:grid-cols-3' : 'md:grid-cols-2']">
      <div>
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.plannedDateLabel') }}</label>
        <PlannedSelect v-model="plannedDate" />
      </div>
      <div>
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.dueDateLabel') }}</label>
        <DeadlineField v-model="dueDate" />
      </div>
      <slot name="after-due" />
    </div>

    <slot name="repeat-details" />

    <!-- Colour & optional reminders -->
    <div class="flex flex-wrap gap-x-6 gap-y-3">
      <div>
        <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
          {{ t('columnEdit.colorLabel') }}
        </label>
        <div class="flex flex-wrap gap-2.5 items-center">
          <button
            type="button"
            class="w-7 h-7 rounded-full border border-theme-border flex items-center justify-center cursor-pointer transition-all hover:scale-110 active:scale-95 text-theme-text-muted hover:text-theme-text-main"
            :class="[
              color === null
                ? 'ring-2 ring-theme-accent ring-offset-2 ring-offset-theme-base bg-theme-card/80 border-theme-accent/60'
                : 'bg-theme-card/30 hover:bg-theme-card',
            ]"
            :title="t('columnEdit.colorNone')"
            @click="color = null"
          >
            <Slash class="w-3 h-3 shrink-0 rotate-90" />
          </button>

          <button
            v-for="c in colors"
            :key="c.id"
            type="button"
            class="w-7 h-7 rounded-full cursor-pointer transition-all hover:scale-110 active:scale-95"
            :class="[c.bg, color === c.id ? `ring-2 ring-offset-2 ring-offset-theme-base ${c.ring}` : '']"
            :title="c.name"
            @click="color = c.id"
          />
        </div>
      </div>
      <slot v-if="props.hasRemindersColumn" name="after-color" />
    </div>
  </div>
</template>
