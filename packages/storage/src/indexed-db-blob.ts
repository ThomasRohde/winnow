import type { BlobDriver, BlobEntry, BlobFile, BlobWriteOptions } from "./interfaces";
import { BlobConflictError, InMemoryBlobDriver } from "./memory";

const STORE = "blobs";
const DB_VERSION = 2;

export class IndexedDbBlobDriver implements BlobDriver {
  private readonly fallback = new InMemoryBlobDriver();

  constructor(private readonly dbName = "winnow-os-local") {}

  async read(path: string): Promise<BlobFile | null> {
    if (!hasIndexedDb()) return this.fallback.read(path);
    const db = await this.open();
    return withStore(db, "readonly", (store) =>
      requestPromise<BlobFile | undefined>(store.get(path)).then((file) => (file ? cloneBlobFile(file) : null))
    );
  }

  async write(path: string, bytes: Uint8Array, options: BlobWriteOptions = {}): Promise<BlobFile> {
    if (!hasIndexedDb()) return this.fallback.write(path, bytes, options);
    const existing = await this.read(path);
    if (options.ifAbsent && existing) throw new BlobConflictError(path);
    if (options.baseVersionId && existing && existing.versionId !== options.baseVersionId) {
      throw new BlobConflictError(path);
    }

    const file: BlobFile = {
      path,
      bytes: new Uint8Array(bytes),
      size: bytes.byteLength,
      updatedAt: new Date().toISOString(),
      versionId: crypto.randomUUID()
    };
    const db = await this.open();
    await withStore(db, "readwrite", (store) => requestPromise(store.put(file, path)));
    return cloneBlobFile(file);
  }

  async delete(path: string, baseVersionId?: string): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.delete(path, baseVersionId);
    const existing = await this.read(path);
    if (baseVersionId && existing && existing.versionId !== baseVersionId) {
      throw new BlobConflictError(path);
    }
    const db = await this.open();
    await withStore(db, "readwrite", (store) => requestPromise(store.delete(path)));
  }

  async list(prefix: string): Promise<BlobEntry[]> {
    if (!hasIndexedDb()) return this.fallback.list(prefix);
    const db = await this.open();
    return withStore(db, "readonly", (store) =>
      requestPromise<BlobFile[]>(store.getAll()).then((files) =>
        files.filter((file) => file.path.startsWith(prefix)).map(cloneBlobEntry)
      )
    );
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE);
        }
        if (!request.result.objectStoreNames.contains("records")) {
          request.result.createObjectStore("records");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

async function withStore<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  try {
    const tx = db.transaction(STORE, mode);
    return await run(tx.objectStore(STORE));
  } finally {
    db.close();
  }
}

function requestPromise<T = unknown>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function cloneBlobFile(file: BlobFile): BlobFile {
  return { ...file, size: file.size ?? file.bytes.byteLength, bytes: new Uint8Array(file.bytes) };
}

function cloneBlobEntry(file: BlobFile): BlobEntry {
  return { path: file.path, size: file.size ?? file.bytes.byteLength, updatedAt: file.updatedAt, versionId: file.versionId };
}
