import type { AppManifest } from "@winnow/app-manifest";

export type ShellSearchResult =
  | { kind: "system"; id: string; title: string; subtitle: string }
  | { kind: "app"; id: string; title: string; subtitle: string; manifest: AppManifest };

const systemResults: Array<Extract<ShellSearchResult, { kind: "system" }>> = [
  { kind: "system", id: "system.settings", title: "Settings", subtitle: "Personalization and developer entrypoints" },
  { kind: "system", id: "system.app-store", title: "App Store", subtitle: "Register and update WinNow apps" },
  { kind: "system", id: "system.file-explorer", title: "Files", subtitle: "Browse Desktop, Documents, and AppData" },
  { kind: "system", id: "system.task-manager", title: "Task Manager", subtitle: "Inspect, switch, restore, and end windows" },
  { kind: "system", id: "system.documentation", title: "Documentation", subtitle: "WinNow developer docs and OS API reference" }
];

export function searchShell(query: string, apps: AppManifest[]): ShellSearchResult[] {
  const normalizedQuery = normalize(query);
  const appResults = apps.map<ShellSearchResult>((manifest) => ({
    kind: "app",
    id: manifest.id,
    title: manifest.name,
    subtitle: manifest.description,
    manifest
  }));
  const allResults = [...systemResults, ...appResults];

  if (!normalizedQuery) {
    return allResults.slice(0, 8);
  }

  return allResults
    .map((result) => ({ result, score: scoreResult(normalizedQuery, result) }))
    .filter((ranked) => ranked.score > 0)
    .sort((a, b) => b.score - a.score || a.result.title.localeCompare(b.result.title))
    .map((ranked) => ranked.result);
}

function scoreResult(query: string, result: ShellSearchResult): number {
  const haystack = normalize(`${result.title} ${result.subtitle} ${result.id}`);
  if (normalize(result.title) === query) return 100;
  if (normalize(result.title).startsWith(query)) return 80;
  if (haystack.includes(query)) return 40;
  return 0;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}
