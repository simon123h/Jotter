<script setup lang="ts">
import { Check } from '@lucide/vue';
import BottomSheet from './BottomSheet.vue';
import { t } from '@/i18n';
import { TASK_SORT_OPTIONS, taskSortLabel } from '@/sort';
import { useAppStore } from '@/stores/app';
import { useUiStore } from '@/stores/ui';

const app = useAppStore();
const ui = useUiStore();
</script>

<template>
  <BottomSheet :title="t('filter.sort')" @close="ui.close()">
    <ul class="-mx-4 pb-2" data-testid="sort-list">
      <li v-for="option in TASK_SORT_OPTIONS" :key="option || 'default'">
        <button
          class="flex h-14 w-full items-center gap-4 px-6 text-left text-base active:bg-line"
          :data-testid="`sort-${option || 'default'}`"
          @click="
            app.setTaskSort(option);
            ui.close();
          "
        >
          <span class="min-w-0 flex-1">{{ taskSortLabel(option) }}</span>
          <Check v-if="app.taskSort === option" class="h-5 w-5 text-accent" />
        </button>
      </li>
    </ul>
  </BottomSheet>
</template>
