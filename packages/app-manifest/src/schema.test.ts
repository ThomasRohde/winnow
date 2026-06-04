import { describe, expect, it } from "vitest";
import { parseAppManifest } from "./schema";

describe("app manifest schema", () => {
  it("accepts a minimal iframe app manifest", () => {
    expect(
      parseAppManifest({
        manifestVersion: 1,
        id: "com.winnow.notepad",
        name: "Notepad",
        description: "Text editor.",
        version: "0.1.0",
        publisher: { name: "WinNow" },
        api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
        kind: "iframe-app",
        entry: { url: "http://127.0.0.1:5174/" },
        window: {
          defaultTitle: "Notepad",
          defaultWidth: 720,
          defaultHeight: 520,
          minWidth: 360,
          minHeight: 240,
          resizable: true
        },
        permissions: ["window:control:self"],
        capabilities: { network: "none", background: false }
      })
    ).toMatchObject({ id: "com.winnow.notepad" });
  });

  it("rejects unknown permissions at runtime", () => {
    expect(() =>
      parseAppManifest({
        manifestVersion: 1,
        id: "com.winnow.bad",
        name: "Bad",
        description: "Bad.",
        version: "0.1.0",
        publisher: { name: "WinNow" },
        api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
        kind: "iframe-app",
        entry: { url: "./entry.html" },
        window: {
          defaultTitle: "Bad",
          defaultWidth: 400,
          defaultHeight: 300,
          minWidth: 240,
          minHeight: 180,
          resizable: true
        },
        permissions: ["fs:everything"],
        capabilities: { network: "none", background: false }
      })
    ).toThrow();
  });

  it("accepts a wasm-worker Calculator manifest", () => {
    expect(
      parseAppManifest({
        manifestVersion: 1,
        id: "com.winnow.calculator",
        name: "Calculator",
        description: "WASM calculator.",
        version: "0.1.0",
        publisher: { name: "WinNow" },
        api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
        kind: "wasm-worker",
        entry: { url: "http://127.0.0.1:5276/adapter.js" },
        window: {
          defaultTitle: "Calculator",
          defaultWidth: 360,
          defaultHeight: 520,
          minWidth: 320,
          minHeight: 420,
          resizable: false
        },
        permissions: ["window:control:self"],
        capabilities: { network: "none", background: false }
      })
    ).toMatchObject({ id: "com.winnow.calculator", kind: "wasm-worker" });
  });

  it("rejects malformed wasm-worker entries", () => {
    expect(() =>
      parseAppManifest({
        manifestVersion: 1,
        id: "com.winnow.calculator",
        name: "Calculator",
        description: "WASM calculator.",
        version: "0.1.0",
        publisher: { name: "WinNow" },
        api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
        kind: "wasm-worker",
        entry: { url: "" },
        window: {
          defaultTitle: "Calculator",
          defaultWidth: 360,
          defaultHeight: 520,
          minWidth: 320,
          minHeight: 420,
          resizable: false
        },
        permissions: ["window:control:self"],
        capabilities: { network: "none", background: false }
      })
    ).toThrow();
  });
});
