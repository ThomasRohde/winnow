import { describe, expect, it } from "vitest";
import { createNotepadManifest } from "./notepad-manifest";
import { DrivePackageRegistrationError, loadDrivePackageFromVfs } from "./drive-package";

describe("Drive package registration", () => {
  it("validates and hashes a package manifest and entry from Apps VFS", async () => {
    const entry = new TextEncoder().encode("<!doctype html><title>Drive app</title>");
    const manifest = {
      ...createNotepadManifest("index.html"),
      id: "com.example.drive-notepad",
      entry: { url: "index.html", integrity: await sha256Integrity(entry) }
    };
    const manifestJson = JSON.stringify(manifest);

    const candidate = await loadDrivePackageFromVfs("Apps:/com.example.drive-notepad/1/winnow-manifest.json", {
      readText: async () => manifestJson,
      readBytes: async (uri) => {
        expect(uri).toBe("Apps:/com.example.drive-notepad/1/index.html");
        return entry;
      }
    });

    expect(candidate.manifest.entry.url).toBe("Apps:/com.example.drive-notepad/1/index.html");
    expect(candidate.source).toMatchObject({
      launchMode: "drive-package",
      driveManifestPath: "Apps:/com.example.drive-notepad/1/winnow-manifest.json",
      packageRoot: "Apps:/com.example.drive-notepad/1",
      entryPath: "Apps:/com.example.drive-notepad/1/index.html"
    });
    expect(candidate.source.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate.source.packageHash).toMatch(/^sha256-/);
  });

  it("rejects package entries that escape the package root", async () => {
    const manifest = {
      ...createNotepadManifest("../outside.html"),
      id: "com.example.drive-notepad",
      entry: { url: "../outside.html" }
    };

    await expect(
      loadDrivePackageFromVfs("Apps:/com.example.drive-notepad/1/winnow-manifest.json", {
        readText: async () => JSON.stringify(manifest),
        readBytes: async () => new Uint8Array()
      })
    ).rejects.toThrow(DrivePackageRegistrationError);
  });
});

async function sha256Integrity(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  return `sha256-${Buffer.from(digest).toString("base64")}`;
}
