<script setup lang="ts">
import type { Weekday } from '@jotter/vault-format/types';
import { useI18n } from '@/composables/useI18n';
import { REPEAT_UNITS, WEEKDAYS } from '@/utils/repeat';

const { t } = useI18n();

defineProps<{
  repeatKind: string;
}>();

const repeatEvery = defineModel<number>('repeatEvery', { required: true });
const repeatUnit = defineModel<string>('repeatUnit', { required: true });
const repeatFrom = defineModel<string>('repeatFrom', { required: true });
const repeatWeekdays = defineModel<Weekday[]>('repeatWeekdays', { required: true });

const toggleWeekday = (day: Weekday) => {
  const next = new Set(repeatWeekdays.value);
  if (next.has(day)) next.delete(day);
  else next.add(day);
  repeatWeekdays.value = WEEKDAYS.filter((d) => next.has(d));
};
</script>

<template>
  <div v-if="repeatKind" class="flex flex-wrap items-end gap-3.5">
    <div v-if="repeatKind === 'custom'" class="flex items-center gap-2">
      <span class="text-sm text-theme-text-muted">{{ t('form.repeatEvery') }}</span>
      <input
        v-model.number="repeatEvery"
        type="number"
        min="1"
        step="1"
        class="w-20 bg-theme-base/60 border border-theme-border rounded px-2.5 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
        data-testid="task-repeat-every"
      />
      <select
        v-model="repeatUnit"
        class="w-auto bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
        data-testid="task-repeat-unit"
      >
        <option v-for="u in REPEAT_UNITS" :key="u" :value="u">{{ t('repeat.units.' + u) }}</option>
      </select>
    </div>
    <div class="flex items-center gap-2">
      <label class="text-sm text-theme-text-muted">{{ t('form.repeatCounted') }}</label>
      <select
        v-model="repeatFrom"
        class="w-auto bg-theme-base/60 border border-theme-border rounded px-3 py-1.5 text-sm text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-ring"
        data-testid="task-repeat-from"
      >
        <option value="completion">{{ t('form.repeatFromCompletion') }}</option>
        <option value="due">{{ t('form.repeatFromDue') }}</option>
      </select>
    </div>
    <div v-if="repeatUnit === 'week'" class="flex flex-wrap items-center gap-1.5 w-full" data-testid="task-repeat-weekdays">
      <button
        v-for="day in WEEKDAYS"
        :key="day"
        type="button"
        :data-testid="`task-repeat-weekday-${day}`"
        class="px-2 py-1 rounded text-xs font-medium border transition-colors"
        :class="
          repeatWeekdays.includes(day)
            ? 'bg-theme-primary text-white border-theme-primary'
            : 'bg-theme-base/60 text-theme-text-muted border-theme-border hover:text-theme-text-main'
        "
        @click="toggleWeekday(day)"
      >
        {{ t(`repeat.weekdays.${day}`) }}
      </button>
    </div>
  </div>
</template>
