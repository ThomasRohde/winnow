export type Icons8FluencyIconName =
  | "agent"
  | "app-store"
  | "archive"
  | "calculator"
  | "collection"
  | "dashboard"
  | "dataset"
  | "document"
  | "evidence"
  | "files"
  | "insight"
  | "knowledge-base"
  | "notebook"
  | "notepad"
  | "pipeline"
  | "project"
  | "report"
  | "settings"
  | "source"
  | "tasks"
  | "workflow"
  | "workspace";

export type Icons8FluencySize = 48 | 64 | 96 | 256;

export function icons8FluencyAsset(name: Icons8FluencyIconName, size: Icons8FluencySize = 256): string {
  return `/assets/icons8/fluency/${name}-${size}.png`;
}

export const iconAssets = {
  winnow: "/assets/icons/winnow-os-256.png",
  appStore: icons8FluencyAsset("app-store"),
  calculator: icons8FluencyAsset("calculator"),
  files: icons8FluencyAsset("files"),
  docs: icons8FluencyAsset("document"),
  settings: icons8FluencyAsset("settings"),
  notepad: icons8FluencyAsset("notepad"),
  tasks: icons8FluencyAsset("tasks")
} as const;

export function iconForAppId(appId: string): string {
  switch (appId) {
    case "system.app-store":
      return iconAssets.appStore;
    case "system.file-explorer":
      return iconAssets.files;
    case "system.documentation":
      return iconAssets.docs;
    case "system.settings":
      return iconAssets.settings;
    case "system.task-manager":
      return iconAssets.tasks;
    case "com.winnow.calculator":
      return iconAssets.calculator;
    case "com.winnow.notepad":
      return iconAssets.notepad;
    default:
      return iconAssets.winnow;
  }
}
