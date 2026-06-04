export interface MetadataRecord<TValue = unknown> {
  collection: string;
  id: string;
  value: TValue;
  updatedAt: string;
  version: number;
}

export interface MetadataDriver {
  list<TValue = unknown>(collection: string, prefix?: string): Promise<Array<MetadataRecord<TValue>>>;
  get<TValue = unknown>(collection: string, id: string): Promise<MetadataRecord<TValue> | null>;
  set<TValue = unknown>(collection: string, id: string, value: TValue): Promise<MetadataRecord<TValue>>;
  delete(collection: string, id: string): Promise<void>;
}

export interface BlobWriteOptions {
  baseVersionId?: string;
  ifAbsent?: boolean;
  createParents?: boolean;
}

export interface BlobEntry {
  path: string;
  size: number;
  updatedAt: string;
  versionId: string;
}

export interface BlobFile extends BlobEntry {
  bytes: Uint8Array;
}

export interface BlobDriver {
  read(path: string): Promise<BlobFile | null>;
  write(path: string, bytes: Uint8Array, options?: BlobWriteOptions): Promise<BlobFile>;
  delete(path: string, baseVersionId?: string): Promise<void>;
  list(prefix: string): Promise<BlobEntry[]>;
}
