import { InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it } from "vitest";
import { createNotepadManifest } from "./notepad-manifest";
import { SessionService } from "./session-service";

describe("session restore acceptance", () => {
  it("restores window layout from the local sessions record", async () => {
    const metadata = new InMemoryMetadataDriver();
    const service = new SessionService(metadata);
    await service.save({
      windows: [
        {
          id: "settings-1",
          appId: "system.settings",
          kind: "system-module",
          title: "Settings",
          rect: { x: 50, y: 60, width: 700, height: 500 },
          zIndex: 1,
          focused: true,
          lifecycle: "active"
        }
      ]
    });

    await expect(new SessionService(metadata).load()).resolves.toMatchObject({
      windows: [{ id: "settings-1", rect: { x: 50, y: 60, width: 700, height: 500 } }]
    });
  });

  it("deduplicates stale system windows and drops unrecoverable app windows during restore", async () => {
    const metadata = new InMemoryMetadataDriver();
    const service = new SessionService(metadata);
    const notepad = createNotepadManifest("https://apps.example.test/notepad/");

    await service.save({
      windows: [
        {
          id: "settings-old",
          appId: "system.settings",
          kind: "system-module",
          title: "Settings",
          rect: { x: 40, y: 50, width: 600, height: 420 },
          zIndex: 1,
          focused: false,
          lifecycle: "active"
        },
        {
          id: "settings-new",
          appId: "system.settings",
          kind: "system-module",
          title: "Settings",
          rect: { x: 80, y: 90, width: 680, height: 480 },
          zIndex: 9,
          focused: true,
          lifecycle: "active"
        },
        {
          id: "stale-app",
          appId: "com.example.missing",
          kind: "iframe-app",
          title: "Missing",
          rect: { x: 10, y: 10, width: 400, height: 300 },
          zIndex: 4,
          focused: false,
          lifecycle: "active"
        },
        {
          id: "valid-app",
          appId: notepad.id,
          kind: "iframe-app",
          title: "Notepad",
          rect: { x: 120, y: 110, width: 720, height: 520 },
          zIndex: 5,
          focused: false,
          lifecycle: "active",
          manifest: notepad
        }
      ]
    });

    await expect(new SessionService(metadata).load()).resolves.toMatchObject({
      windows: [
        { id: "settings-new", appId: "system.settings", zIndex: 9 },
        { id: "valid-app", appId: notepad.id, manifest: { id: notepad.id } }
      ]
    });
  });
});
