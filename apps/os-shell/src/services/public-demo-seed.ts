import type { PublicDemoSeed } from "@winnow/storage";
import { createNotepadManifest, NOTEPAD_APP_ID } from "./notepad-manifest";
import { defaultTheme } from "./theme";

export const publicDemoSeed: PublicDemoSeed = {
  registry: {
    [NOTEPAD_APP_ID]: {
      manifest: createNotepadManifest(),
      source: {
        launchMode: "url",
        registeredAt: "2026-01-01T00:00:00.000Z"
      }
    }
  },
  settings: {
    theme: defaultTheme
  },
  sessions: {
    layout: {
      windows: []
    }
  }
};
