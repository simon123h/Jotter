<script setup lang="ts">
import { ref } from 'vue';
import { useEventListener } from '@vueuse/core';
import { Check } from '@lucide/vue';
import { isoDay } from '@jotter/shared/task-filter';
import { useI18n } from '@/composables/useI18n';
import type { DatePreset } from './types';

const props = defineProps<{
  title: string;
  presets: DatePreset[];
}>();

const emit = defineEmits<{
  (e: 'select', date: string): void;
}>();

const { t } = useI18n();
const customDate = ref('');
const focusedIndex = ref(0);

const selectPreset = (preset: DatePreset) => {
  emit('select', preset.value ?? (preset.offsetDays === null ? '' : isoDay(preset.offsetDays)));
};

const MNEMONIC_IDS: Record<string, string[]> = {
  t: ['today'],
  o: ['tomorrow'],
  w: ['thisWeek', 'week'],
};

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;

  const len = props.presets.length;
  if (len === 0) return;

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    focusedIndex.value = (focusedIndex.value + 1) % len;
    return;
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.preventDefault();
    event.stopPropagation();
    focusedIndex.value = (focusedIndex.value - 1 + len) % len;
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    selectPreset(props.presets[focusedIndex.value]);
    return;
  }

  const keyLower = event.key.toLowerCase();
  if (keyLower === '0' || keyLower === 'u') {
    const clearPreset = props.presets.find((p) => p.offsetDays === null || p.value === '');
    if (clearPreset) {
      event.preventDefault();
      event.stopPropagation();
      selectPreset(clearPreset);
    }
    return;
  }

  const ids = MNEMONIC_IDS[keyLower];
  if (ids) {
    const match = props.presets.find((p) => ids.includes(p.id));
    if (match) {
      event.preventDefault();
      event.stopPropagation();
      selectPreset(match);
    }
  }
});
</script>

<template>
  <div class="p-3 space-y-3 min-w-[240px]">
    <div class="text-xs font-bold uppercase tracking-wider text-theme-text-muted mb-1 text-left">
      {{ title }}
    </div>
    <!-- Presets -->
    <div class="grid grid-cols-2 gap-1.5">
      <button
        data-entry
        v-for="(preset, idx) in presets"
        :key="preset.id"
        @click="selectPreset(preset)"
        class="flex items-center justify-between gap-2 px-2 py-1.5 bg-theme-column/30 hover:bg-theme-column text-theme-text-main text-xs rounded border border-theme-border/50 text-left transition-colors cursor-pointer"
        :class="{ 'col-span-2': preset.wide, 'bg-theme-column': idx === focusedIndex }"
      >
        <span>{{ preset.label }}</span>
        <kbd v-if="idx < 9" class="text-[10px] font-mono text-theme-text-muted opacity-70">{{ idx + 1 }}</kbd>
      </button>
    </div>

    <!-- Custom Date Picker -->
    <div class="space-y-1.5 pt-1 border-t border-theme-border/30">
      <label class="block text-[10px] font-bold text-theme-text-muted uppercase tracking-wider text-left">
        {{ t('bulkActions.customDate') }}
      </label>
      <div class="flex items-center gap-1.5">
        <input
          v-model="customDate"
          type="date"
          class="flex-grow px-2 py-1 text-xs bg-theme-bg border border-theme-border/60 rounded text-theme-text-input focus:outline-none focus:border-theme-primary"
        />
        <button
          @click="emit('select', customDate)"
          class="p-1.5 bg-theme-primary text-white rounded hover:bg-theme-primary-hover cursor-pointer"
        >
          <Check class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>
