import { describe, it, expect, vi } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('@/data/safFs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/safFs')>();
  return {
    ...actual,
    isSafAvailable: () => true,
  };
});

import VaultForm from './VaultForm.vue';
import { useAppStore } from '@/stores/app';

describe('VaultForm SAF restored folder', () => {
  const treeUri = 'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FJotter';

  it('populates folder and name when restoredFolder is already set before mount', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = useAppStore();
    app.restoredFolder = { treeUri, name: 'Jotter' };

    const wrapper = mount(VaultForm, {
      props: { submitLabel: 'Start' },
      global: { plugins: [pinia] },
    });
    await nextTick();

    expect(wrapper.find('[data-testid="vault-pick-folder"]').text()).toBe('Jotter');
    expect((wrapper.find('[data-testid="vault-name"]').element as HTMLInputElement).value).toBe('Jotter');
    expect(wrapper.find('[data-testid="vault-submit"]').attributes('disabled')).toBeUndefined();
    expect(app.restoredFolder).toBeNull();
  });

  it('populates folder when restoredFolder arrives after mount', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = useAppStore();

    const wrapper = mount(VaultForm, {
      props: { submitLabel: 'Start' },
      global: { plugins: [pinia] },
    });
    expect(wrapper.find('[data-testid="vault-submit"]').attributes('disabled')).toBeDefined();

    app.restoredFolder = { treeUri, name: 'My Notes' };
    await nextTick();

    expect(wrapper.find('[data-testid="vault-pick-folder"]').text()).toBe('My Notes');
    expect((wrapper.find('[data-testid="vault-name"]').element as HTMLInputElement).value).toBe('My Notes');
    expect(wrapper.find('[data-testid="vault-submit"]').attributes('disabled')).toBeUndefined();
    expect(app.restoredFolder).toBeNull();
  });
});
