import type { AppManifest } from "@winnow/app-manifest";
import { useState, type FormEvent } from "react";
import type { DrivePackageRegistrationCandidate } from "../services/drive-package";
import type { ManifestRegistrationCandidate } from "../services/manifest-url";
import { AppIcon, CommandIcon } from "./icons";

export interface AppStoreAppProps {
  apps: AppManifest[];
  onLoadManifestUrl(url: string): Promise<ManifestRegistrationCandidate>;
  onLoadDrivePackageUri(uri: string): Promise<DrivePackageRegistrationCandidate>;
  onApproveManifest(candidate: ManifestRegistrationCandidate | DrivePackageRegistrationCandidate): Promise<void>;
  onLaunchApp(manifest: AppManifest): Promise<void> | void;
  onOpenDocumentation(): void;
}

export function AppStoreApp({
  apps,
  onLoadManifestUrl,
  onLoadDrivePackageUri,
  onApproveManifest,
  onLaunchApp,
  onOpenDocumentation
}: AppStoreAppProps) {
  const [manifestUrl, setManifestUrl] = useState("");
  const [packageUri, setPackageUri] = useState("");
  const [pendingCandidate, setPendingCandidate] = useState<ManifestRegistrationCandidate | DrivePackageRegistrationCandidate | null>(null);
  const pendingExistingApp = pendingCandidate ? apps.find((app) => app.id === pendingCandidate.manifest.id) : undefined;
  const [status, setStatus] = useState<{ state: "neutral" | "success" | "error"; message: string }>({
    state: "neutral",
    message: ""
  });

  const loadUrl = async (event: FormEvent) => {
    event.preventDefault();
    try {
      setStatus({ state: "neutral", message: "Review permissions before registration" });
      setPendingCandidate(await onLoadManifestUrl(manifestUrl));
    } catch (error) {
      setPendingCandidate(null);
      setStatus({ state: "error", message: error instanceof Error ? error.message : "Manifest registration failed" });
    }
  };

  const loadPackage = async (event: FormEvent) => {
    event.preventDefault();
    try {
      setStatus({ state: "neutral", message: "Review Drive package before registration" });
      setPendingCandidate(await onLoadDrivePackageUri(packageUri));
    } catch (error) {
      setPendingCandidate(null);
      setStatus({ state: "error", message: error instanceof Error ? error.message : "Drive package registration failed" });
    }
  };

  const approvePending = async () => {
    if (!pendingCandidate) return;
    try {
      await onApproveManifest(pendingCandidate);
      setStatus({ state: "success", message: "Registered manifest URL" });
      setPendingCandidate(null);
      setManifestUrl("");
      setPackageUri("");
    } catch (error) {
      setStatus({ state: "error", message: error instanceof Error ? error.message : "Manifest registration failed" });
    }
  };

  const launch = async (manifest: AppManifest) => {
    try {
      await onLaunchApp(manifest);
    } catch (error) {
      setStatus({ state: "error", message: error instanceof Error ? error.message : "App launch failed" });
    }
  };

  return (
    <div className="app-store-app" data-testid="app-store-app">
      <header className="app-store-header">
        <div>
          <h2>App Store</h2>
          <p>Register and launch local WinNow apps.</p>
        </div>
        <button type="button" className="secondary" onClick={onOpenDocumentation} data-testid="open-documentation-from-app-store">
          <CommandIcon name="docs" />
          Docs
        </button>
      </header>

      <form className="manifest-url-form" onSubmit={(event) => void loadUrl(event)}>
        <label htmlFor="manifest-url">Manifest URL</label>
        <div className="manifest-url-row">
          <input
            id="manifest-url"
            value={manifestUrl}
            onChange={(event) => setManifestUrl(event.currentTarget.value)}
            placeholder="Enter an HTTPS manifest URL"
            data-testid="manifest-url-input"
          />
          <button type="submit" className="primary" data-testid="register-manifest-url">
            <CommandIcon name="search" />
            Review
          </button>
        </div>
        {status.message ? (
          <p className={`app-store-status ${status.state}`} data-testid="app-store-status">
            {status.message}
          </p>
        ) : null}
      </form>

      <form className="manifest-url-form" onSubmit={(event) => void loadPackage(event)}>
        <label htmlFor="package-uri">Drive package manifest</label>
        <div className="manifest-url-row">
          <input
            id="package-uri"
            value={packageUri}
            onChange={(event) => setPackageUri(event.currentTarget.value)}
            placeholder="Apps:/com.example.app/1/winnow-manifest.json"
            data-testid="drive-package-uri-input"
          />
          <button type="submit" className="primary" data-testid="register-drive-package">
            <CommandIcon name="fileOpen" />
            Review package
          </button>
        </div>
      </form>

      {pendingCandidate ? (
        <section className="permission-review" data-testid="permission-review">
          <div className="permission-review-copy">
            <strong>{pendingCandidate.manifest.name}</strong>
            <span className="install-mode" data-testid="install-mode">
              {pendingExistingApp ? `Update ${pendingExistingApp.version} to ${pendingCandidate.manifest.version}` : "New install"}
            </span>
            <span className="install-mode" data-testid="install-source">
              {"source" in pendingCandidate && pendingCandidate.source.launchMode === "drive-package"
                ? "Drive package with byte verification"
                : "URL app with origin trust"}
            </span>
            <span>{pendingCandidate.manifest.publisher.name}</span>
            <code>{pendingCandidate.manifest.id}</code>
          </div>
          <div className="permission-list" aria-label="Requested permissions">
            {pendingCandidate.manifest.permissions.length ? (
              pendingCandidate.manifest.permissions.map((permission) => (
                <span className="permission-pill" key={permission}>
                  {permission}
                </span>
              ))
            ) : (
              <span className="permission-pill">No OS permissions</span>
            )}
          </div>
          <div className="permission-actions">
            <button type="button" onClick={() => setPendingCandidate(null)} data-testid="deny-manifest-permissions">
              <CommandIcon name="close" />
              Cancel
            </button>
            <button type="button" className="primary" onClick={() => void approvePending()} data-testid="approve-manifest-permissions">
              <CommandIcon name="check" />
              Approve
            </button>
          </div>
        </section>
      ) : null}

      <section className="registered-apps" aria-label="Registered apps">
        <h3>Registered apps</h3>
        {apps.length ? (
          <div className="app-list">
            {apps.map((app) => (
              <article className="app-list-item" key={app.id} data-testid={`app-store-app-${app.id}`}>
                <AppIcon appId={app.id} size={48} />
                <div className="app-list-text">
                  <strong>{app.name}</strong>
                  <span>{app.description}</span>
                  <code>{app.id}</code>
                </div>
                <button
                  type="button"
                  onClick={() => void launch(app)}
                  disabled={app.kind === "system-module"}
                  data-testid={`launch-app-${app.id}`}
                >
                  <CommandIcon name="launch" />
                  Launch
                </button>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">No apps registered.</p>
        )}
      </section>
    </div>
  );
}
