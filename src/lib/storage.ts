import type { OpenDocument, RecentFileMeta } from '../types';

const DB_NAME = 'openfolio_db';
const DB_VERSION = 1;
const STORE_RECENT = 'recent_files';
const MAX_RECENT = 12;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECENT)) {
        db.createObjectStore(STORE_RECENT, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

interface StoredRecord extends RecentFileMeta {
  doc: OpenDocument;
}

export async function saveRecentDocument(doc: OpenDocument): Promise<void> {
  try {
    // Skip storing files larger than 18MB in IndexedDB to stay polite with browser quotas
    const byteSize = doc.bytes?.byteLength ?? doc.originalSize ?? 0;
    if (byteSize > 18 * 1024 * 1024) return;

    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readwrite');
    const store = tx.objectStore(STORE_RECENT);

    const record: StoredRecord = {
      id: doc.id,
      name: doc.name,
      kind: doc.kind,
      ext: doc.ext,
      size: byteSize || (doc.text?.length ?? doc.html?.length ?? 0),
      updatedAt: Date.now(),
      doc: {
        ...doc,
        bytes: doc.bytes ? new Uint8Array(doc.bytes) : undefined,
      },
    };
    store.put(record);

    // Prune oldest records past MAX_RECENT
    await new Promise<void>((res, rej) => {
      const getAll = store.getAll();
      getAll.onsuccess = () => {
        const list = (getAll.result as StoredRecord[]).sort((a, b) => b.updatedAt - a.updatedAt);
        for (const old of list.slice(MAX_RECENT)) {
          store.delete(old.id);
        }
        res();
      };
      getAll.onerror = () => rej(getAll.error);
    });

    db.close();
  } catch {
    // IndexedDB unavailable (private mode, quota) — fail silently
  }
}

export async function listRecentFiles(): Promise<RecentFileMeta[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readonly');
    const store = tx.objectStore(STORE_RECENT);
    const all = await new Promise<StoredRecord[]>((res, rej) => {
      const req = store.getAll();
      req.onsuccess = () => res(req.result as StoredRecord[]);
      req.onerror = () => rej(req.error);
    });
    db.close();
    return all
      .map(({ id, name, kind, ext, size, updatedAt }) => ({ id, name, kind, ext, size, updatedAt }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadRecentDocument(id: string): Promise<OpenDocument | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readonly');
    const store = tx.objectStore(STORE_RECENT);
    const record = await new Promise<StoredRecord | undefined>((res, rej) => {
      const req = store.get(id);
      req.onsuccess = () => res(req.result as StoredRecord | undefined);
      req.onerror = () => rej(req.error);
    });
    db.close();
    return record?.doc ?? null;
  } catch {
    return null;
  }
}

export async function deleteRecentDocument(id: string): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readwrite');
    tx.objectStore(STORE_RECENT).delete(id);
    db.close();
  } catch {
    // ignore
  }
}

export async function clearRecentDocuments(): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readwrite');
    tx.objectStore(STORE_RECENT).clear();
    db.close();
  } catch {
    // ignore
  }
}
