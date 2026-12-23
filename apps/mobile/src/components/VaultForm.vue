<script setup lang="ts">
import { ref, watch } from 'vue';
import { t } from '@/i18n';
import { useAppStore } from '@/stores/app';
import { isSafAvailable, pickSafFolder } from '@/data/safFs';

defineProps<{ submitLabel: string; defaultPath?: string }>();
const emit = defineEmits<{ (e: 'done'): void }>();

const app = useAppStore();
const useSaf = isSafAvailable();
const mode = ref<'create' | 'open'>('create');
const path = ref('');
const folderLabel = ref('');
const name = ref('');
const error = ref('');
const busy = ref(false);
const field = 'w-full rounded-xl border border-line bg-surface px-3 py-3 text-base outline-none focus:border-accent';

function applyFolder(picked: { treeUri: string; name: string }) {
  path.value = picked.treeUri;
  folderLabel.value = picked.name;
  if (!name.value.trim()) name.value = picked.name;
}

// Recover a folder picked before Android killed the app process
watch(
  () => app.restoredFolder,
  (folder) => {
    if (!folder) return;
    applyFolder(folder);
    app.restoredFolder = null;
  },
  { immediate: true }
);

async function chooseFolder() {
  error.value = '';
  try {
    applyFolder(await pickSafFolder());
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg !== 'cancelled') error.value = msg;
  }
}

async function submit() {
  if (useSaf && !path.value.trim()) return;
  error.value = '';
  busy.value = true;
  try {
    await app.addVault({ name: name.value, path: path.value, create: !useSaf && mode.value === 'create' });
    emit('done');
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form class="space-y-3" @submit.prevent="submit">
    <div v-if="!useSaf" class="flex gap-1 rounded-xl bg-line/60 p-1" role="tablist">
      <button
        v-for="m in ['create', 'open'] as const"
        :key="m"
        type="button"
        role="tab"
        :aria-selected="mode === m"
        class="flex-1 rounded-lg px-3 py-2 text-sm font-medium"
        :class="mode === m ? 'bg-card shadow-sm' : 'text-muted'"
        :data-testid="`mode-${m}`"
        @click="mode = m"
      >
        {{ t(m === 'create' ? 'onboarding.create' : 'onboarding.open') }}
      </button>
    </div>

    <div v-if="useSaf" class="space-y-2">
      <button
        type="button"
        class="w-full rounded-xl border border-line bg-surface px-4 py-3 text-left text-base font-medium active:bg-line/40"
        data-testid="vault-pick-folder"
        @click="chooseFolder"
      >
        {{ folderLabel || t('onboarding.folder') }}
      </button>
      <p v-if="folderLabel" class="truncate text-xs text-muted">{{ path }}</p>
    </div>

    <label v-else class="block">
      <span class="mb-1 block text-xs font-medium text-muted">{{ t('onboarding.folder') }}</span>
      <input v-model="path" required :placeholder="defaultPath ?? 'Jotter'" :class="field" autocapitalize="off" data-testid="vault-path" />
      <span class="mt-1 block text-xs text-muted">{{ t('onboarding.folderHint') }}</span>
    </label>

    <label class="block">
      <span class="mb-1 block text-xs font-medium text-muted">{{ t('onboarding.name') }}</span>
      <input v-model="name" :class="field" data-testid="vault-name" />
    </label>
    <p v-if="error" class="text-sm text-danger" data-testid="vault-error">{{ error }}</p>
    <div v-if="busy && app.syncProgress" class="space-y-1.5" data-testid="vault-progress">
      <div class="h-1.5 w-full overflow-hidden rounded-full bg-line/70">
        <div
          class="h-full rounded-full bg-accent transition-all duration-150"
          :style="{
            width:
              app.syncProgress.total > 0 ? `${Math.min(100, Math.round((app.syncProgress.done / app.syncProgress.total) * 100))}%` : '15%',
          }"
        />
      </div>
      <p class="text-center text-xs text-muted">
        {{ app.syncProgress.total > 0 ? `${app.syncProgress.done} / ${app.syncProgress.total}` : '…' }}
      </p>
    </div>
    <button
      type="submit"
      class="w-full rounded-xl bg-accent px-4 py-3 text-base font-semibold text-accent-ink disabled:opacity-40"
      :disabled="busy || !path.trim()"
      data-testid="vault-submit"
    >
      {{ submitLabel }}
    </button>
  </form>
</template>
