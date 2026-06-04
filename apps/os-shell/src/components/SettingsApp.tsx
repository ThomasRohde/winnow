import type { ThemeTokens } from "@winnow/os-api";
import { useEffect, useState } from "react";
import { accentPresets, darkTheme, defaultTheme, withAccent } from "../services/theme";
import { CommandIcon } from "./icons";

export interface SettingsAppProps {
  theme: ThemeTokens;
  onThemeChange(theme: ThemeTokens): void;
  onOpenAppStore(): void;
  onOpenDocumentation(): void;
}

type SettingsSection = "personalization" | "apps" | "developer" | "about";

export function SettingsApp({ theme, onThemeChange, onOpenAppStore, onOpenDocumentation }: SettingsAppProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>("personalization");
  const [showAbout, setShowAbout] = useState(false);

  useEffect(() => {
    if (!showAbout) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowAbout(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showAbout]);

  return (
    <div className="settings-app" data-testid="settings-app">
      <nav className="settings-nav" aria-label="Settings sections">
        <button
          type="button"
          className={activeSection === "personalization" ? "is-active" : ""}
          onClick={() => setActiveSection("personalization")}
          data-testid="settings-tab-personalization"
        >
          <CommandIcon name="color" />
          Personalization
        </button>
        <button
          type="button"
          className={activeSection === "apps" ? "is-active" : ""}
          onClick={() => setActiveSection("apps")}
          data-testid="settings-tab-apps"
        >
          <CommandIcon name="apps" />
          Apps
        </button>
        <button
          type="button"
          className={activeSection === "developer" ? "is-active" : ""}
          onClick={() => setActiveSection("developer")}
          data-testid="settings-tab-developer"
        >
          <CommandIcon name="settings" />
          Developer
        </button>
        <button
          type="button"
          className={activeSection === "about" ? "is-active" : ""}
          onClick={() => setActiveSection("about")}
          data-testid="settings-tab-about"
        >
          <CommandIcon name="info" />
          About
        </button>
      </nav>
      <main className="settings-content">
        {activeSection === "personalization" ? (
        <section data-testid="settings-panel-personalization">
          <h2>Personalization</h2>
          <p className="section-hint">Make WinNow feel like yours — appearance updates live across the desktop.</p>

          <div className="setting-row">
            <div className="label">
              <strong>Appearance</strong>
              <span>Switch between a bright or dark surface.</span>
            </div>
            <div className="segmented" role="group" aria-label="Theme">
              <button
                type="button"
                className={theme.mode === "light" ? "is-active" : ""}
                onClick={() => onThemeChange(withAccent(defaultTheme, theme.accent))}
              >
                Light
              </button>
              <button
                type="button"
                className={theme.mode === "dark" ? "is-active" : ""}
                onClick={() => onThemeChange(withAccent(darkTheme, theme.accent))}
                data-testid="theme-dark"
              >
                Dark
              </button>
            </div>
          </div>

          <div className="setting-row">
            <div className="label">
              <strong>Accent color</strong>
              <span>Recolors the wallpaper, highlights, and controls.</span>
            </div>
            <div className="swatches" role="group" aria-label="Accent color">
              {accentPresets.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`swatch ${theme.accent.toLowerCase() === color.toLowerCase() ? "is-active" : ""}`}
                  style={{ background: color }}
                  aria-label={`Accent ${color}`}
                  aria-pressed={theme.accent.toLowerCase() === color.toLowerCase()}
                  onClick={() => onThemeChange(withAccent(theme, color))}
                />
              ))}
            </div>
          </div>
        </section>
        ) : null}

        {activeSection === "apps" ? (
        <section data-testid="settings-panel-apps">
          <h2>Apps</h2>
          <p className="section-hint">Review registered apps and manifest updates.</p>
          <div className="setting-row">
            <div className="label">
              <strong>App Store</strong>
              <span>Registered iframe and worker apps.</span>
            </div>
            <button type="button" className="primary" onClick={onOpenAppStore} data-testid="open-app-store-from-apps">
              <CommandIcon name="apps" />
              Open App Store
            </button>
          </div>
        </section>
        ) : null}

        {activeSection === "developer" ? (
        <section data-testid="settings-panel-developer">
          <h2>Developer</h2>
          <p className="section-hint">Tools for building, registering, and launching WinNow apps.</p>
          <div className="setting-row">
            <div className="label">
              <strong>Manifest registration</strong>
              <span>HTTP(S) manifests require review before install or update.</span>
            </div>
            <button type="button" className="primary" onClick={onOpenAppStore} data-testid="open-app-store-from-settings">
              <CommandIcon name="apps" />
              Open App Store
            </button>
          </div>
          <div className="setting-row">
            <div className="label">
              <strong>Developer documentation</strong>
              <span>App manifests, host model, SDKs, and OS API reference.</span>
            </div>
            <button type="button" className="primary" onClick={onOpenDocumentation} data-testid="open-documentation-from-settings">
              <CommandIcon name="docs" />
              Open Documentation
            </button>
          </div>
          <div className="setting-row">
            <div className="label">
              <strong>Runtime mode</strong>
              <span>Storage drivers are selected before shell boot.</span>
            </div>
            <code className="setting-value">{import.meta.env.VITE_WINNOW_RUNTIME_MODE ?? "local"}</code>
          </div>
        </section>
        ) : null}

        {activeSection === "about" ? (
        <section data-testid="settings-panel-about">
          <h2>About</h2>
          <p className="section-hint">Version, licensing, and third-party credits for this WinNow build.</p>
          <div className="setting-row">
            <div className="label">
              <strong>WinNow OS</strong>
              <span>Browser desktop shell with independent iframe and WASM apps.</span>
            </div>
            <button type="button" className="primary" onClick={() => setShowAbout(true)} data-testid="open-about-dialog">
              <CommandIcon name="info" />
              Open About
            </button>
          </div>
          <div className="setting-row">
            <div className="label">
              <strong>License</strong>
              <span>WinNow OS source is licensed under the MIT License.</span>
            </div>
            <code className="setting-value">MIT</code>
          </div>
        </section>
        ) : null}
      </main>
      {showAbout ? <AboutDialog onClose={() => setShowAbout(false)} /> : null}
    </div>
  );
}

