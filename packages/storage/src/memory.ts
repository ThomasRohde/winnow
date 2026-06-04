import type { BlobDriver, BlobEntry, BlobFile, BlobWriteOptions, MetadataDriver, MetadataRecord } from "./interfaces";

export class InMemoryMetadataDriver implements MetadataDriver {
  private readonly records = new Map<string, MetadataRecord>();

  async list<TValue = unknown>(collection: string, prefix = ""): Promise<Array<MetadataRecord<TValue>>> {
    return [...this.records.values()]
      .filter((record) => record.collection === collection && record.id.startsWith(prefix))
      .map((record) => record as MetadataRecord<TValue>);
  }

  async get<TValue = unknown>(collection: string, id: string): Promise<MetadataRecord<TValue> | null> {
    return (this.records.get(key(collection, id)) as MetadataRecord<TValue> | undefined) ?? null;
  }

  async set<TValue = unknown>(collection: string, id: string, value: TValue): Promise<MetadataRecord<TValue>> {
    const existing = this.records.get(key(collection, id));
    const record: MetadataRecord<TValue> = {
      collection,
      id,
      value,
      updatedAt: new Date().toISOString(),
      version: (existing?.version ?? 0) + 1
    };
    this.records.set(key(collection, id), record);
    return record;
  }

  async delete(collection: string, id: string): Promise<void> {
    this.records.delete(key(collection, id));
  }
}

export class InMemoryBlobDriver implements BlobDriver {
  private readonly files = new Map<string, BlobFile>();

  async read(path: string): Promise<BlobFile | null> {
    const file = this.files.get(path);
    return file ? cloneBlobFile(file) : null;
  }

  async write(path: string, bytes: Uint8Array, options: BlobWriteOptions = {}): Promise<BlobFile> {
    const existing = this.files.get(path);
    if (options.ifAbsent && existing) {
      throw new BlobConflictError(path);
    }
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
    this.files.set(path, file);
    return cloneBlobFile(file);
  }

  async delete(path: string, baseVersionId?: string): Promise<void> {
    const existing = this.files.get(path);
    if (baseVersionId && existing && existing.versionId !== baseVersionId) {
      throw new BlobConflictError(path);
    }
    this.files.delete(path);
  }

  async list(prefix: string): Promise<BlobEntry[]> {
    return [...this.files.values()].filter((file) => file.path.startsWith(prefix)).map(cloneBlobEntry);
  }
}

export class BlobConflictError extends Error {
  readonly code = "conflict";

  constructor(path: string) {
    super(`Blob version conflict for ${path}.`);
    this.name = "BlobConflictError";
  }
}

function key(collection: string, id: string): string {
  return `${collection}:${id}`;
}

function cloneBlobFile(file: BlobFile): BlobFile {
  return { ...file, bytes: new Uint8Array(file.bytes) };
}

function cloneBlobEntry(file: BlobFile): BlobEntry {
  return { path: file.path, size: file.size, updatedAt: file.updatedAt, versionId: file.versionId };
}
