import { describe, expect, it, vi } from "vitest";
import { createCalculatorManifest } from "./calculator-manifest";
import { createNotepadManifest } from "./notepad-manifest";
import { PackageVerificationError, verifyAppManifestPackage, verifyRegisteredAppLaunch } from "./package-verifier";

describe("package verifier", () => {
  it("allows same-origin manifest entries from a manifest URL", async () => {
    const manifest = createNotepadManifest("https://apps.example.test/notepad/");

    await expect(
      verifyAppManifestPackage(manifest, {
        manifestUrl: "https://apps.example.test/notepad/winnow-manifest.json",
        fetchBytes: unusedFetch
      })
    ).resolves.toBeUndefined();
  });

  it("rejects manifest URL installs whose app entry resolves to another origin", async () => {
    const manifest = createNotepadManifest("https://evil.example.test/notepad/");

    await expect(
      verifyAppManifestPackage(manifest, {
        manifestUrl: "https://apps.example.test/notepad/winnow-manifest.json",
        fetchBytes: unusedFetch
      })
    ).rejects.toThrow(PackageVerificationError);
  });

  it("checks sha256 entry integrity when a manifest declares it", async () => {
    const source = new TextEncoder().encode("<!doctype html><title>trusted</title>");
    const integrity = await sha256Integrity(source);
    const manifest = { ...createNotepadManifest("https://apps.example.test/notepad/"), entry: { url: "https://apps.example.test/notepad/", integrity } };
    const fetchBytes = vi.fn(async () => source);

    await expect(verifyAppManifestPackage(manifest, { fetchBytes })).resolves.toBeUndefined();
    expect(fetchBytes).toHaveBeenCalledWith("https://apps.example.test/notepad/");
  });

  it("rejects mismatched entry integrity", async () => {
    const manifest = {
      ...createCalculatorManifest("https://apps.example.test/calculator/adapter.js"),
      entry: { url: "https://apps.example.test/calculator/adapter.js", integrity: await sha256Integrity(new TextEncoder().encode("expected")) }
    };

    await expect(
      verifyAppManifestPackage(manifest, {
        fetchBytes: async () => new TextEncoder().encode("actual")
      })
    ).rejects.toThrow(/integrity/i);
  });

  it("rejects malformed or non-http launch entry URLs", async () => {
    const manifest = createNotepadManifest("javascript:alert(1)");

    await expect(verifyRegisteredAppLaunch(manifest, { fetchBytes: unusedFetch })).rejects.toThrow(/HTTP/);
  });

  it("rejects revoked app ids and package hashes before launch", async () => {
    const manifest = createNotepadManifest("https://apps.example.test/notepad/");

    await expect(
      verifyRegisteredAppLaunch(manifest, {
        source: { launchMode: "url", packageHash: "sha256-revoked" },
        trustPolicy: {
          trustedOrigins: [],
          revokedAppIds: [manifest.id],
          revokedPackageHashes: []
        }
      })
    ).rejects.toThrow(/revoked/i);

    await expect(
      verifyRegisteredAppLaunch(manifest, {
        source: { launchMode: "url", packageHash: "sha256-revoked" },
        trustPolicy: {
          trustedOrigins: [],
          revokedAppIds: [],
          revokedPackageHashes: ["sha256-revoked"]
        }
      })
    ).rejects.toThrow(/revoked/i);
  });

  it("requires trusted origins for URL app installs when a trust policy is supplied", async () => {
    const manifest = createNotepadManifest("https://apps.example.test/notepad/");

    await expect(
      verifyAppManifestPackage(manifest, {
        manifestUrl: "https://apps.example.test/notepad/winnow-manifest.json",
        trustPolicy: {
          trustedOrigins: ["https://trusted.example.test"],
          revokedAppIds: [],
          revokedPackageHashes: []
        }
      })
    ).rejects.toThrow(/trusted origin/i);
  });
});

async function unusedFetch(): Promise<Uint8Array> {
  throw new Error("fetchBytes should not be called");
}

async function sha256Integrity(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return `sha256-${Buffer.from(digest).toString("base64")}`;
}
