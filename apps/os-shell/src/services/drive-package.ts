import { parseAppManifest, type AppManifest } from "@winnow/app-manifest";
import { normalizeVfsUri } from "@winnow/security";
import type { RegistrySource } from "./registry-service";

export class DrivePackageRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DrivePackageRegistrationError";
  }
}

export interface DrivePackageIo {
  readText(uri: string): Promise<string>;
  readBytes(uri: string): Promise<Uint8Array>;
}

export interface DrivePackageRegistrationCandidate {
  manifest: AppManifest;
  source: Omit<RegistrySource, "registeredAt">;
}

export async function loadDrivePackageFromVfs(manifestUri: string, io: DrivePackageIo): Promise<DrivePackageRegistrationCandidate> {
  const normalizedManifest = normalizePackageUri(manifestUri);
  if (normalizedManifest.scheme !== "Apps") {
    throw new DrivePackageRegistrationError("Drive packages must be installed from Apps:/.");
  }

  const packageRoot = parentUri(manifestUri);
  const rawManifest = await readManifestText(manifestUri, io);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawManifest);
  } catch {
    throw new DrivePackageRegistrationError("Drive package manifest was not valid JSON.");
  }

  let manifest: AppManifest;
  try {
    const parsed = parseAppManifest(parsedJson);
    const entryPath = resolvePackageEntryUri(packageRoot, parsed.entry.url);
    const normalizedEntry = normalizePackageUri(entryPath);
    if (!normalizedEntry.drivePath.startsWith(`${normalizePackageUri(packageRoot).drivePath}/`)) {
      throw new DrivePackageRegistrationError("Drive package entry escaped the package root.");
    }
    if (!normalizedEntry.relPath.startsWith(`${parsed.id}/`)) {
      throw new DrivePackageRegistrationError("Drive package path must live under Apps:/<appId>/.");
    }
    manifest = {
      ...parsed,
      entry: {
        ...parsed.entry,
        url: entryPath
      }
    };
  } catch (error) {
    if (error instanceof DrivePackageRegistrationError) throw error;
    throw new DrivePackageRegistrationError("Drive package manifest failed validation.");
  }

  const entryBytes = await readEntryBytes(manifest.entry.url, io);
  if (manifest.entry.integrity) {
    await assertIntegrity(manifest.entry.integrity, entryBytes);
  }

  return {
    manifest,
    source: {
      launchMode: "drive-package",
      driveManifestPath: manifestUri,
      packageRoot,
      entryPath: manifest.entry.url,
      manifestSha256: await sha256Hex(new TextEncoder().encode(rawManifest)),
      packageHash: await sha256Integrity(entryBytes)
    }
  };
}

async function readManifestText(uri: string, io: DrivePackageIo): Promise<string> {
  try {
    return await io.readText(uri);
  } catch {
    throw new DrivePackageRegistrationError("Could not read Drive package manifest.");
  }
}

async function readEntryBytes(uri: string, io: DrivePackageIo): Promise<Uint8Array> {
  try {
    return await io.readBytes(uri);
  } catch {
    throw new DrivePackageRegistrationError("Could not read Drive package entry.");
  }
}

function normalizePackageUri(uri: string) {
  try {
    return normalizeVfsUri(uri, { appId: "system", allowCrossApp: true });
  } catch (error) {
    throw new DrivePackageRegistrationError(error instanceof Error ? error.message : "Invalid Drive package path.");
  }
}

function parentUri(uri: string): string {
  const normalized = normalizePackageUri(uri);
  const parts = normalized.relPath.split("/");
  parts.pop();
  if (parts.length < 2) throw new DrivePackageRegistrationError("Drive package manifest must live under Apps:/<appId>/<version>/.");
  return `${normalized.scheme}:/${parts.join("/")}`;
}

function resolvePackageEntryUri(packageRoot: string, entryUrl: string): string {
  if (/^[A-Za-z][A-Za-z0-9]*:\//.test(entryUrl)) {
    normalizePackageUri(entryUrl);
    return entryUrl;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(entryUrl) || entryUrl.startsWith("/")) {
    throw new DrivePackageRegistrationError("Drive package entry must be relative or Apps:/.");
  }
  const segments = entryUrl.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new DrivePackageRegistrationError("Drive package entry cannot contain traversal segments.");
  }
  return `${packageRoot}/${segments.join("/")}`;
}

async function assertIntegrity(integrity: string, bytes: Uint8Array): Promise<void> {
  if (integrity !== (await sha256Integrity(bytes))) {
    throw new DrivePackageRegistrationError("Drive package entry integrity check failed.");
  }
}

async function sha256Integrity(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return `sha256-${bytesToBase64(new Uint8Array(digest))}`;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
