import { parseAppManifest, type AppManifest } from "@winnow/app-manifest";
import { verifyAppManifestPackage } from "./package-verifier";

export class ManifestUrlRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManifestUrlRegistrationError";
  }
}

export interface ManifestFetchResponse {
  ok: boolean;
  status: number;
  text?(): Promise<string>;
  json(): Promise<unknown>;
}

export type ManifestFetch = (url: string, init?: { headers: { accept: string } }) => Promise<ManifestFetchResponse>;

export interface ManifestRegistrationCandidate {
  manifest: AppManifest;
  manifestUrl: string;
  manifestSha256: string;
}

export async function loadManifestFromUrl(
  inputUrl: string,
  fetchManifest: ManifestFetch = fetch
): Promise<AppManifest> {
  return (await loadManifestPackageFromUrl(inputUrl, fetchManifest)).manifest;
}

export async function loadManifestPackageFromUrl(
  inputUrl: string,
  fetchManifest: ManifestFetch = fetch
): Promise<ManifestRegistrationCandidate> {
  const url = parseManifestUrl(inputUrl);
  let response: ManifestFetchResponse;
  try {
    response = await fetchManifest(url.toString(), {
      headers: { accept: "application/json" }
    });
  } catch {
    throw new ManifestUrlRegistrationError("Could not fetch manifest URL.");
  }
  if (!response.ok) {
    throw new ManifestUrlRegistrationError(`Manifest fetch failed with HTTP ${response.status}.`);
  }

  let payload: unknown;
  let rawText = "";
  try {
    if (response.text) {
      rawText = await response.text();
      payload = JSON.parse(rawText);
    } else {
      payload = await response.json();
      rawText = JSON.stringify(payload);
    }
  } catch {
    throw new ManifestUrlRegistrationError("Manifest response was not valid JSON.");
  }

  try {
    const manifest = parseAppManifest(payload);
    const resolved = {
      ...manifest,
      entry: {
        ...manifest.entry,
        url: resolveEntryUrl(manifest.entry.url, url)
      }
    };
    await verifyAppManifestPackage(resolved, { manifestUrl: url.toString() });
    return {
      manifest: resolved,
      manifestUrl: url.toString(),
      manifestSha256: await sha256Hex(new TextEncoder().encode(rawText))
    };
  } catch {
    throw new ManifestUrlRegistrationError("Manifest failed validation.");
  }
}

function parseManifestUrl(inputUrl: string): URL {
  let url: URL;
  try {
    url = new URL(inputUrl.trim());
  } catch {
    throw new ManifestUrlRegistrationError("Manifest URL must be an absolute HTTP(S) URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ManifestUrlRegistrationError("Manifest URL must use HTTP or HTTPS.");
  }
  return url;
}

function resolveEntryUrl(entryUrl: string, manifestUrl: URL): string {
  try {
    const url = new URL(entryUrl, manifestUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("unsupported protocol");
    }
    return url.toString();
  } catch {
    throw new ManifestUrlRegistrationError("Manifest failed validation.");
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
