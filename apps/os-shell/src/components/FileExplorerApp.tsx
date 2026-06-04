import { useCallback, useEffect, useMemo, useState } from "react";
import type { VfsEntry, VfsService } from "../services/vfs-service";
import { CommandIcon, DomainIcon, type DomainIconName } from "./icons";

interface RootDescriptor {
  uri: "Desktop:/" | "Documents:/" | "AppData:/system";
  label: string;
  description: string;
  icon: DomainIconName;
}

const roots = [
  { uri: "Desktop:/", label: "Desktop", description: "Pinned workspace files", icon: "workspace" },
  { uri: "Documents:/", label: "Documents", description: "Notes and text files", icon: "document" },
  { uri: "AppData:/system", label: "AppData", description: "System app storage", icon: "archive" }
] as const satisfies readonly RootDescriptor[];

type RootUri = (typeof roots)[number]["uri"];
type FeedbackKind = "info" | "success" | "error";

interface Feedback {
  kind: FeedbackKind;
  message: string;
}

export interface FileExplorerAppProps {
  vfs: VfsService;
  onOpenTextFile(uri: string): void;
  onFilesChanged?(rootUri: string): void;
}

export function FileExplorerApp({ vfs, onOpenTextFile, onFilesChanged }: FileExplorerAppProps) {
  const [root, setRoot] = useState<RootUri>("Documents:/");
  const [entries, setEntries] = useState<VfsEntry[]>([]);
  const [name, setName] = useState("hello.txt");
  const [content, setContent] = useState("Hello from WinNow");
  const [status, setStatus] = useState<Feedback>({ kind: "info", message: "Loading Documents..." });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const activeRoot = useMemo(() => rootInfo(root), [root]);

  const readRoot = useCallback(
    async (targetRoot: RootUri) => {
      const nextEntries = await vfs.list(targetRoot);
      setEntries(nextEntries);
      setLastUpdatedAt(new Date());
      return nextEntries;
    },
    [vfs]
  );

  const refresh = useCallback(
    async (targetRoot: RootUri = root, announce = true) => {
      const target = rootInfo(targetRoot);
      setIsRefreshing(true);
      if (announce) setStatus({ kind: "info", message: `Refreshing ${target.label}...` });
      try {
        const nextEntries = await readRoot(targetRoot);
        onFilesChanged?.(targetRoot);
        const count = `${nextEntries.length} ${nextEntries.length === 1 ? "file" : "files"}`;
        setStatus({
          kind: announce ? "success" : "info",
          message: nextEntries.length ? `${target.label}: ${count}.` : `No files in ${target.label}.`
        });
      } catch (error) {
        setEntries([]);
        setStatus({ kind: "error", message: messageForError(error, `Could not refresh ${target.label}.`) });
      } finally {
        setIsRefreshing(false);
      }
    },
    [onFilesChanged, readRoot, root]
  );

  useEffect(() => {
    setEntries([]);
    setStatus({ kind: "info", message: `Loading ${rootInfo(root).label}...` });
    void refresh(root, false);
  }, [refresh, root]);

  const createFile = async () => {
    const fileName = name.trim();
    const validationError = validateFileName(fileName);
    if (validationError) {
      setStatus({ kind: "error", message: validationError });
      return;
    }

    try {
      setIsCreating(true);
      setStatus({ kind: "info", message: `Creating ${fileName}...` });
      const uri = joinRoot(root, fileName);
      await vfs.writeText(uri, content, { ifAbsent: true, createParents: true });
      await readRoot(root);
      onFilesChanged?.(root);
      setStatus({ kind: "success", message: `Created ${fileName} in ${activeRoot.label}.` });
    } catch (error) {
      setStatus({ kind: "error", message: messageForCreateError(error, fileName) });
    } finally {
      setIsCreating(false);
    }
  };

  const deleteFile = async (entry: VfsEntry) => {
    try {
      setStatus({ kind: "info", message: `Deleting ${entry.name}...` });
      await vfs.delete(entry.uri, entry.versionId);
      await readRoot(root);
      onFilesChanged?.(root);
      setStatus({ kind: "success", message: `Deleted ${entry.name}.` });
    } catch (error) {
      setStatus({ kind: "error", message: messageForDeleteError(error, entry.name) });
    }
  };

  return (
    <div className="file-explorer-app" data-testid="file-explorer-app">
      <aside className="file-explorer-sidebar" aria-label="VFS roots">
        <div className="file-explorer-sidebar-header">
          <strong>Locations</strong>
          <span>Drive roots available to WinNow.</span>
        </div>
        {roots.map((candidate) => (
          <button
            key={candidate.uri}
            type="button"
            className={candidate.uri === root ? "is-active" : ""}
            onClick={() => setRoot(candidate.uri)}
            data-testid={`vfs-root-${candidate.uri.replace(/[^a-z0-9]/gi, "-")}`}
          >
            <DomainIcon name={candidate.icon} className="root-icon" size={24} />
            <span>
              <strong>{candidate.label}</strong>
              <small>{candidate.description}</small>
            </span>
          </button>
        ))}
      </aside>
      <main className="file-explorer-main">
        <header className="file-explorer-toolbar">
          <div className="file-explorer-title">
            <DomainIcon name={activeRoot.icon} className="file-explorer-title-icon" size={48} />
            <div>
              <strong>{activeRoot.label}</strong>
              <span data-testid="vfs-current-root">{activeRoot.uri}</span>
            </div>
          </div>
          <div className="file-explorer-actions">
            {lastUpdatedAt ? <span className="file-last-updated">Updated {formatUpdated(lastUpdatedAt.toISOString())}</span> : null}
            <button type="button" onClick={() => void refresh(root, true)} disabled={isRefreshing} aria-busy={isRefreshing} data-testid="refresh-files">
              {isRefreshing ? <CommandIcon name="check" /> : <CommandIcon name="refresh" />}
              {isRefreshing ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </header>
        <section className="file-create-row" aria-label="Create text file">
          <div className="file-create-field file-create-name">
            <label htmlFor="file-create-name">Name</label>
            <input id="file-create-name" value={name} onChange={(event) => setName(event.currentTarget.value)} data-testid="new-file-name" />
          </div>
          <div className="file-create-field file-create-content">
            <label htmlFor="file-create-content">Initial text</label>
            <input
              id="file-create-content"
              value={content}
              onChange={(event) => setContent(event.currentTarget.value)}
              data-testid="new-file-content"
            />
          </div>
          <button type="button" onClick={() => void createFile()} disabled={isCreating} aria-busy={isCreating} data-testid="create-text-file">
            <CommandIcon name="createDocument" />
            {isCreating ? "Creating" : "Create"}
          </button>
        </section>
        {status.message ? (
          <p className={`file-status is-${status.kind}`} role="status" aria-live="polite" data-testid="file-explorer-status">
            {status.message}
          </p>
        ) : null}
        <div className="file-list" data-testid="file-list">
          {entries.length ? (
            <div className="file-list-header" aria-hidden="true">
              <span>Name</span>
              <span>Size</span>
              <span>Updated</span>
              <span>Version</span>
              <span>Actions</span>
            </div>
          ) : null}
          {entries.map((entry) => (
            <article key={entry.uri} className="file-list-item" data-testid={`file-entry-${entry.name}`}>
              <div className="file-name-cell">
                <DomainIcon name="document" className="file-row-icon" size={24} />
                <div>
                  <strong>{entry.name}</strong>
                  <span>{entry.uri}</span>
                </div>
              </div>
              <span className="file-list-meta">{formatBytes(entry.size)}</span>
              <span className="file-list-meta">{formatUpdated(entry.updatedAt)}</span>
              <code title={entry.versionId}>{shortVersion(entry.versionId)}</code>
              <div className="file-row-actions">
                <button type="button" onClick={() => onOpenTextFile(entry.uri)} data-testid={`open-file-${entry.name}`}>
                  <CommandIcon name="fileOpen" />
                  Open
                </button>
                <button type="button" onClick={() => void deleteFile(entry)} data-testid={`delete-file-${entry.name}`}>
                  <CommandIcon name="delete" />
                  Delete
                </button>
              </div>
            </article>
          ))}
          {!entries.length ? (
            <div className="file-empty-state">
              <DomainIcon name={activeRoot.icon} size={64} />
              <strong>No files in {activeRoot.label}</strong>
              <span>Create a text file here, then open it in Notepad.</span>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

function rootInfo(uri: RootUri): RootDescriptor {
  return roots.find((candidate) => candidate.uri === uri) ?? roots[1];
}

function joinRoot(root: RootUri, fileName: string): string {
  return `${root.endsWith("/") ? root : `${root}/`}${fileName}`;
}

function validateFileName(fileName: string): string | null {
  if (!fileName) return "Enter a file name before creating a file.";
  if (/[\\/]/.test(fileName)) return "File names cannot include path separators.";
  if (/[\x00-\x1F]/.test(fileName)) return "File names cannot include control characters.";
  return null;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  const units = ["KB", "MB", "GB"];
  let value = size / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatUpdated(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function shortVersion(versionId: string): string {
  if (!versionId) return "none";
  return versionId.length > 12 ? `${versionId.slice(0, 8)}...` : versionId;
}

function messageForCreateError(error: unknown, fileName: string): string {
  if (isConflictError(error)) return `${fileName} already exists. Choose a different name or delete the existing file first.`;
  return messageForError(error, `Could not create ${fileName}.`);
}

function messageForDeleteError(error: unknown, fileName: string): string {
  if (isConflictError(error)) return `${fileName} changed in Drive. Refresh and try deleting again.`;
  return messageForError(error, `Could not delete ${fileName}.`);
}

function messageForError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function isConflictError(error: unknown): boolean {
  return error instanceof Error && (error.name === "BlobConflictError" || ("code" in error && error.code === "conflict"));
}