function AboutDialog({ onClose }: { onClose(): void }) {
  return (
    <div className="about-dialog-backdrop" role="presentation" onMouseDown={onClose} data-testid="about-dialog">
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div className="about-mark" aria-hidden="true">
            <CommandIcon name="info" size={24} />
          </div>
          <div>
            <h2 id="about-dialog-title">About WinNow OS</h2>
            <p>Version 0.1.0</p>
          </div>
          <button type="button" className="about-close" onClick={onClose} aria-label="Close About dialog" data-testid="close-about-dialog">
            <CommandIcon name="close" />
          </button>
        </header>

        <div className="about-dialog-body">
          <section>
            <h3>License</h3>
            <p>WinNow OS is licensed under the MIT License.</p>
            <p>Copyright (c) 2026 Thomas Klok Rohde.</p>
          </section>

          <section>
            <h3>Attributions</h3>
            <ul>
              <li>
                Icons8 Fluency Color icons by{" "}
                <a href="https://icons8.com" target="_blank" rel="noreferrer">
                  Icons8
                </a>
                .
              </li>
              <li>Command icons are provided by Fluent UI React Icons.</li>
              <li>WinNow OS application icons and shell artwork are original project assets.</li>
            </ul>
          </section>

          <section>
            <h3>Security model</h3>
            <p>Apps launch through sandboxed iframe or worker hosts and talk to the shell through the WinNow OS API.</p>
          </section>
        </div>

        <footer>
          <button type="button" className="primary" onClick={onClose} data-testid="close-about-dialog-primary">
            Close
          </button>
        </footer>
      </section>
    </div>
  );
}
