import type { MetadataDriver, MetadataRecord } from "./interfaces";
import { InMemoryMetadataDriver } from "./memory";

const STORE = "records";
const DB_VERSION = 2;

export class IndexedDbMetadataDriver implements MetadataDriver {
  private readonly fallback = new InMemoryMetadataDriver();

  constructor(private readonly dbName = "winnow-os-local") {}

  async list<TValue = unknown>(collection: string, prefix = ""): Promise<Array<MetadataRecord<TValue>>> {
    if (!hasIndexedDb()) return this.fallback.list<TValue>(collection, prefix);
    const db = await this.open();
    return withStore(db, "readonly", (store) => {
      const request = store.getAll();
      return requestPromise<MetadataRecord[]>(request).then((records) =>
        records
          .filter((record) => record.collection === collection && record.id.startsWith(prefix))
          .map((record) => record as MetadataRecord<TValue>)
      );
    });
  }

  async get<TValue = unknown>(collection: string, id: string): Promise<MetadataRecord<TValue> | null> {
    if (!hasIndexedDb()) return this.fallback.get<TValue>(collection, id);
    const db = await this.open();
    return withStore(db, "readonly", (store) =>
      requestPromise<MetadataRecord<TValue> | undefined>(store.get(key(collection, id))).then((record) => record ?? null)
    );
  }

  async set<TValue = unknown>(collection: string, id: string, value: TValue): Promise<MetadataRecord<TValue>> {
    if (!hasIndexedDb()) return this.fallback.set(collection, id, value);
    const db = await this.open();
    const existing = await this.get(collection, id);
    const record: MetadataRecord<TValue> = {
      collection,
      id,
      value,
      updatedAt: new Date().toISOString(),
      version: (existing?.version ?? 0) + 1
    };
    await withStore(db, "readwrite", (store) => requestPromise(store.put(record, key(collection, id))));
    return record;
  }

  async delete(collection: string, id: string): Promise<void> {
    if (!hasIndexedDb()) return this.fallback.delete(collection, id);
    const db = await this.open();
    await withStore(db, "readwrite", (store) => requestPromise(store.delete(key(collection, id))));
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE);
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

function key(collection: string, id: string): string {
  return `${collection}:${id}`;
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
