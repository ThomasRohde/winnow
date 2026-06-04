import type { MetadataDriver } from "@winnow/storage";
import type { WindowState } from "../state/window-manager";

const COLLECTION = "sessions";
const LAYOUT_ID = "layout";

export interface ShellSession {
  windows: WindowState[];
}

export class SessionService {
  constructor(private readonly metadata: MetadataDriver) {}

  async load(): Promise<ShellSession> {
    const record = await this.metadata.get<ShellSession>(COLLECTION, LAYOUT_ID);
    return cleanSession(record?.value ?? { windows: [] });
  }

  async save(session: ShellSession): Promise<void> {
    await this.metadata.set(COLLECTION, LAYOUT_ID, cleanSession(session));
  }
}

export function cleanSession(session: ShellSession): ShellSession {
  const systemWindows = new Map<string, WindowState>();
  const appWindows: WindowState[] = [];

  for (const window of session.windows) {
    if (!isRestorableWindow(window)) continue;
    const sanitized = stripRuntimeLaunchUrls(window);
    if (sanitized.kind === "system-module") {
      const existing = systemWindows.get(sanitized.appId);
      if (!existing || sanitized.zIndex >= existing.zIndex) systemWindows.set(sanitized.appId, sanitized);
    } else {
      appWindows.push(sanitized);
    }
  }

  return {
    windows: [...systemWindows.values(), ...appWindows]
  };
}

function isRestorableWindow(window: WindowState): boolean {
  if (window.kind === "system-module") return window.appId.startsWith("system.");
  if (!window.manifest || window.manifest.id !== window.appId || window.manifest.kind !== window.kind) return false;
  return !window.manifest.entry.url.startsWith("Apps:/");
}

function stripRuntimeLaunchUrls(window: WindowState): WindowState {
  const { runtimeEntryUrl, runtimeWasmUrl, ...rest } = window as WindowState & {
    runtimeEntryUrl?: string;
    runtimeWasmUrl?: string;
  };
  void runtimeEntryUrl;
  void runtimeWasmUrl;
  return rest;
}
