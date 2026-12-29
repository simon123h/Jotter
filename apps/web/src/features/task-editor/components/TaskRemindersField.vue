<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import { isoDay } from '@jotter/shared/task-filter';
import { useI18n } from '@/composables/useI18n';
import { useToast } from '@/composables/useToast';
import { ensureNotificationPermission } from '@/composables/useReminderNotifications';

const props = defineProps<{
  dueDate?: string;
}>();

const reminders = defineModel<string[]>({ required: true });

const { t } = useI18n();
const toast = useToast();

/** Adds a reminder (defaulting to the due day, or tomorrow, at 09:00) and asks browser notification permission. */
const addReminder = async () => {
  const day = props.dueDate || isoDay(1);
  reminders.value = [...reminders.value, `${day}T09:00`];
  if ((await ensureNotificationPermission()) === 'denied') toast.warning(t('form.remindersDenied'));
};

const removeReminder = (index: number) => {
  reminders.value = reminders.value.filter((_, i) => i !== index);
};
</script>

<template>
  <div class="min-w-0 flex-1">
    <label class="block text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1">{{ t('form.remindersLabel') }}</label>
    <div class="flex flex-wrap items-center gap-2">
      <div v-for="(_, i) in reminders" :key="i" class="flex items-center gap-1">
        <input
          v-model="reminders[i]"
          type="datetime-local"
          class="w-56 bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
          data-testid="reminder-input"
        />
        <button
          type="button"
          class="p-1.5 text-theme-text-muted hover:text-theme-text-main"
          :title="t('form.removeReminder')"
          data-testid="reminder-remove"
          @click="removeReminder(i)"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <button
        type="button"
        class="flex items-center gap-1.5 rounded border border-dashed border-theme-border px-3 py-1.5 text-sm text-theme-text-muted hover:text-theme-text-main hover:border-theme-primary transition-colors cursor-pointer"
        data-testid="reminder-add"
        @click="addReminder"
      >
        <Plus class="w-4 h-4 shrink-0" />{{ t('form.addReminder') }}
      </button>
    </div>
  </div>
</template>
