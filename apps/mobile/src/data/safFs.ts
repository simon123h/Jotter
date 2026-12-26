import { Capacitor, registerPlugin } from '@capacitor/core';
import type { FsEntry, FsPort } from './fs';

export interface SafFsPluginInterface {
  pickFolder(options?: { initialPath?: string }): Promise<{ treeUri: string; name: string }>;
  hasTreePermission(options: { treeUri: string }): Promise<{ granted: boolean }>;
  list(options: { treeUri: string; path: string }): Promise<{ files: FsEntry[] }>;
  stat(options: { treeUri: string; path: string }): Promise<{ size: number; mtime: number; type: 'file' | 'directory' }>;
  readText(options: { treeUri: string; path: string }): Promise<{ data: string }>;
  writeText(options: { treeUri: string; path: string; data: string }): Promise<{ size: number; mtime: number } | void>;
  writeBase64(options: { treeUri: string; path: string; data: string }): Promise<void>;
  rename(options: { treeUri: string; from: string; to: string }): Promise<void>;
  remove(options: { treeUri: string; path: string }): Promise<void>;
  removeDir(options: { treeUri: string; path: string }): Promise<void>;
  mkdir(options: { treeUri: string; path: string }): Promise<void>;
  copyToCache(options: { treeUri: string; path: string }): Promise<{ uri: string }>;
  openFile(options: { treeUri: string; path: string }): Promise<void>;
}

export const SafFsPlugin = registerPlugin<SafFsPluginInterface>('SafFs');

/** True when a path refers to a Storage Access Framework tree URI. */
export const isSafPath = (path: string): boolean => path.startsWith('content://');

/** True when running inside the native Android shell where SAF folder picking is available. */
export const isSafAvailable = (): boolean => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

/**
 * Splits a combined SAF path (`content://authority/tree/<id>/rel/path`) into its
 * base `treeUri` and relative path inside that tree.
 */
export function splitSafPath(fullPath: string): { treeUri: string; path: string } {
  const parts = fullPath.split('/');
  // content: / "" / authority / tree / <encoded-tree-id> / ...relative
  if (parts.length < 5 || parts[0] !== 'content:' || parts[3] !== 'tree') {
    throw new Error(`Invalid SAF path: ${fullPath}`);
  }
  return {
    treeUri: parts.slice(0, 5).join('/'),
    path: parts.slice(5).filter(Boolean).join('/'),
  };
}

/** Opens the Android system folder picker and persists read/write access to the chosen folder. */
export function pickSafFolder(initialPath?: string): Promise<{ treeUri: string; name: string }> {
  return SafFsPlugin.pickFolder(initialPath ? { initialPath } : undefined);
}

/** Copies a SAF attachment into the app cache and returns a WebView-loadable URL for previews. */
export async function cacheSafAttachmentUrl(fullPath: string): Promise<string> {
  const { treeUri, path } = splitSafPath(fullPath);
  const { uri } = await SafFsPlugin.copyToCache({ treeUri, path });
  return Capacitor.convertFileSrc(uri);
}

/** Opens a SAF attachment with Android's default viewer app via FileProvider. */
export async function openSafAttachment(fullPath: string): Promise<void> {
  const { treeUri, path } = splitSafPath(fullPath);
  await SafFsPlugin.openFile({ treeUri, path });
}

/** Storage Access Framework implementation of FsPort backed by DocumentsContract cursors. */
export class SafFs implements FsPort {
  async list(fullPath: string): Promise<FsEntry[]> {
    const { treeUri, path } = splitSafPath(fullPath);
    const { files } = await SafFsPlugin.list({ treeUri, path });
    return files.map((f) => ({ name: f.name, type: f.type, size: f.size ?? 0, mtime: f.mtime ?? 0 }));
  }

  async stat(fullPath: string): Promise<{ size: number; mtime: number }> {
    const { treeUri, path } = splitSafPath(fullPath);
    const s = await SafFsPlugin.stat({ treeUri, path });
    return { size: s.size ?? 0, mtime: s.mtime ?? 0 };
  }

  async exists(fullPath: string): Promise<boolean> {
    try {
      await this.stat(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  async readText(fullPath: string): Promise<string> {
    const { treeUri, path } = splitSafPath(fullPath);
    const { data } = await SafFsPlugin.readText({ treeUri, path });
    return data;
  }

  async writeText(fullPath: string, data: string): Promise<void | { size: number; mtime: number }> {
    const { treeUri, path } = splitSafPath(fullPath);
    const res = await SafFsPlugin.writeText({ treeUri, path, data });
    if (res && typeof res.size === 'number' && typeof res.mtime === 'number') {
      return { size: res.size, mtime: res.mtime };
    }
  }

  async writeBase64(fullPath: string, data: string): Promise<void> {
    const { treeUri, path } = splitSafPath(fullPath);
    await SafFsPlugin.writeBase64({ treeUri, path, data });
  }

  async rename(fromFull: string, toFull: string): Promise<void> {
    const from = splitSafPath(fromFull);
    const to = splitSafPath(toFull);
    if (from.treeUri !== to.treeUri) {
      throw new Error('Cannot rename across different SAF folders');
    }
    await SafFsPlugin.rename({ treeUri: from.treeUri, from: from.path, to: to.path });
  }

  async remove(fullPath: string): Promise<void> {
    const { treeUri, path } = splitSafPath(fullPath);
    await SafFsPlugin.remove({ treeUri, path });
  }

  async removeDir(fullPath: string): Promise<void> {
    const { treeUri, path } = splitSafPath(fullPath);
    await SafFsPlugin.removeDir({ treeUri, path });
  }

  async mkdir(fullPath: string): Promise<void> {
    const { treeUri, path } = splitSafPath(fullPath);
    await SafFsPlugin.mkdir({ treeUri, path });
  }

  fileUrl(): string {
    // Content URIs are not directly convertible with convertFileSrc
    return '';
  }
}
