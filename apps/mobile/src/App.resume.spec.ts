import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

let onStateChange: ((state: { isActive: boolean }) => void) | undefined;
const hasStoragePermission = vi.fn<() => Promise<boolean>>();

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (event: string, cb: (state: { isActive: boolean }) => void) => {
      if (event === 'appStateChange') onStateChange = cb;
      return { remove: async () => undefined };
    }),
    getLaunchUrl: vi.fn(async () => undefined),
    exitApp: vi.fn(async () => undefined),
  },
}));

vi.mock('@/data/storagePermission', () => ({
  hasStoragePermission: () => hasStoragePermission(),
  ensureStoragePermission: () => hasStoragePermission(),
}));

import App from './App.vue';
import { useAppStore } from '@/stores/app';

describe('storage permission on resume', () => {
  beforeEach(() => {
    onStateChange = undefined;
    hasStoragePermission.mockReset();
  });

  it('retries init when returning to the app after granting file access, but not while still denied', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = useAppStore();
    app.status = 'error';
    app.error = 'storage';
    const initSpy = vi.spyOn(app, 'init').mockResolvedValue(undefined);

    mount(App, { global: { plugins: [pinia] } });
    await flushPromises();

    expect(onStateChange).toBeDefined();

    // Returning while still denied must not call init() (would bounce straight back to Android Settings)
    hasStoragePermission.mockResolvedValue(false);
    onStateChange!({ isActive: true });
    await flushPromises();
    expect(hasStoragePermission).toHaveBeenCalledTimes(1);
    expect(initSpy).not.toHaveBeenCalled();

    // Returning while inactive does nothing
    onStateChange!({ isActive: false });
    await flushPromises();
    expect(hasStoragePermission).toHaveBeenCalledTimes(1);

    // Returning after granting permission retries init() automatically
    hasStoragePermission.mockResolvedValue(true);
    onStateChange!({ isActive: true });
    await flushPromises();
    expect(hasStoragePermission).toHaveBeenCalledTimes(2);
    expect(initSpy).toHaveBeenCalledTimes(1);
  });
});
