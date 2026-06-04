import { createDriversForRuntimeMode, type BlobDriver, type MetadataDriver } from "@winnow/storage";
import { useCallback, useEffect, useMemo, useReducer, useState, type CSSProperties } from "react";
import { AppFrame } from "./app-host/AppFrame";
import { WorkerAppHost } from "./app-host/WorkerAppHost";
import { AppStoreApp } from "./components/AppStoreApp";
import { ContextMenu, type ContextMenuItem } from "./components/ContextMenu";
import { DocumentationApp } from "./components/DocumentationApp";
import { FileDialog, type FileDialogRequest } from "./components/FileDialog";
import { FileExplorerApp } from "./components/FileExplorerApp";
import { QuickSettingsPanel } from "./components/QuickSettingsPanel";
import { SettingsApp } from "./components/SettingsApp";
import { TaskManagerApp } from "./components/TaskManagerApp";
import { Taskbar } from "./components/Taskbar";
import { WindowFrame } from "./components/WindowFrame";
import { AppIcon, CommandIcon, DomainIcon } from "./components/icons";
import { iconAssets } from "./services/icon-assets";
import { CALCULATOR_APP_ID } from "./services/calculator-manifest";
import { loadDrivePackageFromVfs, type DrivePackageRegistrationCandidate } from "./services/drive-package";
import { loadManifestPackageFromUrl, type ManifestRegistrationCandidate } from "./services/manifest-url";
import { createNotepadManifest, NOTEPAD_APP_ID } from "./services/notepad-manifest";
import { NotificationStore } from "./services/notifications";
import { verifyRegisteredAppLaunch } from "./services/package-verifier";
import { publicDemoSeed } from "./services/public-demo-seed";
import { RegistryService } from "./services/registry-service";
import { RpcDispatcher } from "./services/rpc-dispatcher";
import { searchShell, type ShellSearchResult } from "./services/search";
import { SessionService } from "./services/session-service";
import { SettingsService } from "./services/settings-service";
import { darkTheme, defaultTheme, withAccent, withSystemFont } from "./services/theme";
import { TrustService } from "./services/trust-service";
import { VfsService, type VfsEntry } from "./services/vfs-service";
import {
  canResizeWindow,
  windowManagerReducer,
  type Rect,
  type SnapPosition,
  type WindowLifecycle,
  type WindowState
} from "./state/window-manager";
import type { AppManifest } from "@winnow/app-manifest";
import type { ThemeTokens, VfsFileInfo } from "@winnow/os-api";
import type { FormEvent, MouseEvent as ReactMouseEvent, KeyboardEvent as ReactKeyboardEvent } from "react";

const SESSION_SAVE_DEBOUNCE_MS = 500;

interface Services {
  metadata: MetadataDriver;
  blobs: BlobDriver;
  registry: RegistryService;
  settings: SettingsService;
  sessions: SessionService;
  trust: TrustService;
  notifications: NotificationStore;
  vfs: VfsService;
}

interface PendingFileDialog {
  request: FileDialogRequest;
  resolve(file: VfsFileInfo | null): void;
}

interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

