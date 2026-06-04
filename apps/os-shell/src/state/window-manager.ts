import type { AppManifest } from "@winnow/app-manifest";
import type { LaunchContext } from "@winnow/os-api";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WindowLifecycle = "mounting" | "handshaking" | "ready" | "active" | "suspended" | "unresponsive" | "crashed" | "terminated";
export type SnapPosition = "left" | "right" | "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type SystemAppId = "system.settings" | "system.app-store" | "system.file-explorer" | "system.task-manager" | "system.documentation";

export const systemWindowDefaults: Record<SystemAppId, { title: string; rect: Rect }> = {
  "system.settings": { title: "Settings", rect: { x: 72, y: 56, width: 960, height: 600 } },
  "system.app-store": { title: "App Store", rect: { x: 72, y: 56, width: 1040, height: 600 } },
  "system.file-explorer": { title: "File Explorer", rect: { x: 72, y: 56, width: 1040, height: 600 } },
  "system.task-manager": { title: "Task Manager", rect: { x: 72, y: 56, width: 1120, height: 600 } },
  "system.documentation": { title: "Documentation", rect: { x: 64, y: 48, width: 1180, height: 608 } }
};

export interface WindowState {
  id: string;
  appId: string;
  kind: "system-module" | "iframe-app" | "wasm-worker";
  title: string;
  rect: Rect;
  restoreRect?: Rect;
  snap?: SnapPosition;
  zIndex: number;
  focused: boolean;
  lifecycle: WindowLifecycle;
  statusMessage?: string;
  manifest?: AppManifest;
  launchContext?: LaunchContext;
  runtimeEntryUrl?: string;
  runtimeWasmUrl?: string;
}

export type WindowAction =
  | { type: "hydrate"; windows: WindowState[] }
  | { type: "open-settings" }
  | { type: "open-app-store" }
  | { type: "open-file-explorer" }
  | { type: "open-task-manager" }
  | { type: "open-documentation" }
  | { type: "open-app"; manifest: AppManifest; launchContext?: LaunchContext; runtimeEntryUrl?: string; runtimeWasmUrl?: string }
  | { type: "close"; id: string }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "resize"; id: string; width: number; height: number }
  | { type: "maximize"; id: string; rect: Rect }
  | { type: "snap"; id: string; snap: SnapPosition; rect: Rect }
  | { type: "restore"; id: string }
  | { type: "set-title"; id: string; title: string }
  | { type: "set-lifecycle"; id: string; lifecycle: WindowLifecycle; statusMessage?: string }
  | { type: "focus"; id: string };

export function windowManagerReducer(windows: WindowState[], action: WindowAction): WindowState[] {
  switch (action.type) {
    case "hydrate":
      return focusTop(
        action.windows.map((window) =>
          normalizeFixedSizeWindow({
            ...window,
            lifecycle: window.kind === "system-module" ? "active" : "mounting",
            statusMessage: undefined
          })
        )
      );
    case "open-settings":
      return focusTop([
        ...windows,
        createSystemWindow("system.settings", windows)
      ]);
    case "open-app-store":
      return focusTop([
        ...windows,
        createSystemWindow("system.app-store", windows)
      ]);
    case "open-file-explorer":
      return focusTop([
        ...windows,
        createSystemWindow("system.file-explorer", windows)
      ]);
    case "open-task-manager":
      return focusTop([
        ...windows,
        createSystemWindow("system.task-manager", windows)
      ]);
    case "open-documentation":
      return focusTop([
        ...windows,
        createSystemWindow("system.documentation", windows)
      ]);
    case "open-app":
      return focusTop([
        ...windows,
        {
          id: crypto.randomUUID(),
          appId: action.manifest.id,
          kind: action.manifest.kind,
          title: action.manifest.window.defaultTitle,
          rect: {
            x: 132,
            y: 84,
            width: action.manifest.window.defaultWidth,
            height: action.manifest.window.defaultHeight
          },
          zIndex: nextZ(windows),
          focused: true,
          lifecycle: "mounting",
          manifest: action.manifest,
          launchContext: action.launchContext,
          runtimeEntryUrl: action.runtimeEntryUrl,
          runtimeWasmUrl: action.runtimeWasmUrl
        }
      ]);
    case "close":
      return windows.filter((window) => window.id !== action.id);
    case "move":
      return windows.map((window) =>
        window.id === action.id
          ? { ...window, snap: undefined, restoreRect: undefined, rect: { ...window.rect, x: action.x, y: action.y } }
          : window
      );
    case "resize":
      return windows.map((window) =>
        window.id === action.id
          ? canResizeWindow(window)
            ? {
                ...window,
                snap: undefined,
                restoreRect: undefined,
                rect: { ...window.rect, width: Math.max(240, action.width), height: Math.max(180, action.height) }
              }
            : window
          : window
      );
    case "maximize":
      return focusTop(
        windows.map((window) =>
          window.id === action.id && canResizeWindow(window)
            ? { ...window, snap: undefined, rect: action.rect, restoreRect: window.restoreRect ?? window.rect }
            : window
        )
      );
    case "snap":
      return focusTop(
        windows.map((window) =>
          window.id === action.id && canResizeWindow(window)
            ? { ...window, snap: action.snap, rect: action.rect, restoreRect: window.restoreRect ?? window.rect }
            : window
        )
      );
    case "restore":
      return focusTop(
        windows.map((window) =>
          window.id === action.id && window.restoreRect
            ? { ...window, snap: undefined, rect: window.restoreRect, restoreRect: undefined }
            : window
        )
      );
    case "set-title":
      return windows.map((window) => (window.id === action.id ? { ...window, title: action.title } : window));
    case "set-lifecycle":
      return windows.map((window) =>
        window.id === action.id ? { ...window, lifecycle: action.lifecycle, statusMessage: action.statusMessage } : window
      );
    case "focus":
      return focusTop(windows.map((window) => (window.id === action.id ? { ...window, zIndex: nextZ(windows) } : window)));
  }
}

function nextZ(windows: WindowState[]): number {
  return windows.reduce((max, window) => Math.max(max, window.zIndex), 0) + 1;
}

function createSystemWindow(appId: SystemAppId, windows: WindowState[]): WindowState {
  const defaults = systemWindowDefaults[appId];
  return {
    id: crypto.randomUUID(),
    appId,
    kind: "system-module",
    title: defaults.title,
    rect: { ...defaults.rect },
    zIndex: nextZ(windows),
    focused: true,
    lifecycle: "active"
  };
}

function focusTop(windows: WindowState[]): WindowState[] {
  const top = windows.reduce<WindowState | null>((current, window) => (!current || window.zIndex > current.zIndex ? window : current), null);
  return windows.map((window) => ({ ...window, focused: Boolean(top && window.id === top.id) }));
}

export function canResizeWindow(window: Pick<WindowState, "kind" | "manifest">): boolean {
  if (window.kind === "wasm-worker") return false;
  return window.manifest?.window.resizable ?? true;
}

function normalizeFixedSizeWindow(window: WindowState): WindowState {
  if (canResizeWindow(window)) return window;
  return {
    ...window,
    rect: {
      ...window.rect,
      width: window.manifest?.window.defaultWidth ?? window.rect.width,
      height: window.manifest?.window.defaultHeight ?? window.rect.height
    },
    restoreRect: undefined,
    snap: undefined
  };
}
