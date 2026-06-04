import type { BlobDriver, BlobEntry, BlobFile, BlobWriteOptions } from "./interfaces";
import { BlobConflictError } from "./memory";

export interface HereNowBlobDriverOptions {
  driveId: string;
  proxyBaseUrl?: string;
  uploadProxyBaseUrl?: string;
  fetch?: typeof fetch;
  cache?: DriveReadCache;
}

export interface DriveReadCache {
  get(path: string): Promise<BlobFile | null>;
  set(file: BlobFile): Promise<void>;
  delete(path: string): Promise<void>;
}

interface DriveFileResponse {
  path: string;
  size: number;
  updatedAt: string;
  etag?: string;
  versionId: string | null;
}

interface DriveFileListResponse {
  files: DriveFileResponse[];
  nextCursor: string | null;
}

interface DriveUploadResponse {
  uploadId: string;
  method?: "PUT";
  url?: string;
  uploadUrl?: string;
  finalizeUrl?: string;
  headers: Record<string, string>;
}

interface DriveBatchResponse {
  files?: DriveFileResponse[];
  versionId?: string;
  deleted?: boolean;
}

const DEFAULT_PROXY_BASE_URL = "/api/hn";
const DEFAULT_UPLOAD_PROXY_BASE_URL = "/api/hn-upload";

export class HereNowBlobDriver implements BlobDriver {
  private readonly proxyBaseUrl: string;
  private readonly uploadProxyBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly cache: DriveReadCache;

  constructor(private readonly options: HereNowBlobDriverOptions) {
    if (!options.driveId) throw new Error("WinNow private runtime requires a here.now Drive id.");
    this.proxyBaseUrl = options.proxyBaseUrl ?? DEFAULT_PROXY_BASE_URL;
    this.uploadProxyBaseUrl = options.uploadProxyBaseUrl ?? DEFAULT_UPLOAD_PROXY_BASE_URL;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.cache = options.cache ?? new BrowserDriveReadCache();
  }

  async read(path: string): Promise<BlobFile | null> {
    const cached = await this.cache.get(path);
    if (cached) return cached;

    const response = await this.request(this.fileUrl(path), { method: "GET", allowNotFound: true });
    if (response.status === 404) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const file: BlobFile = {
      path,
      bytes,
      size: Number(response.headers.get("content-length") ?? bytes.byteLength),
      updatedAt: updatedAtFromHeaders(response.headers),
      versionId: normalizeEtag(response.headers.get("etag")) ?? response.headers.get("x-here-now-etag") ?? response.headers.get("x-here-now-version-id") ?? "unknown"
    };
    await this.cache.set(file);
    return cloneBlobFile(file);
  }

  async write(path: string, bytes: Uint8Array, options: BlobWriteOptions = {}): Promise<BlobFile> {
    const uploadPayload: Record<string, unknown> = {
      path: apiPath(path),
      size: bytes.byteLength
    };
    if (!options.baseVersionId || options.ifAbsent) uploadPayload.ifNoneMatch = "*";

    const upload = await readJson<DriveUploadResponse>(
      await this.request(this.uploadsUrl(), {
        method: "POST",
        body: JSON.stringify(uploadPayload)
      }, path)
    );
    const uploadUrl = upload.url ?? upload.uploadUrl;
    if (!uploadUrl) throw new Error("Drive upload response did not include an upload URL.");
    await this.request(this.proxiedUploadUrl(uploadUrl), {
      method: upload.method ?? "PUT",
      headers: upload.headers,
      body: bytes.slice().buffer as ArrayBuffer
    }, path);
    const entry = options.baseVersionId
      ? await this.commitVersionedWrite(path, upload.uploadId, bytes.byteLength, options.baseVersionId)
      : await this.finalizeWrite(path, upload, bytes.byteLength);
    const file: BlobFile = {
      ...entryFromDriveFile(entry),
      path,
      bytes: new Uint8Array(bytes)
    };
    await this.cache.set(file);
    return cloneBlobFile(file);
  }

  async delete(path: string, baseVersionId?: string): Promise<void> {
    if (!baseVersionId) throw new BlobConflictError(path);
    await this.request(
      this.filesUrl(),
      {
        method: "PATCH",
        body: JSON.stringify({
          ops: [{ op: "delete", path: apiPath(path), ifMatch: baseVersionId }]
        })
      },
      path
    );
    await this.cache.delete(path);
  }

  async list(prefix: string): Promise<BlobEntry[]> {
    const entries: BlobEntry[] = [];
    let cursor: string | null = null;
    do {
      const url = new URL(this.filesUrl(), "https://winnow.local");
      url.searchParams.set("prefix", apiPath(prefix));
      url.searchParams.set("limit", "200");
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await readJson<DriveFileListResponse>(await this.request(url.pathname + url.search));
      entries.push(...response.files.map(entryFromDriveFile));
      cursor = response.nextCursor;
    } while (cursor);
    return entries;
  }

