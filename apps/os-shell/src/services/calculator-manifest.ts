import type { AppManifest } from "@winnow/app-manifest";

export const CALCULATOR_APP_ID = "com.winnow.calculator";
export const CALCULATOR_APP_VERSION = "0.2.3";

export function createCalculatorManifest(entryUrl = import.meta.env.VITE_CALCULATOR_ENTRY_URL ?? "https://calculator.example.invalid/adapter.js"): AppManifest {
  return {
    $schema: "https://winnow-os.dev/schemas/app-manifest.v1.json",
    manifestVersion: 1,
    id: CALCULATOR_APP_ID,
    name: "Calculator",
    description: "Independent Go/WASM scientific and graphing calculator for WinNow OS.",
    version: CALCULATOR_APP_VERSION,
    publisher: { name: "WinNow" },
    api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
    kind: "wasm-worker",
    entry: { url: entryUrl },
    icons: {
      "32": "/assets/icons/calculator-32.png",
      "128": "/assets/icons/calculator-128.png",
      "256": "/assets/icons/calculator-256.png"
    },
    window: {
      defaultTitle: "Calculator",
      defaultWidth: 520,
      defaultHeight: 680,
      minWidth: 420,
      minHeight: 560,
      resizable: false
    },
    permissions: ["window:control:self"],
    capabilities: { network: "none", background: false }
  };
}
