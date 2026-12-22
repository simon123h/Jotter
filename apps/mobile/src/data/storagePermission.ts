import { registerPlugin } from '@capacitor/core';

export interface StoragePermissionPluginInterface {
  setStatusBarColor(options: { color: string; darkIcons?: boolean }): Promise<void>;
}

export const StoragePermission = registerPlugin<StoragePermissionPluginInterface>('StoragePermission');
