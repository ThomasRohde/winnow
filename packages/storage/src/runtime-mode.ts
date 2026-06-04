import { HereNowBlobDriver } from "./here-now-blob";
import { HereNowMetadataDriver } from "./here-now-metadata";
import { IndexedDbMetadataDriver } from "./indexed-db-metadata";
import type { MetadataDriver, MetadataRecord } from "./interfaces";
import { createLocalDrivers, type LocalDrivers } from "./local-drivers";

export type RuntimeMode = "local" | "private" | "public-demo";

export type PublicDemoSeed = Record<string, Record<string, unknown>>;

export interface RuntimeDriverOptions {
  driveId?: string | null;
  metadataBaseUrl?: string;
  proxyBaseUrl?: string;
  publicDemoSeed?: PublicDemoSeed;
}

export const DEFAULT_RUNTIME_MODE: RuntimeMode = "local";

export function resolveRuntimeMode(input?: string | null): RuntimeMode {
  const mode = input?.trim() || DEFAULT_RUNTIME_MODE;
  if (mode === "local") return "local";
  if (mode === "private") return "private";
  if (mode === "public-demo") return "public-demo";
  throw new Error(`Unsupported WinNow runtimeMode "${mode}". Supported values: local, private, public-demo.`);
}

export function createDriversForRuntimeMode(input?: RuntimeMode | string | null, options: RuntimeDriverOptions = {}): LocalDrivers {
  const mode = resolveRuntimeMode(input);
  switch (mode) {
    case "local":
      return createLocalDrivers();
    case "public-demo": {
      const drivers = createLocalDrivers();
      return {
        ...drivers,
        metadata: new PublicDemoMetadataDriver(drivers.metadata, options.publicDemoSeed ?? {})
      };
    }
    case "private": {
      if (!options.driveId) {
        throw new Error("WinNow private runtime requires a here.now Drive id.");
      }
      return {
        metadata: new HereNowMetadataDriver({ baseUrl: options.metadataBaseUrl }),
        blobs: new HereNowBlobDriver({ driveId: options.driveId, proxyBaseUrl: options.proxyBaseUrl })
      };
    }
  }
}

const PUBLIC_DEMO_UPDATED_AT = "2026-01-01T00:00:00.000Z";
const TOMBSTONE_COLLECTION = "__public_demo_deleted";

class PublicDemoMetadataDriver implements MetadataDriver {
  private readonly overlay: MetadataDriver;

  constructor(overlay: MetadataDriver = new IndexedDbMetadataDriver("winnow-os-public-demo"), private readonly seed: PublicDemoSeed) {
    this.overlay = overlay;
  }

  async list<TValue = unknown>(collection: string, prefix = ""): Promise<Array<MetadataRecord<TValue>>> {
    const [overlayRecords, tombstones] = await Promise.all([
      this.overlay.list<TValue>(collection, prefix),
      this.overlay.list<boolean>(TOMBSTONE_COLLECTION, `${collection}:`)
    ]);
    const hidden = new Set(tombstones.map((record) => record.id.slice(collection.length + 1)));
    const overlayIds = new Set(overlayRecords.map((record) => record.id));
    const seeded = Object.entries(this.seed[collection] ?? {})
      .filter(([id]) => id.startsWith(prefix) && !hidden.has(id) && !overlayIds.has(id))
      .map(([id, value]) => seedRecord<TValue>(collection, id, value as TValue));
    return [...seeded, ...overlayRecords];
  }

  async get<TValue = unknown>(collection: string, id: string): Promise<MetadataRecord<TValue> | null> {
    const overlayRecord = await this.overlay.get<TValue>(collection, id);
    if (overlayRecord) return overlayRecord;
    if (await this.overlay.get(TOMBSTONE_COLLECTION, `${collection}:${id}`)) return null;
    if (!(id in (this.seed[collection] ?? {}))) return null;
    return seedRecord(collection, id, this.seed[collection][id] as TValue);
  }

  async set<TValue = unknown>(collection: string, id: string, value: TValue): Promise<MetadataRecord<TValue>> {
    await this.overlay.delete(TOMBSTONE_COLLECTION, `${collection}:${id}`);
    return this.overlay.set(collection, id, value);
  }

  async delete(collection: string, id: string): Promise<void> {
    await this.overlay.delete(collection, id);
    if (id in (this.seed[collection] ?? {})) {
      await this.overlay.set(TOMBSTONE_COLLECTION, `${collection}:${id}`, true);
    }
  }
}

function seedRecord<TValue>(collection: string, id: string, value: TValue): MetadataRecord<TValue> {
  return {
    collection,
    id,
    value,
    updatedAt: PUBLIC_DEMO_UPDATED_AT,
    version: 1
  };
}
