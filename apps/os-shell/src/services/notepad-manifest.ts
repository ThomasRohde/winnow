import type { AppManifest } from "@winnow/app-manifest";

export const NOTEPAD_APP_ID = "com.winnow.notepad";

export function createNotepadManifest(entryUrl = import.meta.env.VITE_NOTEPAD_URL ?? "http://127.0.0.1:5174/"): AppManifest {
  const appOrigin = entryUrl.startsWith("http") ? new URL(entryUrl).origin : "";

  return {
    $schema: "https://winnow-os.dev/schemas/app-manifest.v1.json",
    manifestVersion: 1,
    id: NOTEPAD_APP_ID,
    name: "Notepad",
    description: "Simple text editor for WinNow OS.",
    version: "0.1.0",
    publisher: { name: "WinNow" },
    api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
    kind: "iframe-app",
    entry: { url: entryUrl },
    icons: {
      "32": `${appOrigin}/assets/icons/notepad-32.png`,
      "128": `${appOrigin}/assets/icons/notepad-128.png`,
      "256": `${appOrigin}/assets/icons/notepad-256.png`
    },
    window: {
      defaultTitle: "Notepad",
      defaultWidth: 720,
      defaultHeight: 520,
      minWidth: 360,
      minHeight: 240,
      resizable: true
    },
    permissions: ["window:control:self", "fs:documents:read", "fs:documents:write", "dialogs:open-file", "dialogs:save-file"],
    commands: [{ id: "new-file", title: "New text file", shortcut: "Ctrl+N" }],
    fileAssociations: [{ extensions: ["txt", "md", "log"], mimeTypes: ["text/plain", "text/markdown"] }],
    capabilities: { network: "none", background: false }
  };
}
