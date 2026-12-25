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

/** Resolves only when the browser has really written the data */
function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Keeps a private copy of the document, including edits. Returns whether it was stored. */
export async function saveRecentDocument(doc: OpenDocument): Promise<boolean> {
  try {
    // Skip storing files larger than 18MB in IndexedDB to stay polite with browser quotas
    const byteSize = doc.bytes?.byteLength ?? doc.originalSize ?? 0;
    if (byteSize > 18 * 1024 * 1024) return false;

    const db = await openDb();
    const tx = db.transaction(STORE_RECENT, 'readwrite');
    const done = finished(tx);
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
        // The undo history is only useful while the document is open
        pdfState: doc.pdfState && { ...doc.pdfState, history: [], future: [] },
      },
    };
    store.put(record);

    // Prune oldest records past MAX_RECENT
    const getAll = store.getAll();
    getAll.onsuccess = () => {
      const list = (getAll.result as StoredRecord[]).sort((a, b) => b.updatedAt - a.updatedAt);
      for (const old of list.slice(MAX_RECENT)) store.delete(old.id);
    };
    await done;

    db.close();
    return true;
  } catch {
    // IndexedDB unavailable (private mode, quota)
    return false;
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
    await finished(tx);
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
    await finished(tx);
    db.close();
  } catch {
    // ignore
  }
}
