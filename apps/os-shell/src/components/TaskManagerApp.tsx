import { useEffect, useMemo, useState } from "react";
import type { WindowState } from "../state/window-manager";
import { CommandIcon } from "./icons";

export interface TaskManagerAppProps {
  windows: WindowState[];
  currentWindowId: string;
  onFocusWindow(windowId: string): void;
  onRestoreWindow(windowId: string): void;
  onKillWindow(windowId: string): void;
}

export function TaskManagerApp({ windows, currentWindowId, onFocusWindow, onRestoreWindow, onKillWindow }: TaskManagerAppProps) {
  const orderedWindows = useMemo(() => [...windows].sort((left, right) => right.zIndex - left.zIndex), [windows]);
  const focusedWindow = orderedWindows.find((window) => window.focused);
  const [selectedWindowId, setSelectedWindowId] = useState(focusedWindow?.id ?? orderedWindows[0]?.id ?? "");
  const selectedWindow = orderedWindows.find((window) => window.id === selectedWindowId) ?? focusedWindow ?? orderedWindows[0];
  const activeApps = windows.filter((window) => window.kind !== "system-module").length;
  const attentionCount = windows.filter((window) => window.lifecycle === "crashed" || window.lifecycle === "unresponsive").length;

  useEffect(() => {
    if (!selectedWindowId || windows.some((window) => window.id === selectedWindowId)) return;
    setSelectedWindowId(focusedWindow?.id ?? orderedWindows[0]?.id ?? "");
  }, [focusedWindow?.id, orderedWindows, selectedWindowId, windows]);

  return (
    <div className="task-manager-app" data-testid="task-manager-app">
      <header className="task-manager-header">
        <div>
          <h2>Task Manager</h2>
          <p>Inspect windows, switch focus, restore layouts, and end tasks.</p>
        </div>
        <div className="task-summary" aria-label="Window summary">
          <span>
            <strong>{windows.length}</strong>
            <small>Total</small>
          </span>
          <span>
            <strong>{activeApps}</strong>
            <small>Apps</small>
          </span>
          <span className={attentionCount ? "has-alert" : ""}>
            <strong>{attentionCount}</strong>
            <small>Needs attention</small>
          </span>
        </div>
      </header>

      <div className="task-manager-content">
        <div className="task-table" role="table" aria-label="Running apps">
          <div className="task-row task-row-head" role="row">
            <span role="columnheader">Window</span>
            <span role="columnheader">Type</span>
            <span role="columnheader">State</span>
            <span role="columnheader">Focus</span>
            <span role="columnheader">Action</span>
          </div>
          {orderedWindows.map((window) => (
            <div
              className={`task-row ${selectedWindow?.id === window.id ? "is-selected" : ""}`}
              role="row"
              tabIndex={0}
              key={window.id}
              onClick={() => setSelectedWindowId(window.id)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setSelectedWindowId(window.id);
              }}
              data-testid={`task-row-${window.appId}`}
            >
              <div className="task-main" role="cell">
                <strong>{window.title}</strong>
                <span>{window.appId}</span>
                {window.statusMessage ? <small>{window.statusMessage}</small> : null}
              </div>
              <span role="cell">{windowKindLabel(window.kind)}</span>
              <span className={`task-state is-${window.lifecycle}`} role="cell">
                {window.lifecycle}
              </span>
              <span role="cell">{window.focused ? "Focused" : `z-${window.zIndex}`}</span>
              <span className="task-row-actions" role="cell">
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onFocusWindow(window.id);
                    setSelectedWindowId(window.id);
                  }}
                  disabled={window.id === currentWindowId}
                  aria-label={`Switch to ${window.title}`}
                  title={`Switch to ${window.title}`}
                  data-testid={`focus-window-${window.appId}`}
                >
                  <CommandIcon name="forward" />
                  <span className="task-action-text">Switch</span>
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={(event) => {
                    event.stopPropagation();
                    onKillWindow(window.id);
                  }}
                  disabled={window.id === currentWindowId}
                  aria-label={`End ${window.title}`}
                  title={`End ${window.title}`}
                  data-testid={`kill-window-${window.appId}`}
                >
                  <CommandIcon name="delete" />
                  <span className="task-action-text">End</span>
                </button>
              </span>
            </div>
          ))}
        </div>

        {selectedWindow ? (
          <aside className="task-details" data-testid="task-details">
            <header>
              <span className={`task-state-dot is-${selectedWindow.lifecycle}`} aria-hidden="true" />
              <div>
                <h3>{selectedWindow.title}</h3>
                <p>{selectedWindow.appId}</p>
              </div>
            </header>
            <dl>
              <div>
                <dt>Kind</dt>
                <dd>{windowKindLabel(selectedWindow.kind)}</dd>
              </div>
              <div>
                <dt>Lifecycle</dt>
                <dd>{selectedWindow.lifecycle}</dd>
              </div>
              <div>
                <dt>Position</dt>
                <dd>
                  {Math.round(selectedWindow.rect.x)}, {Math.round(selectedWindow.rect.y)}
                </dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>
                  {Math.round(selectedWindow.rect.width)} x {Math.round(selectedWindow.rect.height)}
                </dd>
              </div>
              <div>
                <dt>Layer</dt>
                <dd>{selectedWindow.zIndex}</dd>
              </div>
              <div>
                <dt>Mode</dt>
                <dd>{selectedWindow.snap ? `Snapped ${selectedWindow.snap}` : selectedWindow.restoreRect ? "Maximized" : "Windowed"}</dd>
              </div>
              {selectedWindow.manifest ? (
                <>
                  <div>
                    <dt>Version</dt>
                    <dd>{selectedWindow.manifest.version}</dd>
                  </div>
                  <div>
                    <dt>Permissions</dt>
                    <dd>{selectedWindow.manifest.permissions.length || "None"}</dd>
                  </div>
                </>
              ) : null}
            </dl>
            {selectedWindow.statusMessage ? <p className="task-detail-status">{selectedWindow.statusMessage}</p> : null}
            <div className="task-detail-actions">
              <button
                type="button"
                onClick={() => onFocusWindow(selectedWindow.id)}
                disabled={selectedWindow.id === currentWindowId}
                data-testid={`detail-focus-${selectedWindow.appId}`}
              >
                <CommandIcon name="forward" />
                Switch to
              </button>
              <button
                type="button"
                onClick={() => onRestoreWindow(selectedWindow.id)}
                disabled={!selectedWindow.restoreRect}
                data-testid={`restore-window-${selectedWindow.appId}`}
              >
                <CommandIcon name="restore" />
                Restore
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => onKillWindow(selectedWindow.id)}
                disabled={selectedWindow.id === currentWindowId}
                data-testid={`detail-kill-${selectedWindow.appId}`}
              >
                <CommandIcon name="delete" />
                End task
              </button>
            </div>
          </aside>
        ) : (
          <p className="empty-state">No running windows.</p>
        )}
      </div>
    </div>
  );
}

function windowKindLabel(kind: WindowState["kind"]): string {
  switch (kind) {
    case "iframe-app":
      return "Iframe app";
    case "wasm-worker":
      return "WASM app";
    case "system-module":
      return "System";
  }
}
