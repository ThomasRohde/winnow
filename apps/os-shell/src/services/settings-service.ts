import type { MetadataDriver } from "@winnow/storage";
import type { ThemeTokens } from "@winnow/os-api";
import { defaultTheme } from "./theme";

const COLLECTION = "settings";
const THEME_ID = "theme";

export class SettingsService {
  constructor(private readonly metadata: MetadataDriver) {}

  async loadTheme(): Promise<ThemeTokens> {
    const record = await this.metadata.get<ThemeTokens>(COLLECTION, THEME_ID);
    return record?.value ?? defaultTheme;
  }

  async saveTheme(theme: ThemeTokens): Promise<void> {
    await this.metadata.set(COLLECTION, THEME_ID, theme);
  }
}