  private async request(input: string, init: RequestInit & { allowNotFound?: boolean } = {}, conflictPath = input): Promise<Response> {
    const headers = new Headers(init.headers);
    if (typeof init.body === "string" && !headers.has("content-type")) headers.set("content-type", "application/json");
    const response = await this.fetchImpl(input, { ...init, headers });
    if (response.ok || (init.allowNotFound && response.status === 404)) return response;
    if (response.status === 409 || response.status === 412) throw new BlobConflictError(conflictPath);
    throw new Error(`Drive request failed with HTTP ${response.status}.`);
  }

  private filesUrl(): string {
    return `${this.proxyBaseUrl}/drives/${encodeURIComponent(this.options.driveId)}/files`;
  }

  private fileUrl(path: string): string {
    return `${this.filesUrl()}/${apiPath(path)}`;
  }

  private uploadsUrl(): string {
    return `${this.filesUrl()}/uploads`;
  }

  private finalizeUrl(): string {
    return `${this.filesUrl()}/finalize`;
  }

  private async finalizeWrite(path: string, upload: DriveUploadResponse, size: number): Promise<DriveFileResponse> {
    const finalized = await readJson<DriveBatchResponse>(
      await this.request(upload.finalizeUrl ? this.proxiedApiUrl(upload.finalizeUrl) : this.finalizeUrl(), {
        method: "POST",
        body: JSON.stringify({ uploadId: upload.uploadId, path: apiPath(path) })
      }, path)
    );
    return finalized.files?.[0] ?? {
      path: apiPath(path),
      size,
      updatedAt: new Date().toISOString(),
      versionId: finalized.versionId ?? crypto.randomUUID()
    };
  }

  private async commitVersionedWrite(path: string, uploadId: string, size: number, baseVersionId: string): Promise<DriveFileResponse> {
    const committed = await readJson<DriveBatchResponse>(
      await this.request(this.filesUrl(), {
        method: "PATCH",
        body: JSON.stringify({
          ops: [{ op: "write", path: apiPath(path), uploadId, ifMatch: baseVersionId }]
        })
      }, path)
    );
    return committed.files?.[0] ?? {
      path: apiPath(path),
      size,
      updatedAt: new Date().toISOString(),
      versionId: committed.versionId ?? crypto.randomUUID()
    };
  }

  private proxiedUploadUrl(uploadUrl: string): string {
    const url = new URL(uploadUrl);
    if (!url.hostname.endsWith(".r2.cloudflarestorage.com")) return uploadUrl;
    return `${this.uploadProxyBaseUrl}${url.pathname}${url.search}`;
  }

  private proxiedApiUrl(apiUrl: string): string {
    const url = new URL(apiUrl);
    if (url.origin !== "https://here.now" || !url.pathname.startsWith("/api/v1/")) return apiUrl;
    return `${this.proxyBaseUrl}/${url.pathname.slice("/api/v1/".length)}${url.search}`;
  }
}

class BrowserDriveReadCache implements DriveReadCache {
  private readonly dbName = "winnow-drive-read-cache";
  private readonly storeName = "files";
  private readonly memory = new Map<string, BlobFile>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  async get(path: string): Promise<BlobFile | null> {
    const file = this.memory.get(path);
    if (file) return cloneBlobFile(file);
    const db = await this.openDb();
    if (!db) return null;
    const cached = await idbRequest<BlobFile | undefined>(db.transaction(this.storeName, "readonly").objectStore(this.storeName).get(path));
    if (!cached) return null;
    this.memory.set(path, cloneBlobFile(cached));
    return cloneBlobFile(cached);
  }

  async set(file: BlobFile): Promise<void> {
    this.memory.set(file.path, cloneBlobFile(file));
    const db = await this.openDb();
    if (!db) return;
    await idbRequest(db.transaction(this.storeName, "readwrite").objectStore(this.storeName).put(cloneBlobFile(file)));
  }

  async delete(path: string): Promise<void> {
    this.memory.delete(path);
    const db = await this.openDb();
    if (!db) return;
    await idbRequest(db.transaction(this.storeName, "readwrite").objectStore(this.storeName).delete(path));
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(this.storeName, { keyPath: "path" });
      };
      request.onerror = () => resolve(null);
      request.onsuccess = () => resolve(request.result);
    });
    return this.dbPromise;
  }
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function entryFromDriveFile(file: DriveFileResponse): BlobEntry {
  return {
    path: withLeadingSlash(file.path),
    size: file.size,
    updatedAt: file.updatedAt,
    versionId: file.etag ?? file.versionId ?? ""
  };
}

function cloneBlobFile(file: BlobFile): BlobFile {
  return { ...file, bytes: new Uint8Array(file.bytes) };
}

function apiPath(path: string): string {
  return path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

function withLeadingSlash(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

function updatedAtFromHeaders(headers: Headers): string {
  const modified = headers.get("last-modified");
  return modified ? new Date(modified).toISOString() : new Date().toISOString();
}

function normalizeEtag(value: string | null): string | null {
  return value?.replace(/^"|"$/g, "") ?? null;
}

function idbRequest<T = unknown>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
    request.onsuccess = () => resolve(request.result);
  });
}
