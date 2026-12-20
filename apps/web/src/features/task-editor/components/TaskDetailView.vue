<script setup lang="ts">
import { ref, defineAsyncComponent } from 'vue';
import { ClipboardList, Split, Slash, Plus, X } from '@lucide/vue';
import { useI18n } from '@/composables/useI18n';
import type { Task, Bucket } from '@/types';
import { repeatLabel, REPEAT_UNITS, WEEKDAYS } from '@/utils/repeat';
import { useTaskEditorContext } from '../composables/useTaskEditor';
import KeywordHighlightInput from '@/components/ui/KeywordHighlightInput.vue';
import TagInput from '@/components/ui/TagInput.vue';
import PlannedSelect from '@/components/ui/PlannedSelect.vue';
import DeadlineField from '@/components/ui/DeadlineField.vue';
import { TASK_COLORS } from '@/utils/constants';
import TaskChecklist from './TaskChecklist.vue';
import TaskAttachments from './TaskAttachments.vue';
import { plannedLabel } from '@/utils/planned';

const MarkdownEditor = defineAsyncComponent(() => import('@/components/ui/MarkdownEditor.vue'));

defineProps<{
  task: Task;
  projectId: string;
  hasChecklist: boolean;
  isEditing?: boolean;
  buckets?: Bucket[];
}>();

const emit = defineEmits<{
  (e: 'tag-click', tag: string): void;
  (e: 'update-body', body: string): void;
  (e: 'split-subtasks'): void;
  (e: 'add-checklist'): void;
  (e: 'update-task', updated: Task): void;
  (e: 'error', message: string): void;
  (e: 'preview-image', filename: string): void;
}>();

const { t, locale, tBucket } = useI18n();
const colors = TASK_COLORS;
const editor = useTaskEditorContext();
const attachmentsRef = ref<InstanceType<typeof TaskAttachments> | null>(null);
const titleInputRef = ref<any>(null);
const markdownEditorRef = ref<any>(null);

