import { describe, it, expect, vi, beforeEach } from 'vitest';

const safPluginMock = vi.hoisted(() => ({
  copyToCache: vi.fn(),
  openFile: vi.fn(),
}));
const convertFileSrcMock = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
    getPlatform: () => 'web',
    convertFileSrc: convertFileSrcMock,
  },
  registerPlugin: () => safPluginMock,
}));

import { cacheSafAttachmentUrl, isSafPath, openSafAttachment, splitSafPath } from './safFs';
import { VaultRegistry, normalizeVaultPath } from './vaults';
import { MemoryFs } from './memoryFs';
import { MemoryKeyValue } from './keyValue';

describe('SAF paths', () => {
  const tree = 'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FJotter';

  it('recognises SAF content URIs', () => {
    expect(isSafPath(tree)).toBe(true);
    expect(isSafPath(`${tree}/work/a.md`)).toBe(true);
    expect(isSafPath('Jotter')).toBe(false);
  });

  it('splits root, folder, and nested file paths cleanly', () => {
    expect(splitSafPath(tree)).toEqual({ treeUri: tree, path: '' });
    expect(splitSafPath(`${tree}/work`)).toEqual({ treeUri: tree, path: 'work' });
    expect(splitSafPath(`${tree}/work/.attachments/img.png`)).toEqual({
      treeUri: tree,
      path: 'work/.attachments/img.png',
    });
  });

  it('rejects malformed SAF URIs', () => {
    expect(() => splitSafPath('content://com.example/document/123')).toThrow('Invalid SAF path');
  });

  it('keeps SAF tree URIs intact in normalizeVaultPath', () => {
    expect(normalizeVaultPath(tree)).toBe(tree);
    expect(normalizeVaultPath(`${tree}/`)).toBe(tree);
    expect(normalizeVaultPath('Jotter')).toBe('Jotter');
  });

  it('relinks an existing vault path without mutating the previous object', async () => {
    const registry = new VaultRegistry(new MemoryFs(), new MemoryKeyValue());
    const created = await registry.add({ name: 'Work', path: 'Jotter', create: true });
    const relinked = await registry.relink(created.id, tree);
    expect(relinked).not.toBe(created);
    expect(created.path).toBe('Jotter');
    expect(relinked.id).toBe(created.id);
    expect(relinked.name).toBe('Work');
    expect(relinked.path).toBe(tree);
    expect((await registry.active())?.path).toBe(tree);
  });

  describe('SAF attachment helpers', () => {
    beforeEach(() => {
      safPluginMock.copyToCache.mockReset();
      safPluginMock.openFile.mockReset();
      convertFileSrcMock.mockReset();
    });

    it('copies an attachment to cache and converts it to a WebView URL', async () => {
      safPluginMock.copyToCache.mockResolvedValue({ uri: 'file:///cache/attachments/abc/img.png' });
      convertFileSrcMock.mockReturnValue('https://localhost/_capacitor_file_/cache/img.png');

      const url = await cacheSafAttachmentUrl(`${tree}/work/attachments/a/img.png`);
      expect(safPluginMock.copyToCache).toHaveBeenCalledWith({ treeUri: tree, path: 'work/attachments/a/img.png' });
      expect(convertFileSrcMock).toHaveBeenCalledWith('file:///cache/attachments/abc/img.png');
      expect(url).toBe('https://localhost/_capacitor_file_/cache/img.png');
    });

    it('opens a SAF attachment via SafFsPlugin.openFile', async () => {
      safPluginMock.openFile.mockResolvedValue(undefined);

      await openSafAttachment(`${tree}/work/attachments/a/doc.pdf`);
      expect(safPluginMock.openFile).toHaveBeenCalledWith({ treeUri: tree, path: 'work/attachments/a/doc.pdf' });
    });
  });
});
