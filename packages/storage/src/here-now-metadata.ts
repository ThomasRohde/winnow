import type { MetadataDriver, MetadataRecord } from "./interfaces";

export interface HereNowMetadataDriverOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
  maxRecordBytes?: number;
}

interface SiteDataRecord {
  id: string;
  data: {
    record_key?: unknown;
    value_json?: unknown;
    version?: unknown;
  };
  updatedAt?: string;
}

interface SiteDataListResponse {
  records: SiteDataRecord[];
  nextCursor: string | null;
}

const DEFAULT_BASE_URL = "/.herenow/data";
const DEFAULT_MAX_RECORD_BYTES = 8 * 1024;

export class MetadataSizeError extends Error {
  readonly code = "invalid_request";

  constructor(bytes: number, maxBytes: number) {
    super(`Metadata record is ${bytes} bytes; maximum is ${maxBytes} bytes before Drive overflow.`);
    this.name = "MetadataSizeError";
  }
}

export class HereNowMetadataDriver implements MetadataDriver {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly maxRecordBytes: number;
  private readonly recordIds = new Map<string, string>();

  constructor(options: HereNowMetadataDriverOptions = {}) {
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.maxRecordBytes = options.maxRecordBytes ?? DEFAULT_MAX_RECORD_BYTES;
  }

  async list<TValue = unknown>(collection: string, prefix = ""): Promise<Array<MetadataRecord<TValue>>> {
    const records = await this.listSiteData(collection);
    const mapped: Array<MetadataRecord<TValue>> = [];
    for (const record of records) {
      const metadata = this.toMetadataRecord<TValue>(collection, record);
      if (metadata && metadata.id.startsWith(prefix)) mapped.push(metadata);
    }
    return mapped;
  }

  async get<TValue = unknown>(collection: string, id: string): Promise<MetadataRecord<TValue> | null> {
    const cachedId = this.recordIds.get(cacheKey(collection, id));
    if (cachedId) {
      const record = await this.getByRecordId(collection, cachedId);
      if (record) {
        const mapped = this.toMetadataRecord<TValue>(collection, record);
        if (mapped?.id === id) return mapped;
      }
      this.recordIds.delete(cacheKey(collection, id));
    }

    const found = await this.findSiteDataRecord(collection, id);
    return found ? this.toMetadataRecord<TValue>(collection, found) : null;
  }

  async set<TValue = unknown>(collection: string, id: string, value: TValue): Promise<MetadataRecord<TValue>> {
    const valueJson = JSON.stringify(value);
    this.assertSize({ record_key: id, value_json: valueJson, version: 1 });

    const existing = await this.get(collection, id);
    const version = (existing?.version ?? 0) + 1;
    const payload = { record_key: id, value_json: valueJson, version };
    this.assertSize(payload);

    const cachedId = this.recordIds.get(cacheKey(collection, id));
    const recordId = existing && cachedId ? cachedId : await this.resolveRecordId(collection, id);
    const response = recordId
      ? await this.requestRecord(collection, recordId, { method: "PATCH", body: JSON.stringify(payload) })
      : await this.requestCollection(collection, {
          method: "POST",
          headers: { "idempotency-key": `${collection}:${id}` },
          body: JSON.stringify(payload)
        });
    const record = await readJson<{ record: SiteDataRecord }>(response);
    this.remember(collection, id, record.record.id);
    const mapped = this.toMetadataRecord<TValue>(collection, record.record);
    if (!mapped) throw new Error(`Site Data record ${record.record.id} did not include record_key.`);
    return mapped;
  }

  async delete(collection: string, id: string): Promise<void> {
    const recordId = await this.resolveRecordId(collection, id);
    if (!recordId) return;
    await this.requestRecord(collection, recordId, { method: "DELETE" });
    this.recordIds.delete(cacheKey(collection, id));
  }

  private async resolveRecordId(collection: string, id: string): Promise<string | null> {
    const cachedId = this.recordIds.get(cacheKey(collection, id));
    if (cachedId) return cachedId;
    const found = await this.findSiteDataRecord(collection, id);
    return found?.id ?? null;
  }

  private async findSiteDataRecord(collection: string, id: string): Promise<SiteDataRecord | null> {
    for (const record of await this.listSiteData(collection)) {
      if (record.data.record_key === id) {
        this.remember(collection, id, record.id);
        return record;
      }
    }
    return null;
  }

  private async listSiteData(collection: string): Promise<SiteDataRecord[]> {
    const records: SiteDataRecord[] = [];
    let cursor: string | null = null;
    do {
      const url = new URL(this.collectionUrl(collection), "https://winnow.local");
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await this.request(url.pathname + url.search);
      const body = await readJson<SiteDataListResponse>(response);
      records.push(...body.records);
      cursor = body.nextCursor;
    } while (cursor);
    return records;
  }

  private async getByRecordId(collection: string, recordId: string): Promise<SiteDataRecord | null> {
    const response = await this.request(this.recordUrl(collection, recordId), { allowNotFound: true });
    if (response.status === 404) return null;
    return (await readJson<{ record: SiteDataRecord }>(response)).record;
  }

  private async requestCollection(collection: string, init: RequestInit): Promise<Response> {
    return this.request(this.collectionUrl(collection), init);
  }

  private async requestRecord(collection: string, recordId: string, init: RequestInit): Promise<Response> {
    return this.request(this.recordUrl(collection, recordId), init);
  }

  private async request(input: string, init: RequestInit & { allowNotFound?: boolean } = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    const response = await this.fetchImpl(input, { ...init, headers: Object.fromEntries(headers.entries()) });
    if (!response.ok && !(init.allowNotFound && response.status === 404)) {
      throw new Error(`Site Data request failed with HTTP ${response.status}.`);
    }
    return response;
  }

  private collectionUrl(collection: string): string {
    return `${this.baseUrl}/${encodeURIComponent(collection)}`;
  }

  private recordUrl(collection: string, recordId: string): string {
    return `${this.collectionUrl(collection)}/${encodeURIComponent(recordId)}`;
  }

  private toMetadataRecord<TValue>(collection: string, record: SiteDataRecord): MetadataRecord<TValue> | null {
    if (typeof record.data.record_key !== "string" || typeof record.data.value_json !== "string") return null;
    const version = typeof record.data.version === "number" ? record.data.version : 0;
    const metadata: MetadataRecord<TValue> = {
      collection,
      id: record.data.record_key,
      value: JSON.parse(record.data.value_json) as TValue,
      updatedAt: record.updatedAt ?? new Date(0).toISOString(),
      version
    };
    this.remember(collection, metadata.id, record.id);
    return metadata;
  }

  private remember(collection: string, id: string, recordId: string): void {
    this.recordIds.set(cacheKey(collection, id), recordId);
  }

  private assertSize(payload: unknown): void {
    const bytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
    if (bytes > this.maxRecordBytes) throw new MetadataSizeError(bytes, this.maxRecordBytes);
  }
}

async function readJson<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function cacheKey(collection: string, id: string): string {
  return `${collection}:${id}`;
}
