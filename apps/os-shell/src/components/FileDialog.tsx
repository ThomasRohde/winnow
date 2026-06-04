import { useEffect, useState } from "react";
import type { VfsFileInfo } from "@winnow/os-api";
import type { VfsEntry, VfsService } from "../services/vfs-service";
import { CommandIcon } from "./icons";

export interface FileDialogRequest {
  kind: "open" | "save";
  startUri?: string;
  suggestedUri?: string;
  extensions?: string[];
}

export interface FileDialogProps {
  request: FileDialogRequest;
  vfs: VfsService;
  onCancel(): void;
  onChoose(file: VfsFileInfo | null): void;
}

export function FileDialog({ request, vfs, onCancel, onChoose }: FileDialogProps) {
  const startUri = request.startUri ?? parentUri(request.suggestedUri ?? "Documents:/notepad.txt");
  const [uri, setUri] = useState(request.suggestedUri ?? "");
  const [entries, setEntries] = useState<VfsEntry[]>([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    void vfs
      .list(startUri)
      .then(setEntries)
      .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not list files"));
  }, [startUri, vfs]);

  const chooseOpen = (entry: VfsEntry) => {
    onChoose(entry);
  };

  const chooseSave = () => {
    const selectedUri = uri.trim();
    if (!selectedUri) {
      setStatus("Choose a file path");
      return;
    }
    const name = selectedUri.split("/").at(-1) ?? selectedUri;
    onChoose({ uri: selectedUri, name, kind: "file", size: 0, updatedAt: new Date().toISOString(), versionId: "" });
  };

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="file-dialog" role="dialog" aria-modal="true" data-testid="file-dialog">
        <header>
          <h2>{request.kind === "open" ? "Open file" : "Save file"}</h2>
          <button type="button" onClick={onCancel} aria-label="Close dialog">
            <CommandIcon name="close" />
          </button>
        </header>
        <div className="file-dialog-body">
          <strong>{startUri}</strong>
          <div className="dialog-file-list">
            {entries.map((entry) => (
              <button
                key={entry.uri}
                type="button"
                onClick={() => (request.kind === "open" ? chooseOpen(entry) : setUri(entry.uri))}
                data-testid={`dialog-file-${entry.name}`}
            >
                <CommandIcon name={request.kind === "open" ? "fileOpen" : "save"} />
                <span>{entry.name}</span>
                <small>{entry.size} bytes</small>
              </button>
            ))}
            {!entries.length ? <p className="empty-state">No files.</p> : null}
          </div>
          {request.kind === "save" ? (
            <label>
              Path
              <input value={uri} onChange={(event) => setUri(event.currentTarget.value)} data-testid="save-dialog-uri" />
            </label>
          ) : null}
          {status ? <p className="file-status">{status}</p> : null}
        </div>
        <footer>
          <button type="button" onClick={onCancel}>
            <CommandIcon name="close" />
            Cancel
          </button>
          {request.kind === "save" ? (
            <button type="button" onClick={chooseSave} data-testid="confirm-save-dialog">
              <CommandIcon name="save" />
              Save
            </button>
          ) : null}
        </footer>
      </section>
    </div>
  );
}

function parentUri(uri: string): string {
  const index = uri.lastIndexOf("/");
  return index > -1 ? uri.slice(0, index + 1) : "Documents:/";
}
