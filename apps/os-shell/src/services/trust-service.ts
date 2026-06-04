import type { MetadataDriver } from "@winnow/storage";
import type { PackageTrustPolicy } from "./package-verifier";

const COLLECTION = "kv";
const TRUST_ID = "trust-policy";

const DEFAULT_POLICY: PackageTrustPolicy = {
  trustedOrigins: [],
  revokedAppIds: [],
  revokedPackageHashes: []
};

export class TrustService {
  constructor(private readonly metadata: MetadataDriver) {}

  async loadPolicy(): Promise<PackageTrustPolicy> {
    const record = await this.metadata.get<Partial<PackageTrustPolicy>>(COLLECTION, TRUST_ID);
    return normalizePolicy(record?.value);
  }

  async savePolicy(policy: PackageTrustPolicy): Promise<void> {
    await this.metadata.set(COLLECTION, TRUST_ID, normalizePolicy(policy));
  }

  async trustOrigin(origin: string): Promise<void> {
    const policy = await this.loadPolicy();
    if (!policy.trustedOrigins.includes(origin)) policy.trustedOrigins.push(origin);
    await this.savePolicy(policy);
  }

  async revokeAppId(appId: string): Promise<void> {
    const policy = await this.loadPolicy();
    if (!policy.revokedAppIds.includes(appId)) policy.revokedAppIds.push(appId);
    await this.savePolicy(policy);
  }

  async revokePackageHash(packageHash: string): Promise<void> {
    const policy = await this.loadPolicy();
    if (!policy.revokedPackageHashes.includes(packageHash)) policy.revokedPackageHashes.push(packageHash);
    await this.savePolicy(policy);
  }
}

function normalizePolicy(policy: Partial<PackageTrustPolicy> | undefined): PackageTrustPolicy {
  return {
    trustedOrigins: uniqueStrings(policy?.trustedOrigins),
    revokedAppIds: uniqueStrings(policy?.revokedAppIds),
    revokedPackageHashes: uniqueStrings(policy?.revokedPackageHashes)
  };
}

function uniqueStrings(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.length > 0))];
}
