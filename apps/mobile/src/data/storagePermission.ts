import { Capacitor, registerPlugin } from '@capacitor/core';

export type HapticType = 'longPress' | 'confirm';

export interface StoragePermissionPluginInterface {
  setStatusBarColor(options: { color: string; darkIcons?: boolean }): Promise<void>;
  hapticFeedback(options: { type: HapticType }): Promise<void>;
}

export const StoragePermission = registerPlugin<StoragePermissionPluginInterface>('StoragePermission');

/** Triggers native Android haptic feedback without requiring the VIBRATE permission. Respects OS settings. */
export function triggerHaptic(type: HapticType): void {
  if (!Capacitor.isNativePlatform()) return;
  void StoragePermission.hapticFeedback({ type }).catch(() => {});
}