export function App() {
  const [services] = useState<Services>(() => {
    const drivers = createDriversForRuntimeMode(import.meta.env.VITE_WINNOW_RUNTIME_MODE, {
      driveId: import.meta.env.VITE_WINNOW_DRIVE_ID,
      publicDemoSeed
    });
    return {
      ...drivers,
      registry: new RegistryService(drivers.metadata),
      settings: new SettingsService(drivers.metadata),
      sessions: new SessionService(drivers.metadata),
      trust: new TrustService(drivers.metadata),
      notifications: new NotificationStore(),
      vfs: new VfsService(drivers.blobs, { appId: "system", allowCrossApp: true })
    };
  });
  const [theme, setTheme] = useState<ThemeTokens>(defaultTheme);
  const [windows, dispatch] = useReducer(windowManagerReducer, []);
  const [registeredApps, setRegisteredApps] = useState<AppManifest[]>([]);
  const [startOpen, setStartOpen] = useState(false);
  const [startQuery, setStartQuery] = useState("");
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [notificationVersion, setNotificationVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [fileDialog, setFileDialog] = useState<PendingFileDialog | null>(null);
  const [desktopFiles, setDesktopFiles] = useState<VfsEntry[]>([]);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renamingDesktopFile, setRenamingDesktopFile] = useState<VfsEntry | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [pendingDesktopDelete, setPendingDesktopDelete] = useState<VfsEntry | null>(null);

  const notifications = useMemo(() => services.notifications.list(), [notificationVersion, services.notifications]);
  const notificationCount = useMemo(() => services.notifications.unreadCount(), [notificationVersion, services.notifications]);
  const searchResults = useMemo(() => searchShell(startQuery, registeredApps), [registeredApps, startQuery]);

  useEffect(() => {
    let alive = true;
    void Promise.all([services.settings.loadTheme(), services.sessions.load()]).then(
      async ([loadedTheme, loadedSession]) => {
        const apps = await registerBundledApps();
        if (!alive) return;
        const normalizedTheme = withSystemFont(loadedTheme);
        const hydratedWindows = loadedSession.windows.map((window) =>
          window.manifest ? { ...window, manifest: apps.find((app) => app.id === window.manifest?.id) ?? window.manifest } : window
        );
        setTheme(normalizedTheme);
        if (normalizedTheme.fontFamily !== loadedTheme.fontFamily) {
          void services.settings.saveTheme(normalizedTheme);
        }
        dispatch({ type: "hydrate", windows: hydratedWindows });
        setRegisteredApps(apps);
        setLoaded(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [services]);

  useEffect(() => services.notifications.subscribe(() => setNotificationVersion((version) => version + 1)), [services.notifications]);

  const refreshDesktopFiles = useCallback(async () => {
    try {
      setDesktopFiles(await services.vfs.list("Desktop:/"));
    } catch (error) {
      console.warn("Desktop file listing failed", error);
      setDesktopFiles([]);
    }
  }, [services.vfs]);

  useEffect(() => {
    if (!loaded) return;
    void refreshDesktopFiles();
  }, [loaded, refreshDesktopFiles]);

  useEffect(() => {
    if (!loaded) return;
    const handle = window.setTimeout(() => {
      void services.sessions.save({ windows }).catch((error: unknown) => {
        console.warn("Session persistence failed", error);
      });
    }, SESSION_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [loaded, services.sessions, windows]);

  useEffect(() => {
    if (!quickSettingsOpen) return;
    services.notifications.markAllRead();
  }, [quickSettingsOpen, services.notifications]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.code === "Space") {
        event.preventDefault();
        setStartOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const setWindowTitle = useCallback((windowId: string, title: string) => {
    dispatch({ type: "set-title", id: windowId, title });
  }, []);

  const requestOpenFileDialog = useCallback((options: { startUri?: string; extensions?: string[] }) => {
    return new Promise<VfsFileInfo | null>((resolve) => {
      setFileDialog({ request: { kind: "open", ...options }, resolve });
    });
  }, []);

  const requestSaveFileDialog = useCallback((options: { suggestedUri: string; extensions?: string[] }) => {
    return new Promise<VfsFileInfo | null>((resolve) => {
      setFileDialog({ request: { kind: "save", ...options }, resolve });
    });
  }, []);

  const rpcDispatcher = useMemo(
    () =>
      new RpcDispatcher({
        metadata: services.metadata,
        blobs: services.blobs,
        notifications: services.notifications,
        openFileDialog: requestOpenFileDialog,
        saveFileDialog: requestSaveFileDialog,
        setWindowTitle
      }),
    [requestOpenFileDialog, requestSaveFileDialog, services.blobs, services.metadata, services.notifications, setWindowTitle]
  );

  const openSettings = () => {
    dispatch({ type: "open-settings" });
    setStartOpen(false);
    setStartQuery("");
  };

  const openAppStore = () => {
    dispatch({ type: "open-app-store" });
    setStartOpen(false);
    setStartQuery("");
  };

  const openFileExplorer = () => {
    dispatch({ type: "open-file-explorer" });
    setStartOpen(false);
    setStartQuery("");
  };

  const openTaskManager = () => {
    dispatch({ type: "open-task-manager" });
    setStartOpen(false);
    setStartQuery("");
  };

  const openDocumentation = () => {
    dispatch({ type: "open-documentation" });
    setStartOpen(false);
    setStartQuery("");
  };

  const registerBundledApps = async () => {
    const existingNotepad = await services.registry.get(NOTEPAD_APP_ID);
    if (!existingNotepad) {
      await services.registry.register(createNotepadManifest());
    }
    await registerConfiguredCalculator();
    const apps = await services.registry.list();
    setRegisteredApps(apps);
    setStartOpen(false);
    return apps;
  };

  const registerConfiguredCalculator = async () => {
    const manifestUrl = import.meta.env.VITE_CALCULATOR_MANIFEST_URL?.trim();
    if (!manifestUrl) return;
    try {
      const candidate = await loadManifestPackageFromUrl(manifestUrl);
      const entryOrigin = new URL(candidate.manifest.entry.url, window.location.href).origin;
      await services.registry.register(candidate.manifest, {
        launchMode: "url",
        manifestUrl: candidate.manifestUrl,
        manifestSha256: candidate.manifestSha256,
        entryOrigin
      });
      await services.trust.trustOrigin(window.location.origin);
      await services.trust.trustOrigin(entryOrigin);
    } catch (error) {
      console.error(error);
      services.notifications.create({
        title: "Calculator registration failed",
        body: error instanceof Error ? error.message : "Configured Calculator manifest could not be registered."
      });
    }
  };

  const openVerifiedApp = async (manifest: AppManifest, launchContext?: WindowState["launchContext"]) => {
    const registration = await services.registry.getRegistration(manifest.id);
    const source = registration?.source;
    await verifyRegisteredAppLaunch(registration?.manifest ?? manifest, {
      source,
      trustPolicy: await services.trust.loadPolicy()
    });
    const runtimeUrls = source?.launchMode === "drive-package" ? await createDrivePackageRuntimeUrls(registration?.manifest ?? manifest, source) : {};
    setStartOpen(false);
    dispatch({ type: "open-app", manifest: registration?.manifest ?? manifest, launchContext, ...runtimeUrls });
  };

  const launchNotepad = async () => {
    const manifest = (await services.registry.get(NOTEPAD_APP_ID)) ?? createNotepadManifest();
    if (!(await services.registry.get(NOTEPAD_APP_ID))) {
      await services.registry.register(manifest);
    }
    setRegisteredApps(await services.registry.list());
    await openVerifiedApp(manifest);
    setStartQuery("");
  };

  const launchCalculator = async () => {
    const manifest = await services.registry.get(CALCULATOR_APP_ID);
    if (!manifest) {
      openAppStore();
      return;
    }
    await openVerifiedApp(manifest);
    setStartQuery("");
  };

  const launchNotepadForFile = async (uri: string) => {
    const manifest = (await services.registry.get(NOTEPAD_APP_ID)) ?? createNotepadManifest();
    if (!(await services.registry.get(NOTEPAD_APP_ID))) {
      await services.registry.register(manifest);
    }
    setRegisteredApps(await services.registry.list());
    await openVerifiedApp(manifest, { reason: "file-open", uri, mimeType: "text/plain" });
  };

  const handleVfsFilesChanged = useCallback(
    (rootUri: string) => {
      if (rootUri === "Desktop:/") void refreshDesktopFiles();
    },
    [refreshDesktopFiles]
  );

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const showContextMenu = useCallback((event: ReactMouseEvent<HTMLElement>, items: ContextMenuItem[]) => {
    event.preventDefault();
    event.stopPropagation();
    setStartOpen(false);
    setQuickSettingsOpen(false);
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }, []);

  const showDesktopBackgroundMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      const target = event.target as HTMLElement;
      if (target.closest(".desktop-icon, .desktop-rename-form, .window, .start-menu")) return;
      showContextMenu(event, [
        { type: "item", id: "refresh-desktop", label: "Refresh", icon: "refresh", onSelect: () => void refreshDesktopFiles() },
        { type: "separator", id: "desktop-apps" },
        { type: "item", id: "open-files", label: "Open Files", icon: "fileOpen", onSelect: openFileExplorer },
        { type: "item", id: "open-settings", label: "Open Settings", icon: "settings", onSelect: openSettings },
        { type: "item", id: "open-task-manager", label: "Open Task Manager", icon: "window", onSelect: openTaskManager }
      ]);
    },
    [openFileExplorer, openSettings, openTaskManager, refreshDesktopFiles, showContextMenu]
  );

  const showDesktopLauncherMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>, onOpen: () => void) => {
      showContextMenu(event, [{ type: "item", id: "open-icon", label: "Open", icon: "open", onSelect: onOpen }]);
    },
    [showContextMenu]
  );

  const startDesktopRename = useCallback((entry: VfsEntry) => {
    setPendingDesktopDelete(null);
    setRenamingDesktopFile(entry);
    setRenameDraft(entry.name);
  }, []);

  const showDesktopFileMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>, entry: VfsEntry) => {
      showContextMenu(event, [
        { type: "item", id: "open-file", label: "Open", icon: "fileOpen", onSelect: () => void launchNotepadForFile(entry.uri) },
        { type: "item", id: "rename-file", label: "Rename", icon: "open", onSelect: () => startDesktopRename(entry) },
        { type: "separator", id: "desktop-file-danger" },
        { type: "item", id: "delete-file", label: "Delete", icon: "delete", danger: true, onSelect: () => setPendingDesktopDelete(entry) }
      ]);
    },
    [launchNotepadForFile, showContextMenu, startDesktopRename]
  );

  const showWindowContextMenu = useCallback(
    (targetWindow: WindowState, x: number, y: number) => {
      const resizable = canResizeWindow(targetWindow);
      const canRestore = Boolean(targetWindow.restoreRect);
      const focusWindow = () => dispatch({ type: "focus", id: targetWindow.id });
      const restoreOrMaximize = () => {
        if (!resizable) return;
        if (targetWindow.restoreRect) {
          dispatch({ type: "restore", id: targetWindow.id });
          return;
        }
        dispatch({ type: "maximize", id: targetWindow.id, rect: maximizeWindowRect() });
      };
      const snapWindow = (snap: Extract<SnapPosition, "left" | "right">) => {
        if (!resizable) return;
        dispatch({ type: "snap", id: targetWindow.id, snap, rect: snapWindowRect(snap) });
      };
      setContextMenu({
        x,
        y,
        items: [
          { type: "item", id: "bring-to-front", label: "Bring to front", icon: "forward", disabled: targetWindow.focused, onSelect: focusWindow },
          {
            type: "item",
            id: canRestore ? "restore-window" : "maximize-window",
            label: canRestore ? "Restore" : "Maximize",
            icon: canRestore ? "restore" : "maximize",
            disabled: !resizable,
            onSelect: restoreOrMaximize
          },
          { type: "separator", id: "window-snap" },
          { type: "item", id: "snap-left", label: "Snap left", icon: "snapLeft", disabled: !resizable, onSelect: () => snapWindow("left") },
          { type: "item", id: "snap-right", label: "Snap right", icon: "snapRight", disabled: !resizable, onSelect: () => snapWindow("right") },
          { type: "separator", id: "window-danger" },
          { type: "item", id: "end-task", label: "End task", icon: "delete", danger: true, onSelect: () => dispatch({ type: "close", id: targetWindow.id }) }
        ]
      });
    },
    []
  );

  const cancelDesktopRename = useCallback(() => {
    setRenamingDesktopFile(null);
    setRenameDraft("");
  }, []);

  const commitDesktopRename = useCallback(
    async (event?: FormEvent<HTMLFormElement>) => {
      event?.preventDefault();
      const entry = renamingDesktopFile;
      if (!entry) return;
      const nextName = renameDraft.trim();
      if (nextName === entry.name) {
        cancelDesktopRename();
        return;
      }
      try {
        await services.vfs.renameFile(entry.uri, nextName, entry.versionId);
        cancelDesktopRename();
        await refreshDesktopFiles();
        services.notifications.create({ title: "Desktop file renamed", body: `${entry.name} renamed to ${nextName}.` });
      } catch (error) {
        services.notifications.create({ title: "Rename failed", body: messageForUiError(error) });
      }
    },
    [cancelDesktopRename, refreshDesktopFiles, renameDraft, renamingDesktopFile, services.notifications, services.vfs]
  );

  const confirmDesktopDelete = useCallback(async () => {
    const entry = pendingDesktopDelete;
    if (!entry) return;
    setPendingDesktopDelete(null);
    if (renamingDesktopFile?.uri === entry.uri) cancelDesktopRename();
    try {
      await services.vfs.delete(entry.uri, entry.versionId);
      await refreshDesktopFiles();
      services.notifications.create({ title: "Desktop file deleted", body: `${entry.name} was deleted.` });
    } catch (error) {
      services.notifications.create({ title: "Delete failed", body: messageForUiError(error) });
    }
  }, [cancelDesktopRename, pendingDesktopDelete, refreshDesktopFiles, renamingDesktopFile?.uri, services.notifications, services.vfs]);

  const loadManifestCandidate = async (url: string) => {
    return loadManifestPackageFromUrl(url);
  };

  const readVfsBytes = async (uri: string): Promise<Uint8Array> => {
    const normalized = services.vfs.normalize(uri);
    const file = await services.blobs.read(normalized.drivePath);
    if (!file) throw new Error(`File not found: ${uri}`);
    return file.bytes;
  };

  const loadDrivePackageCandidate = async (uri: string) => {
    return loadDrivePackageFromVfs(uri, {
      readText: async (fileUri) => new TextDecoder().decode(await readVfsBytes(fileUri)),
      readBytes: readVfsBytes
    });
  };

  const createDrivePackageRuntimeUrls = async (
    manifest: AppManifest,
    source: NonNullable<Awaited<ReturnType<RegistryService["getRegistration"]>>>["source"]
  ) => {
    if (!source?.entryPath) throw new Error("Drive package registration is missing an entry path.");
    const entryBytes = await readVfsBytes(source.entryPath);
    const runtimeEntryUrl = URL.createObjectURL(
      new Blob([toArrayBuffer(entryBytes)], { type: manifest.kind === "iframe-app" ? "text/html" : "text/javascript" })
    );
    if (manifest.kind !== "wasm-worker" || !source.packageRoot) return { runtimeEntryUrl };
    try {
      const wasmBytes = await readVfsBytes(`${source.packageRoot}/calculator.wasm`);
      return {
        runtimeEntryUrl,
        runtimeWasmUrl: URL.createObjectURL(new Blob([toArrayBuffer(wasmBytes)], { type: "application/wasm" }))
      };
    } catch {
      return { runtimeEntryUrl };
    }
  };

  const approveManifestCandidate = async (candidate: ManifestRegistrationCandidate | DrivePackageRegistrationCandidate) => {
    const source =
      "source" in candidate
        ? candidate.source
        : {
            launchMode: "url" as const,
            manifestUrl: candidate.manifestUrl,
            manifestSha256: candidate.manifestSha256,
            entryOrigin: new URL(candidate.manifest.entry.url, window.location.href).origin
          };
    await services.registry.register(candidate.manifest, source);
    if (source.launchMode === "url") {
      const entryOrigin = source.entryOrigin ?? new URL(candidate.manifest.entry.url, window.location.href).origin;
      await services.trust.trustOrigin(window.location.origin);
      await services.trust.trustOrigin(entryOrigin);
    }
    setRegisteredApps(await services.registry.list());
  };

  const launchApp = async (manifest: AppManifest) => {
    await openVerifiedApp(manifest);
    setStartQuery("");
  };

  const saveTheme = async (nextTheme: ThemeTokens) => {
    const normalizedTheme = withSystemFont(nextTheme);
    setTheme(normalizedTheme);
    await services.settings.saveTheme(normalizedTheme);
  };

  const toggleQuickSettings = () => {
    setQuickSettingsOpen((open) => !open);
    setStartOpen(false);
  };

  const toggleQuickTheme = () => {
    const base = theme.mode === "dark" ? defaultTheme : darkTheme;
    void saveTheme(withAccent(base, theme.accent));
  };

  const toggleQuickDensity = () => {
    void saveTheme({ ...theme, density: theme.density === "compact" ? "comfortable" : "compact" });
  };

  const toggleQuickMotion = () => {
    void saveTheme({ ...theme, motion: theme.motion === "reduced" ? "full" : "reduced" });
  };

  const createTestNotification = () => {
    services.notifications.create({ title: "WinNow OS", body: "Notification center is ready." });
  };

  const activateSearchResult = (result: ShellSearchResult) => {
    if (result.kind === "app") {
      void launchApp(result.manifest);
      return;
    }
    switch (result.id) {
      case "system.settings":
        openSettings();
        break;
      case "system.app-store":
        openAppStore();
        break;
      case "system.file-explorer":
        openFileExplorer();
        break;
      case "system.task-manager":
        openTaskManager();
        break;
      case "system.documentation":
        openDocumentation();
        break;
    }
  };

  const closeFileDialog = (file: VfsFileInfo | null) => {
    fileDialog?.resolve(file);
    setFileDialog(null);
  };

  const visibleTheme = loaded ? theme : darkTheme;
  const bodyStyle = {
    "--desktop-bg": visibleTheme.colors.bg,
    "--surface": visibleTheme.colors.surface,
    "--text": visibleTheme.colors.text,
    "--subtext": visibleTheme.colors.subtext,
    "--border": visibleTheme.colors.border,
    "--accent": visibleTheme.colors.accent,
    "--danger": visibleTheme.colors.danger,
    "--font": visibleTheme.fontFamily
  } as CSSProperties;

  return (
    <div
      className={`os-shell theme-${visibleTheme.mode} ${loaded ? "is-loaded" : "is-booting"}`}
      style={bodyStyle}
      data-testid="desktop"
      data-loaded={loaded ? "true" : "false"}
      data-motion={visibleTheme.motion}
      data-density={visibleTheme.density}
    >
      {loaded ? (
        <>
          <div className="aurora" aria-hidden="true">
            <div className="aurora-blob one" />
            <div className="aurora-blob two" />
            <div className="aurora-blob three" />
          </div>

          <main className="desktop" aria-label="WinNow desktop" data-testid="desktop-surface" onContextMenu={showDesktopBackgroundMenu}>
        <div className="desktop-icons">
          <button
            type="button"
            className="desktop-icon"
            onClick={openSettings}
            onContextMenu={(event) => showDesktopLauncherMenu(event, openSettings)}
            title="Open Settings"
            data-testid="desktop-icon-settings"
          >
            <AppIcon appId="system.settings" className="desktop-icon-image" size={48} />
            <span>Settings</span>
          </button>
          <button
            type="button"
            className="desktop-icon"
            onClick={openFileExplorer}
            onContextMenu={(event) => showDesktopLauncherMenu(event, openFileExplorer)}
            title="Open File Explorer"
            data-testid="desktop-icon-files"
          >
            <AppIcon appId="system.file-explorer" className="desktop-icon-image" size={48} />
            <span>Files</span>
          </button>
          <button
            type="button"
            className="desktop-icon"
            onClick={openTaskManager}
            onContextMenu={(event) => showDesktopLauncherMenu(event, openTaskManager)}
            title="Open Task Manager"
            data-testid="desktop-icon-tasks"
          >
            <AppIcon appId="system.task-manager" className="desktop-icon-image" size={48} />
            <span>Tasks</span>
          </button>
          <button
            type="button"
            className="desktop-icon"
            onClick={() => void launchNotepad()}
            onContextMenu={(event) => showDesktopLauncherMenu(event, () => void launchNotepad())}
            title="Open Notepad"
            data-testid="desktop-icon-notepad"
          >
            <AppIcon appId="com.winnow.notepad" className="desktop-icon-image" size={48} />
            <span>Notepad</span>
          </button>
          <button
            type="button"
            className="desktop-icon"
            onClick={() => void launchCalculator()}
            onContextMenu={(event) => showDesktopLauncherMenu(event, () => void launchCalculator())}
            title="Open Calculator"
            data-testid="desktop-icon-calculator"
          >
            <AppIcon appId="com.winnow.calculator" className="desktop-icon-image" size={48} />
            <span>Calculator</span>
          </button>
          <button
            type="button"
            className="desktop-icon"
            onClick={openDocumentation}
            onContextMenu={(event) => showDesktopLauncherMenu(event, openDocumentation)}
            title="Open Documentation"
            data-testid="desktop-icon-docs"
          >
            <AppIcon appId="system.documentation" className="desktop-icon-image" size={48} />
            <span>Docs</span>
          </button>
          {desktopFiles.map((entry) =>
            renamingDesktopFile?.uri === entry.uri ? (
              <form
                key={entry.uri}
                className="desktop-icon desktop-file-icon desktop-rename-form is-renaming"
                onSubmit={(event) => void commitDesktopRename(event)}
                data-testid={`desktop-rename-form-${entry.name}`}
              >
                <DomainIcon name="document" className="desktop-icon-image" size={48} />
                <input
                  value={renameDraft}
                  onChange={(event) => setRenameDraft(event.currentTarget.value)}
                  onFocus={(event) => event.currentTarget.select()}
                  onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                    if (event.key === "Escape") {
                      event.preventDefault();
                      cancelDesktopRename();
                    }
                  }}
                  aria-label={`Rename ${entry.name}`}
                  data-testid="desktop-rename-input"
                  autoFocus
                />
              </form>
            ) : (
              <button
                key={entry.uri}
                type="button"
                className="desktop-icon desktop-file-icon"
                onClick={() => void launchNotepadForFile(entry.uri)}
                onContextMenu={(event) => showDesktopFileMenu(event, entry)}
                title={`Open ${entry.name}`}
                aria-label={`Open ${entry.name}`}
                data-testid={`desktop-file-${entry.name}`}
              >
                <DomainIcon name="document" className="desktop-icon-image" size={48} />
                <span>{entry.name}</span>
              </button>
            )
          )}
        </div>

        {startOpen ? (
          <section className="start-menu" data-testid="start-menu">
            <div className="start-search">
              <CommandIcon name="search" />
              <input
                value={startQuery}
                onChange={(event) => setStartQuery(event.currentTarget.value)}
                placeholder="Search apps and settings"
                aria-label="Search apps and settings"
                data-testid="start-search-input"
                autoFocus
              />
            </div>
            {startQuery.trim() ? (
              <div className="search-results" data-testid="search-results">
                {searchResults.map((result) => (
                  <button
                    type="button"
                    className="search-result"
                    key={result.id}
                    onClick={() => activateSearchResult(result)}
                    data-testid={`search-result-${result.id}`}
                  >
                    <strong>{result.title}</strong>
                    <span>{result.subtitle}</span>
                  </button>
                ))}
                {searchResults.length ? null : <p className="empty-state">No results.</p>}
              </div>
            ) : null}
            <p className="start-section-label">Pinned</p>
            <div className="start-tiles">
              <button type="button" className="start-tile" onClick={openSettings}>
                <AppIcon appId="system.settings" className="tile-icon" size={48} />
                <span>Settings</span>
              </button>
              <button type="button" className="start-tile" onClick={openAppStore} data-testid="start-open-app-store">
                <AppIcon appId="system.app-store" className="tile-icon" size={48} />
                <span>App Store</span>
              </button>
              <button type="button" className="start-tile" onClick={openFileExplorer} data-testid="start-open-file-explorer">
                <AppIcon appId="system.file-explorer" className="tile-icon" size={48} />
                <span>Files</span>
              </button>
              <button type="button" className="start-tile" onClick={openTaskManager} data-testid="start-open-task-manager">
                <AppIcon appId="system.task-manager" className="tile-icon" size={48} />
                <span>Tasks</span>
              </button>
              <button type="button" className="start-tile" onClick={openDocumentation} data-testid="start-open-documentation">
                <AppIcon appId="system.documentation" className="tile-icon" size={48} />
                <span>Docs</span>
              </button>
              <button type="button" className="start-tile" onClick={() => void launchNotepad()} data-testid="start-launch-notepad">
                <AppIcon appId="com.winnow.notepad" className="tile-icon" size={48} />
                <span>Notepad</span>
              </button>
              <button type="button" className="start-tile" onClick={() => void launchCalculator()} data-testid="start-launch-calculator">
                <AppIcon appId="com.winnow.calculator" className="tile-icon" size={48} />
                <span>Calculator</span>
              </button>
            </div>
            <div className="start-footer">
              <div className="start-user">
                <img className="start-avatar" src={iconAssets.winnow} alt="" aria-hidden="true" />
                <span>WinNow User</span>
              </div>
              <button type="button" className="start-power" title="Power" aria-label="Power">
                <CommandIcon name="power" />
              </button>
            </div>
          </section>
        ) : null}

        {windows.map((window) => (
          <WindowFrame
            key={window.id}
            window={window}
            onFocus={() => dispatch({ type: "focus", id: window.id })}
            onClose={() => dispatch({ type: "close", id: window.id })}
            onMove={(x, y) => dispatch({ type: "move", id: window.id, x, y })}
            onResize={(width, height) => dispatch({ type: "resize", id: window.id, width, height })}
            onMaximize={(rect) => dispatch({ type: "maximize", id: window.id, rect })}
            onSnap={(snap, rect) => dispatch({ type: "snap", id: window.id, snap, rect })}
            onRestore={() => dispatch({ type: "restore", id: window.id })}
            onOpenContextMenu={(x, y) => showWindowContextMenu(window, x, y)}
          >
            {renderWindowContent(
              window,
              theme,
              registeredApps,
              services.vfs,
              rpcDispatcher,
              saveTheme,
              openAppStore,
              openDocumentation,
              loadManifestCandidate,
              loadDrivePackageCandidate,
              approveManifestCandidate,
              launchApp,
              (uri) => void launchNotepadForFile(uri),
              windows,
              (id) => dispatch({ type: "focus", id }),
              (id) => dispatch({ type: "restore", id }),
              (id) => dispatch({ type: "close", id }),
              handleVfsFilesChanged,
              (lifecycle, statusMessage) => dispatch({ type: "set-lifecycle", id: window.id, lifecycle, statusMessage })
            )}
          </WindowFrame>
        ))}
          </main>

          <aside className="toast-region" aria-live="polite" aria-label="Notifications">
            {notifications.slice(0, 3).map((notification) => (
              <div className="toast" key={notification.id}>
                <span className="toast-icon" aria-hidden="true">
                  &#9733;
                </span>
                <div className="toast-text">
                  <strong>{notification.title}</strong>
                  {notification.body ? <span>{notification.body}</span> : null}
                </div>
              </div>
            ))}
          </aside>

          {quickSettingsOpen ? (
            <QuickSettingsPanel
              theme={theme}
              notifications={notifications}
              onToggleTheme={toggleQuickTheme}
              onToggleDensity={toggleQuickDensity}
              onToggleMotion={toggleQuickMotion}
              onCreateTestNotification={createTestNotification}
              onClearNotifications={() => services.notifications.clear()}
            />
          ) : null}

          <Taskbar
            onOpenStart={() => setStartOpen((open) => !open)}
            onOpenSettings={openSettings}
            onOpenAppStore={openAppStore}
            onOpenFileExplorer={openFileExplorer}
            onOpenTaskManager={openTaskManager}
            onOpenDocumentation={openDocumentation}
            onOpenQuickSettings={toggleQuickSettings}
            canLaunchNotepad={registeredApps.some((app) => app.id === NOTEPAD_APP_ID)}
            canLaunchCalculator={registeredApps.some((app) => app.id === CALCULATOR_APP_ID)}
            isNotepadRunning={windows.some((window) => window.appId === NOTEPAD_APP_ID)}
            isCalculatorRunning={windows.some((window) => window.appId === CALCULATOR_APP_ID)}
            onLaunchNotepad={() => void launchNotepad()}
            onLaunchCalculator={() => void launchCalculator()}
            startOpen={startOpen}
            quickSettingsOpen={quickSettingsOpen}
            notificationCount={notificationCount}
          />
          {fileDialog ? (
            <FileDialog
              request={fileDialog.request}
              vfs={services.vfs}
              onCancel={() => closeFileDialog(null)}
              onChoose={(file) => closeFileDialog(file)}
            />
          ) : null}
          {contextMenu ? <ContextMenu x={contextMenu.x} y={contextMenu.y} items={contextMenu.items} onClose={closeContextMenu} /> : null}
          {pendingDesktopDelete ? (
            <div className="confirm-overlay" role="presentation" data-testid="desktop-delete-confirm-dialog">
              <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="desktop-delete-title">
                <h2 id="desktop-delete-title">Delete file?</h2>
                <p>
                  Delete <strong>{pendingDesktopDelete.name}</strong> from the desktop. This cannot be undone.
                </p>
                <div className="confirm-actions">
                  <button type="button" onClick={() => setPendingDesktopDelete(null)} data-testid="cancel-delete-desktop-file">
                    Cancel
                  </button>
                  <button type="button" className="danger" onClick={() => void confirmDesktopDelete()} data-testid="confirm-delete-desktop-file">
                    Delete
                  </button>
                </div>
              </section>
            </div>
          ) : null}
        </>
      ) : (
        <BootScreen />
      )}
    </div>
  );
}

