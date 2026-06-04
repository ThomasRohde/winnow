import { describe, expect, it } from "vitest";
import { HereNowBlobDriver } from "./here-now-blob";
import { HereNowMetadataDriver } from "./here-now-metadata";
import { createDriversForRuntimeMode, resolveRuntimeMode } from "./runtime-mode";

describe("runtime mode driver selection", () => {
  it("defaults to local drivers", () => {
    expect(resolveRuntimeMode()).toBe("local");
    const drivers = createDriversForRuntimeMode();
    expect(drivers.metadata.get).toEqual(expect.any(Function));
    expect(drivers.blobs.read).toEqual(expect.any(Function));
  });

  it("creates private here.now drivers only when configured", () => {
    expect(resolveRuntimeMode("private")).toBe("private");
    const drivers = createDriversForRuntimeMode("private", { driveId: "drv_test" });
    expect(drivers.metadata).toBeInstanceOf(HereNowMetadataDriver);
    expect(drivers.blobs).toBeInstanceOf(HereNowBlobDriver);
  });

  it("creates public-demo drivers with a read-only seed and local mutation overlay", async () => {
    expect(resolveRuntimeMode("public-demo")).toBe("public-demo");
    const drivers = createDriversForRuntimeMode("public-demo", {
      publicDemoSeed: {
        settings: {
          theme: { mode: "dark" }
        }
      }
    });

    await expect(drivers.metadata.get("settings", "theme")).resolves.toMatchObject({
      collection: "settings",
      id: "theme",
      value: { mode: "dark" },
      version: 1
    });

    await drivers.metadata.set("settings", "theme", { mode: "light" });
    await expect(drivers.metadata.get("settings", "theme")).resolves.toMatchObject({
      value: { mode: "light" },
      version: 1
    });
  });

  it("fails closed for unsupported or incomplete runtime modes", () => {
    expect(() => resolveRuntimeMode("here-now")).toThrow(/Unsupported WinNow runtimeMode/);
    expect(() => createDriversForRuntimeMode("private")).toThrow(/Drive id/);
  });
});
