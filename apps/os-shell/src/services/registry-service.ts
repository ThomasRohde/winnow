import { parseAppManifest, type AppManifest } from "@winnow/app-manifest";
import type { MetadataDriver } from "@winnow/storage";

const COLLECTION = "registry";

export interface RegistrySource {
  launchMode?: "url" | "drive-package";
  manifestUrl?: string;
  manifestSha256?: string;
  entryOrigin?: string;
  driveManifestPath?: string;
  packageRoot?: string;
  entryPath?: string;
  packageHash?: string;
  registeredAt: string;
}

export interface RegistryRegistration {
  manifest: AppManifest;
  source?: RegistrySource;
}

export class RegistryService {
  constructor(private readonly metadata: MetadataDriver) {}

  async register(manifest: AppManifest, source?: Omit<RegistrySource, "registeredAt">): Promise<AppManifest> {
    const parsed = parseAppManifest(manifest);
    await this.metadata.set(COLLECTION, parsed.id, {
      manifest: parsed,
      source: source ? { ...source, registeredAt: new Date().toISOString() } : undefined
    });
    return parsed;
  }

  async get(appId: string): Promise<AppManifest | null> {
    return (await this.getRegistration(appId))?.manifest ?? null;
  }

  async getRegistration(appId: string): Promise<RegistryRegistration | null> {
    const record = await this.metadata.get<unknown>(COLLECTION, appId);
    return record ? unwrapRegistryValue(record.value) : null;
  }

  async list(): Promise<AppManifest[]> {
    return (await this.metadata.list<unknown>(COLLECTION)).map((record) => unwrapRegistryValue(record.value).manifest);
  }
}

function unwrapRegistryValue(value: unknown): RegistryRegistration {
  const candidate = value as { manifest?: unknown; source?: RegistrySource };
  if (candidate && typeof candidate === "object" && candidate.manifest) {
    return {
      manifest: parseAppManifest(candidate.manifest),
      source: candidate.source
    };
  }
  return { manifest: parseAppManifest(value) };
}
