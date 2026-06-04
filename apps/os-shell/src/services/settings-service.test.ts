import { darkTheme } from "./theme";
import { describe, expect, it } from "vitest";
import { InMemoryMetadataDriver } from "@winnow/storage";
import { SettingsService } from "./settings-service";

describe("Settings persistence acceptance", () => {
  it("persists the selected theme through the local MetadataDriver", async () => {
    const metadata = new InMemoryMetadataDriver();
    await new SettingsService(metadata).saveTheme(darkTheme);
    await expect(new SettingsService(metadata).loadTheme()).resolves.toMatchObject({ mode: "dark" });
  });
});
