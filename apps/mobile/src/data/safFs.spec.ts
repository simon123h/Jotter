import { describe, it, expect } from 'vitest';
import { isSafPath, splitSafPath } from './safFs';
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
});
