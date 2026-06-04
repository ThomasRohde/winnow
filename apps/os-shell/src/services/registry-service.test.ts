import { InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it } from "vitest";
import { createNotepadManifest } from "./notepad-manifest";
import { RegistryService } from "./registry-service";

describe("registry acceptance", () => {
  it("registers Notepad through the local MetadataDriver", async () => {
    const registry = new RegistryService(new InMemoryMetadataDriver());
    await registry.register(createNotepadManifest("http://127.0.0.1:5174/"));
    await expect(registry.get("com.winnow.notepad")).resolves.toMatchObject({
      id: "com.winnow.notepad",
      entry: { url: "http://127.0.0.1:5174/" },
      permissions: ["window:control:self", "fs:documents:read", "fs:documents:write", "dialogs:open-file", "dialogs:save-file"]
    });
  });

  it("updates an existing app id without creating duplicate registry rows", async () => {
    const registry = new RegistryService(new InMemoryMetadataDriver());
    await registry.register(createNotepadManifest("https://old.example.test/"));
    await registry.register(createNotepadManifest("https://new.example.test/"));

    await expect(registry.list()).resolves.toHaveLength(1);
    await expect(registry.get("com.winnow.notepad")).resolves.toMatchObject({
      id: "com.winnow.notepad",
      entry: { url: "https://new.example.test/" }
    });
  });
});
