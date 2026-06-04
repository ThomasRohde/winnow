import { InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it, vi } from "vitest";
import { createNotepadManifest } from "./notepad-manifest";
import { RegistryService } from "./registry-service";
import { loadManifestFromUrl, type ManifestFetchResponse } from "./manifest-url";

describe("manifest URL registration", () => {
  it("loads, validates, and persists a manifest from an HTTP URL", async () => {
    const manifest = createNotepadManifest("http://127.0.0.1:5274/");
    const fetchManifest = vi.fn(async () => jsonResponse(manifest));
    const registry = new RegistryService(new InMemoryMetadataDriver());

    const loaded = await loadManifestFromUrl("http://127.0.0.1:5274/winnow-manifest.json", fetchManifest);
    await registry.register(loaded);

    expect(fetchManifest).toHaveBeenCalledWith("http://127.0.0.1:5274/winnow-manifest.json", {
      headers: { accept: "application/json" }
    });
    await expect(registry.get("com.winnow.notepad")).resolves.toMatchObject({
      id: "com.winnow.notepad",
      entry: { url: "http://127.0.0.1:5274/" }
    });
  });

  it("resolves relative app entry URLs against the manifest URL", async () => {
    const manifest = createNotepadManifest("./");
    const fetchManifest = vi.fn(async () => jsonResponse(manifest));

    const loaded = await loadManifestFromUrl("https://apps.example.test/notepad/winnow-manifest.json", fetchManifest);

    expect(loaded.entry.url).toBe("https://apps.example.test/notepad/");
  });

  it("rejects non-HTTP URLs before fetching", async () => {
    const fetchManifest = vi.fn();
    await expect(loadManifestFromUrl("file:///tmp/app.json", fetchManifest)).rejects.toThrow(/HTTP or HTTPS/);
    expect(fetchManifest).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON responses", async () => {
    const fetchManifest = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("bad json");
      }
    }));
    await expect(loadManifestFromUrl("https://example.test/app.json", fetchManifest)).rejects.toThrow(/not valid JSON/);
  });

  it("rejects invalid manifests", async () => {
    const fetchManifest = vi.fn(async () => jsonResponse({ manifestVersion: 1, id: "bad" }));
    await expect(loadManifestFromUrl("https://example.test/app.json", fetchManifest)).rejects.toThrow(/failed validation/);
  });

  it("rejects manifests with non-HTTP app entry URLs", async () => {
    const manifest = createNotepadManifest("javascript:alert(1)");
    const fetchManifest = vi.fn(async () => jsonResponse(manifest));

    await expect(loadManifestFromUrl("https://example.test/app.json", fetchManifest)).rejects.toThrow(/failed validation/);
  });
});

function jsonResponse(payload: unknown): ManifestFetchResponse {
  return {
    ok: true,
    status: 200,
    json: async () => payload
  };
}
