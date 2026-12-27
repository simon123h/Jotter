import { CapacitorFs } from './fs';
import { SafFs, isSafAvailable } from './safFs';
import { capacitorKeyValue } from './keyValue';
import { VaultRegistry } from './vaults';
import { VaultRepository } from './repository';

export type { Vault } from './vaults';
export type { NewTask, TaskUpdate, SyncResult } from './repository';
export { VaultRepository, TaskConflictError, bodyHash } from './repository';

let repository: VaultRepository | null = null;

/** The app's repository, on the real storage. Uses SAF on Android so no All files access is needed. */
export async function getRepository(): Promise<VaultRepository> {
  if (!repository) {
    const fs = isSafAvailable() ? new SafFs() : new CapacitorFs();
    if (fs instanceof CapacitorFs) await fs.init();
    repository = new VaultRepository(fs, new VaultRegistry(fs, capacitorKeyValue));
  }
  return repository;
}
