import { parseAppManifest, type AppManifest } from "@winnow/app-manifest";
import { API_VERSION } from "@winnow/os-api";

export class PackageVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackageVerificationError";
  }
}

export interface PackageVerificationOptions {
  manifestUrl?: string;
  fetchBytes?: (url: string) => Promise<Uint8Array>;
  source?: PackageVerificationSource;
  trustPolicy?: PackageTrustPolicy;
}

export interface PackageVerificationSource {
  launchMode?: "url" | "drive-package";
  entryOrigin?: string;
  packageHash?: string;
}

export interface PackageTrustPolicy {
  trustedOrigins: string[];
  revokedAppIds: string[];
  revokedPackageHashes: string[];
}

export async function verifyAppManifestPackage(manifest: AppManifest, options: PackageVerificationOptions = {}): Promise<void> {
  const parsed = parseAppManifest(manifest);
  verifyApiCompatibility(parsed);
  const entryUrl = resolveHttpUrl(parsed.entry.url);
  enforceTrustPolicy(parsed, entryUrl, options);

  if (options.manifestUrl) {
    const manifestUrl = resolveHttpUrl(options.manifestUrl);
    if (entryUrl.origin !== manifestUrl.origin) {
      throw new PackageVerificationError("Manifest entry origin must match the manifest URL origin.");
    }
  }

  if (parsed.entry.integrity) {
    await verifySha256Integrity(entryUrl.toString(), parsed.entry.integrity, options.fetchBytes ?? fetchUrlBytes);
  }
}

export async function verifyRegisteredAppLaunch(manifest: AppManifest, options: PackageVerificationOptions = {}): Promise<void> {
  const parsed = parseAppManifest(manifest);
  verifyApiCompatibility(parsed);
  enforceRevocations(parsed, options);
  if (options.source?.launchMode === "drive-package") {
    return;
  }
  const entryUrl = resolveHttpUrl(parsed.entry.url);
  enforceTrustPolicy(parsed, entryUrl, options);
  if (parsed.entry.integrity) {
    await verifySha256Integrity(entryUrl.toString(), parsed.entry.integrity, options.fetchBytes ?? fetchUrlBytes);
  }
}

function verifyApiCompatibility(manifest: AppManifest): void {
  const currentMajor = majorVersion(API_VERSION);
  const minMajor = majorVersion(manifest.api.minVersion);
  if (minMajor > currentMajor) {
    throw new PackageVerificationError(`App requires unsupported OS API ${manifest.api.minVersion}.`);
  }
}

function resolveHttpUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input, globalThis.location?.href ?? "https://winnow.invalid/");
  } catch {
    throw new PackageVerificationError("App entry URL must be a valid HTTP(S) URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PackageVerificationError("App entry URL must use HTTP or HTTPS.");
  }
  return url;
}

function enforceTrustPolicy(manifest: AppManifest, entryUrl: URL, options: PackageVerificationOptions): void {
  enforceRevocations(manifest, options);
  const trustedOrigins = options.trustPolicy?.trustedOrigins ?? [];
  if (trustedOrigins.length === 0 || options.source?.launchMode === "drive-package") return;
  if (!trustedOrigins.includes(entryUrl.origin)) {
    throw new PackageVerificationError(`App entry origin ${entryUrl.origin} is not in the trusted origin allowlist.`);
  }
}

function enforceRevocations(manifest: AppManifest, options: PackageVerificationOptions): void {
  const policy = options.trustPolicy;
  if (!policy) return;
  if (policy.revokedAppIds.includes(manifest.id)) {
    throw new PackageVerificationError(`App ${manifest.id} is revoked.`);
  }
  const packageHash = options.source?.packageHash;
  if (packageHash && policy.revokedPackageHashes.includes(packageHash)) {
    throw new PackageVerificationError(`App package ${packageHash} is revoked.`);
  }
}

async function verifySha256Integrity(url: string, integrity: string, fetchBytes: (url: string) => Promise<Uint8Array>): Promise<void> {
  const match = /^sha256-([A-Za-z0-9+/]+={0,2})$/.exec(integrity);
  if (!match) {
    throw new PackageVerificationError("Entry integrity must use sha256-base64 format.");
  }

  const bytes = await fetchBytes(url);
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  const actual = bytesToBase64(new Uint8Array(digest));
  if (actual !== match[1]) {
    throw new PackageVerificationError("Entry integrity check failed.");
  }
}

async function fetchUrlBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new PackageVerificationError(`Entry integrity fetch failed with HTTP ${response.status}.`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function majorVersion(version: string): number {
  const major = Number(version.split(".")[0]);
  return Number.isFinite(major) ? major : Number.POSITIVE_INFINITY;
}