function BootScreen() {
  return (
    <main className="boot-screen" data-testid="boot-screen" aria-live="polite" aria-label="Booting WinNow OS">
      <div className="boot-logo-shell" aria-hidden="true">
        <img src={iconAssets.winnow} alt="" />
        <span className="boot-logo-ring" />
      </div>
      <div className="boot-copy">
        <strong>Booting WinNow OS</strong>
        <span>Preparing your desktop</span>
      </div>
      <div className="boot-progress" aria-hidden="true">
        <span />
      </div>
    </main>
  );
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function maximizeWindowRect(): Rect {
  const margin = 8;
  const taskbarHeight = 72;
  return {
    x: margin,
    y: margin,
    width: Math.max(360, globalThis.innerWidth - margin * 2),
    height: Math.max(240, globalThis.innerHeight - taskbarHeight - margin * 2)
  };
}

function snapWindowRect(snap: Extract<SnapPosition, "left" | "right">): Rect {
  const margin = 8;
  const taskbarHeight = 72;
  const availableWidth = Math.max(720, globalThis.innerWidth - margin * 2);
  const availableHeight = Math.max(240, globalThis.innerHeight - taskbarHeight - margin * 2);
  const width = Math.max(320, Math.floor((availableWidth - margin) / 2));
  return {
    x: snap === "left" ? margin : Math.max(margin, globalThis.innerWidth - margin - width),
    y: margin,
    width,
    height: availableHeight
  };
}

function messageForUiError(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "The operation could not be completed.";
}

function renderWindowContent(
  window: WindowState,
  theme: ThemeTokens,
  apps: AppManifest[],
  vfs: VfsService,
  rpcDispatcher: RpcDispatcher,
  saveTheme: (theme: ThemeTokens) => Promise<void>,
  openAppStore: () => void,
  openDocumentation: () => void,
  loadManifestUrl: (url: string) => Promise<ManifestRegistrationCandidate>,
  loadDrivePackageUri: (uri: string) => Promise<DrivePackageRegistrationCandidate>,
  approveManifest: (candidate: ManifestRegistrationCandidate | DrivePackageRegistrationCandidate) => Promise<void>,
  launchApp: (manifest: AppManifest) => Promise<void>,
  openTextFile: (uri: string) => void,
  allWindows: WindowState[],
  focusWindow: (windowId: string) => void,
  restoreWindow: (windowId: string) => void,
  killWindow: (windowId: string) => void,
  onVfsFilesChanged: (rootUri: string) => void,
  onLifecycleChange: (lifecycle: WindowLifecycle, statusMessage?: string) => void
) {
  if (window.kind === "system-module") {
    if (window.appId === "system.app-store") {
      return (
        <AppStoreApp
          apps={apps}
          onLoadManifestUrl={loadManifestUrl}
          onLoadDrivePackageUri={loadDrivePackageUri}
          onApproveManifest={approveManifest}
          onLaunchApp={launchApp}
          onOpenDocumentation={openDocumentation}
        />
      );
    }
    if (window.appId === "system.file-explorer") {
      return <FileExplorerApp vfs={vfs} onOpenTextFile={openTextFile} onFilesChanged={onVfsFilesChanged} />;
    }
    if (window.appId === "system.task-manager") {
      return (
        <TaskManagerApp
          windows={allWindows}
          currentWindowId={window.id}
          onFocusWindow={focusWindow}
          onRestoreWindow={restoreWindow}
          onKillWindow={killWindow}
        />
      );
    }
    if (window.appId === "system.documentation") {
      return <DocumentationApp />;
    }
    return (
      <SettingsApp
        theme={theme}
        onThemeChange={(nextTheme) => void saveTheme(nextTheme)}
        onOpenAppStore={openAppStore}
        onOpenDocumentation={openDocumentation}
      />
    );
  }
  if (window.manifest?.kind === "iframe-app") {
    return (
      <AppFrame
        manifest={window.manifest}
        entryUrl={window.runtimeEntryUrl}
        windowId={window.id}
        theme={theme}
        launchContext={window.launchContext}
        dispatcher={rpcDispatcher}
        onLifecycleChange={onLifecycleChange}
      />
    );
  }
  if (window.manifest?.kind === "wasm-worker") {
    return (
      <WorkerAppHost
        manifest={window.manifest}
        entryUrl={window.runtimeEntryUrl}
        wasmUrl={window.runtimeWasmUrl}
        windowId={window.id}
        theme={theme}
        launchContext={window.launchContext}
        dispatcher={rpcDispatcher}
        onLifecycleChange={onLifecycleChange}
      />
    );
  }
  return null;
}
