<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useSettingsStore } from '@/stores/settings';
import { useProjectStore } from '@/stores/project';
import { useI18n } from '@/composables/useI18n';
import { useDialog } from '@/composables/useDialog';
import { isDemoMode } from '@/platform';
import { resetDemo } from '@/storage/demoAdapter';

const { t } = useI18n();
const { showDialog } = useDialog();
const { hideAddTaskButton, hideShortcutHints, highlightPriorityCards, doneCleanPeriod, autoCommit, captureProjectId } =
  storeToRefs(useSettingsStore());
const { projects } = storeToRefs(useProjectStore());

const handleResetDemo = async () => {
  const confirmed = await showDialog({
    title: t('settingsView.demoReset'),
    message: t('settingsView.demoResetConfirm'),
    type: 'warning',
    showCancel: true,
    confirmText: t('settingsView.demoReset'),
    cancelText: t('buttons.cancel'),
  });
  if (confirmed) resetDemo();
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <h3 class="text-xs font-bold text-theme-text-main uppercase tracking-wider">{{ t('settingsView.general') }}</h3>
    <div class="flex flex-col gap-3">
      <div
        v-if="isDemoMode"
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl"
      >
        <div class="flex flex-col max-w-xl">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.demoReset') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5 leading-relaxed">{{ t('settingsView.demoResetDesc') }}</span>
        </div>
        <button
          type="button"
          data-testid="demo-reset"
          class="shrink-0 text-xs font-semibold px-3 py-1.5 rounded border border-theme-border/60 text-theme-text-main hover:bg-theme-column/30 transition-all cursor-pointer"
          @click="handleResetDemo"
        >
          {{ t('settingsView.demoReset') }}
        </button>
      </div>

      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl"
      >
        <div class="flex flex-col max-w-xl">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.captureProject') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5 leading-relaxed">{{ t('settingsView.captureProjectDesc') }}</span>
        </div>
        <select
          v-model="captureProjectId"
          data-testid="capture-project"
          class="shrink-0 w-48 bg-theme-bg border border-theme-border/60 rounded-xl px-3 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary/30"
        >
          <option :value="null">{{ t('settingsView.captureProjectNone') }}</option>
          <option v-for="p in projects" :key="p.id" :value="p.id">{{ p.title }}</option>
        </select>
      </div>

      <label
        class="flex items-start gap-3 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl cursor-pointer hover:bg-theme-column/30 transition-all select-none"
      >
        <input
          type="checkbox"
          v-model="hideAddTaskButton"
          class="mt-1 w-4 h-4 rounded text-theme-primary border border-theme-border/60 focus:ring-theme-ring focus:ring-2 focus:ring-offset-0 bg-theme-card/60"
        />
        <div class="flex flex-col">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.hideAddTask') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5">{{ t('settingsView.hideAddTaskDesc') }}</span>
        </div>
      </label>

      <label
        class="flex items-start gap-3 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl cursor-pointer hover:bg-theme-column/30 transition-all select-none"
      >
        <input
          type="checkbox"
          v-model="hideShortcutHints"
          class="mt-1 w-4 h-4 rounded text-theme-primary border border-theme-border/60 focus:ring-theme-ring focus:ring-2 focus:ring-offset-0 bg-theme-card/60"
        />
        <div class="flex flex-col">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.hideShortcutHints') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5">{{ t('settingsView.hideShortcutHintsDesc') }}</span>
        </div>
      </label>

      <label
        class="flex items-start gap-3 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl cursor-pointer hover:bg-theme-column/30 transition-all select-none"
      >
        <input
          type="checkbox"
          v-model="highlightPriorityCards"
          class="mt-1 w-4 h-4 rounded text-theme-primary border border-theme-border/60 focus:ring-theme-ring focus:ring-2 focus:ring-offset-0 bg-theme-card/60"
        />
        <div class="flex flex-col">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.highlightPriorityCards') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5">{{ t('settingsView.highlightPriorityCardsDesc') }}</span>
        </div>
      </label>

      <label
        v-if="!isDemoMode"
        class="flex items-start gap-3 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl cursor-pointer hover:bg-theme-column/30 transition-all select-none"
      >
        <input
          type="checkbox"
          v-model="autoCommit"
          class="mt-1 w-4 h-4 rounded text-theme-primary border border-theme-border/60 focus:ring-theme-ring focus:ring-2 focus:ring-offset-0 bg-theme-card/60"
        />
        <div class="flex flex-col">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.autoCommitToggle') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5">{{ t('settingsView.autoCommitToggleDesc') }}</span>
        </div>
      </label>

      <div
        class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-theme-card/60 border border-theme-border/60 rounded-xl"
      >
        <div class="flex flex-col max-w-xl">
          <span class="text-xs font-bold text-theme-text-main">{{ t('settingsView.globalDoneCleanPeriod') }}</span>
          <span class="text-xs text-theme-text-muted mt-0.5 leading-relaxed">{{ t('settingsView.globalDoneCleanPeriodDesc') }}</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <input
            type="number"
            min="0"
            max="365"
            v-model.number="doneCleanPeriod"
            :placeholder="t('settingsView.globalDoneCleanPeriodPlaceholder')"
            class="w-32 bg-theme-bg border border-theme-border/60 rounded-xl px-3 py-1.5 text-xs text-theme-text-input focus:outline-none focus:border-theme-primary focus:ring-1 focus:ring-theme-primary/30 text-center font-bold"
          />
          <span class="text-xs text-theme-text-muted font-bold">{{ t('projectEdit.days') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