// Enter in the title goes on to the notes, unless the autocomplete took it to pick a column
const onTitleKeyDown = (event: KeyboardEvent) => {
  editor.handleTitleKeyDown(event);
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

const formatTimestamp = (isoString?: string | null): string => {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
};

const getPriorityClasses = (prio: string) => {
  switch (prio) {
    case 'low':
      return 'bg-blue-500/10 text-blue-400 border-blue-500/25';
    case 'medium':
      return 'bg-yellow-500/10 text-yellow-400 border-yellow-500/25';
    case 'high':
      return 'bg-orange-500/10 text-orange-400 border-orange-500/25';
    case 'urgent':
      return 'bg-red-500/10 text-red-400 border-red-500/25 animate-pulse';
    default:
      return 'bg-slate-500/10 text-slate-400 border-slate-500/25';
  }
};

defineExpose({
  /** Upload dropped files through the attachments section. */
  uploadFiles: (files: FileList) => attachmentsRef.value?.uploadFiles(files),
  focusTitle,
  titleInputRef,
  markdownEditorRef,
});
</script>

<template>
  <div class="space-y-4">
    <Transition name="mode-slide" mode="out-in">
      <div v-if="!isEditing" key="view" class="space-y-4">
        <div>
          <h2 class="text-xl font-bold text-theme-text-main mb-1.5 leading-snug task-title select-text">
            {{ task.title }}
          </h2>

          <!-- Tags -->
          <div v-if="task.tags?.length" class="flex flex-wrap gap-1 mt-2">
            <span
              v-for="tag in task.tags"
              :key="tag"
              class="text-xs font-semibold px-2 py-0.5 bg-theme-card text-theme-text-card border border-theme-border rounded cursor-pointer transition-transform hover:scale-105"
              @click="emit('tag-click', tag)"
            >
              {{ tag }}
            </span>
          </div>

          <!-- Due Date, Planned Date & Priority Info -->
          <div
            v-if="task.due_date || task.planned_date || task.priority || task.repeat || task.reminders?.length"
            class="flex flex-wrap gap-3.5 mt-3 items-center"
          >
            <div v-if="task.priority" class="flex items-center gap-1.5 text-xs">
              <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('taskDetail.priorityLabel') }}</span>
              <span
                class="px-2 py-0.5 rounded border text-xs font-extrabold uppercase tracking-wider"
                :class="getPriorityClasses(task.priority)"
              >
                {{ t('priorityOptions.' + task.priority) }}
              </span>
            </div>
            <div v-if="task.planned_date" class="flex items-center gap-1.5 text-xs">
              <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('taskDetail.plannedLabel') }}</span>
              <span class="bg-theme-card px-2 py-0.5 rounded border border-theme-border text-xs font-semibold text-theme-text-card">
                {{ plannedLabel(task.planned_date, t, locale) }}
              </span>
            </div>
            <div v-if="task.due_date" class="flex items-center gap-1.5 text-xs">
              <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('taskDetail.dueLabel') }}</span>
              <span class="bg-theme-card px-2 py-0.5 rounded border border-theme-border text-xs font-semibold text-theme-text-card">
                {{ new Date(task.due_date).toLocaleDateString() }}
              </span>
            </div>
            <div v-if="task.repeat" class="flex items-center gap-1.5 text-xs" data-testid="detail-repeat">
              <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('taskDetail.repeatLabel') }}</span>
              <span class="bg-theme-card px-2 py-0.5 rounded border border-theme-border text-xs font-semibold text-theme-text-card">
                {{ repeatLabel(task.repeat, t) }}
              </span>
            </div>
            <div v-if="task.reminders?.length" class="flex items-center gap-1.5 text-xs" data-testid="detail-reminders">
              <span class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('taskDetail.remindersLabel') }}</span>
              <span
                v-for="r in task.reminders"
                :key="r"
                class="bg-theme-card px-2 py-0.5 rounded border border-theme-border text-xs font-semibold text-theme-text-card"
              >
                {{ new Date(r).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) }}
              </span>
            </div>
          </div>
        </div>

        <div class="border-t border-theme-border pt-4">
          <div class="flex items-center justify-between mb-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-theme-text-muted">{{ t('notesLabel') }}</h4>
            <div class="flex items-center gap-2">
              <button
                v-if="hasChecklist"
                type="button"
                @click="emit('split-subtasks')"
                class="p-1 text-theme-text-muted hover:text-theme-accent hover:bg-theme-border/20 rounded transition-colors cursor-pointer opacity-70 hover:opacity-100"
                :title="t('form.splitSubtasksTooltip')"
                :aria-label="t('form.splitSubtasksTooltip')"
              >
                <Split class="w-3.5 h-3.5" />
              </button>
              <button
                v-if="!hasChecklist"
                type="button"
                @click="emit('add-checklist')"
                class="text-xs font-semibold px-2 py-1 bg-theme-column hover:bg-theme-column/80 text-theme-text-main border border-theme-border rounded flex items-center gap-1 transition-all cursor-pointer hover:border-theme-accent hover:text-theme-accent"
              >
                <ClipboardList class="w-3.5 h-3.5" />
                {{ t('form.quickAddChecklist') }}
              </button>
            </div>
          </div>

          <!-- Rendered Markdown with interactive checkboxes -->
          <TaskChecklist :body="task.body" @update:body="emit('update-body', $event)" @error="emit('error', $event)" />
        </div>

        <div
          v-if="task.created_at || task.updated_at"
          class="text-xs text-theme-text-muted flex gap-4 border-t border-theme-border pt-3 font-mono"
        >
          <span v-if="task.created_at">{{ t('timestampCreated', { date: formatTimestamp(task.created_at) }) }}</span>
          <span v-if="task.updated_at">{{ t('timestampUpdated', { date: formatTimestamp(task.updated_at) }) }}</span>
        </div>

        <!-- Attachments subcomponent -->
        <TaskAttachments
          ref="attachmentsRef"
          :project-id="projectId"
          :task-id="task.id"
          :attachments="task.attachments ?? []"
          @update-task="emit('update-task', $event)"
          @error="emit('error', $event)"
          @preview-image="emit('preview-image', $event)"
        />
      </div>

      <!-- Edit Mode -->
      <div v-else key="edit" class="space-y-4">
        <!-- Title -->
        <div class="relative">
          <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.titleLabel') }}</label>
          <KeywordHighlightInput
            ref="titleInputRef"
            v-model="editor.form.title"
            :locale="locale"
            :bucket-names="(buckets ?? []).map((b) => b.name)"
            :ignored-keywords="editor.form.ignoredKeywords"
            type="text"
            @input="editor.checkAutocomplete"
            @keydown="onTitleKeyDown"
            @dismiss-keyword="editor.form.ignoredKeywords.add($event)"
          />

          <!-- Autocomplete Dropdown -->
          <div
            v-if="editor.showAutocomplete.value && editor.filteredBuckets.value.length > 0"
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
                v-for="(b, idx) in editor.filteredBuckets.value"
                :key="b.name"
                type="button"
                :class="[
                  'w-full text-left px-3 py-1.5 text-xs flex items-center justify-between transition-colors',
                  idx === editor.autocompleteIndex.value
                    ? 'bg-theme-primary text-white font-semibold'
                    : 'text-theme-text-main hover:bg-theme-column/60',
                ]"
                @mousedown.prevent="editor.selectAutocompleteItem(b.name)"
              >
                <span>/{{ b.name }}</span>
                <span class="text-[10px] opacity-70 truncate max-w-[100px]">{{ tBucket(b.name, b.title) }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Bucket, Priority, Color & Tags -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.columnLabel') }}</label>
            <select
              v-model="editor.form.bucket"
              class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
            >
              <option v-for="b in buckets ?? []" :key="b.name" :value="b.name">{{ tBucket(b.name, b.title) }}</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.priorityLabel') }}</label>
            <select
              v-model="editor.form.priority"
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
            <TagInput v-model="editor.form.tags" :placeholder="t('form.tagsPlaceholder')" />
          </div>
        </div>

        <!-- Planned, due date & repeat -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{
              t('form.plannedDateLabel')
            }}</label>
            <PlannedSelect v-model="editor.form.plannedDate" />
          </div>
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.dueDateLabel') }}</label>
            <DeadlineField v-model="editor.form.dueDate" />
          </div>
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.repeatLabel') }}</label>
            <select
              v-model="editor.form.repeatKind"
              class="w-full bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
              data-testid="task-repeat"
              @change="editor.pickRepeat()"
            >
              <option value="">{{ t('form.repeatNever') }}</option>
              <option v-for="u in REPEAT_UNITS" :key="u" :value="u">{{ t('repeat.once.' + u) }}</option>
              <option value="custom">{{ t('form.repeatCustom') }}</option>
            </select>
          </div>
        </div>

        <!-- Repeat details -->
        <div v-if="editor.form.repeatKind" class="flex flex-wrap items-end gap-3.5">
          <div v-if="editor.form.repeatKind === 'custom'" class="flex items-center gap-2">
            <span class="text-sm text-theme-text-muted">{{ t('form.repeatEvery') }}</span>
            <input
              v-model.number="editor.form.repeatEvery"
              type="number"
              min="1"
              step="1"
              class="w-20 bg-theme-base/60 border border-theme-border rounded px-2.5 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
              data-testid="task-repeat-every"
            />
            <select
              v-model="editor.form.repeatUnit"
              class="w-auto bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
              data-testid="task-repeat-unit"
            >
              <option v-for="u in REPEAT_UNITS" :key="u" :value="u">{{ t('repeat.units.' + u) }}</option>
            </select>
          </div>
          <div class="flex items-center gap-2">
            <label class="text-sm text-theme-text-muted">{{ t('form.repeatCounted') }}</label>
            <select
              v-model="editor.form.repeatFrom"
              class="w-auto bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
              data-testid="task-repeat-from"
            >
              <option value="completion">{{ t('form.repeatFromCompletion') }}</option>
              <option value="due">{{ t('form.repeatFromDue') }}</option>
            </select>
          </div>
          <div
            v-if="editor.form.repeatUnit === 'week'"
            class="flex flex-wrap items-center gap-1.5 w-full"
            data-testid="task-repeat-weekdays"
          >
            <button
              v-for="day in WEEKDAYS"
              :key="day"
              type="button"
              :data-testid="`task-repeat-weekday-${day}`"
              class="px-2 py-1 rounded text-xs font-medium border transition-colors"
              :class="
                editor.form.repeatWeekdays.includes(day)
                  ? 'bg-theme-primary text-white border-theme-primary'
                  : 'bg-theme-base/60 text-theme-text-muted border-theme-border hover:text-theme-text-main'
              "
              @click="editor.toggleRepeatWeekday(day)"
            >
              {{ t(`repeat.weekdays.${day}`) }}
            </button>
          </div>
        </div>

        <!-- Body (Markdown Editor) -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted">
              {{ t('form.markdownLabelEdit') }}
            </label>
            <button
              type="button"
              class="text-xs px-2 py-0.5 bg-theme-column/60 hover:bg-theme-column text-theme-text-muted hover:text-theme-text-main rounded transition-colors flex items-center gap-1 border border-theme-border/50"
              data-testid="add-checklist-btn"
              @click="emit('add-checklist')"
            >
              <ClipboardList class="w-3.5 h-3.5" /> {{ t('form.quickAddChecklist') }}
            </button>
          </div>
          <MarkdownEditor ref="markdownEditorRef" v-model="editor.form.body" :placeholder="t('form.markdownPlaceholderEdit')" />
        </div>

        <!-- Colour & reminders, the two the desktop seldom needs: the colour keeps its width, the reminders sit side by side in the rest -->
        <div class="flex flex-wrap gap-x-6 gap-y-3">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1.5">
              {{ t('columnEdit.colorLabel') }}
            </label>
            <div class="flex flex-wrap gap-2.5 items-center">
              <!-- None Option -->
              <button
                type="button"
                @click="editor.form.color = null"
                class="w-7 h-7 rounded-full border border-theme-border flex items-center justify-center cursor-pointer transition-all hover:scale-110 active:scale-95 text-theme-text-muted hover:text-theme-text-main"
                :class="[
                  editor.form.color === null
                    ? 'ring-2 ring-theme-accent ring-offset-2 ring-offset-theme-base bg-theme-card/80 border-theme-accent/60'
                    : 'bg-theme-card/30 hover:bg-theme-card',
                ]"
                :title="t('columnEdit.colorNone')"
              >
                <Slash class="w-3 h-3 shrink-0 rotate-90" />
              </button>

              <!-- Colors -->
              <button
                v-for="c in colors"
                :key="c.id"
                type="button"
                @click="editor.form.color = c.id"
                class="w-7 h-7 rounded-full cursor-pointer transition-all hover:scale-110 active:scale-95"
                :class="[c.bg, editor.form.color === c.id ? `ring-2 ring-offset-2 ring-offset-theme-base ${c.ring}` : '']"
                :title="c.name"
              />
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{
              t('form.remindersLabel')
            }}</label>
            <div class="flex flex-wrap items-center gap-2">
              <div v-for="(_, i) in editor.form.reminders" :key="i" class="flex items-center gap-1">
                <input
                  v-model="editor.form.reminders[i]"
                  type="datetime-local"
                  class="w-56 bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
                  data-testid="reminder-input"
                />
                <button
                  type="button"
                  class="p-1.5 text-theme-text-muted hover:text-theme-text-main"
                  :title="t('form.removeReminder')"
                  data-testid="reminder-remove"
                  @click="editor.removeReminder(i)"
                >
                  <X class="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                class="flex items-center gap-1.5 rounded border border-dashed border-theme-border px-3 py-1.5 text-sm text-theme-text-muted hover:text-theme-text-main hover:border-theme-primary transition-colors cursor-pointer"
                data-testid="reminder-add"
                @click="editor.addReminder"
              >
                <Plus class="w-4 h-4 shrink-0" />{{ t('form.addReminder') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.mode-slide-enter-active,
.mode-slide-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}
.mode-slide-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.mode-slide-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
