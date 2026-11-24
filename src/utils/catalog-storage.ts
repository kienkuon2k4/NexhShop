import type { Product } from '@/types';
import type { ModerationEntry } from '@/components/admin/ModerationPanel';

export const catalogKey = 'nextshop_published_product_changes';
export const moderationKey = 'nextshop_content_moderation';

export type CatalogStorage = {
  changes: Record<string, Product | null>;
  moderation: ModerationEntry[];
};

function readLegacy<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function readLegacyCatalog(): CatalogStorage {
  return { changes: readLegacy(catalogKey, {}), moderation: readLegacy(moderationKey, []) };
}

// A read/write transaction serializes updates even when several tabs are open.
export async function updateCatalogStorage(update: (state: CatalogStorage) => CatalogStorage) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('nextshop-content', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('catalog');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const state = await new Promise<CatalogStorage>((resolve, reject) => {
      const transaction = db.transaction('catalog', 'readwrite');
      const store = transaction.objectStore('catalog');
      const read = store.get('state');
      let next: CatalogStorage;
      let failure: unknown;
      read.onsuccess = () => {
        try {
          next = update(read.result ?? readLegacyCatalog());
          if (next !== read.result) store.put(next, 'state');
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(next);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Không lưu được danh mục.'));
    });
    // Remove legacy copies only after the migration has committed.
    try {
      localStorage.removeItem(catalogKey);
      localStorage.removeItem(moderationKey);
    } catch {}
    return state;
  } finally {
    db.close();
  }
}
