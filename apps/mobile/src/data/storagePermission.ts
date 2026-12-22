import { registerPlugin } from '@capacitor/core';

export interface StoragePermissionPluginInterface {
  checkPermission(): Promise<{ granted: boolean }>;
  requestPermission(): Promise<{ granted: boolean }>;
  setStatusBarColor(options: { color: string; darkIcons?: boolean }): Promise<void>;
}

export const StoragePermission = registerPlugin<StoragePermissionPluginInterface>('StoragePermission');

/** Checks whether all-files access is already granted without opening Android settings. */
export async function hasStoragePermission(): Promise<boolean> {
  try {
    return (await StoragePermission.checkPermission()).granted;
  } catch {
    return true;
  }
}

/** Asks for all-files access when the vault folders need it. Outside Android (browser, tests) there is nothing to ask. */
export async function ensureStoragePermission(): Promise<boolean> {
  try {
    const { granted } = await StoragePermission.checkPermission();
    if (granted) return true;
    return (await StoragePermission.requestPermission()).granted;
  } catch {
    return true;
  }
}
