import type { ShellNotification } from "../services/notifications";
import type { ThemeTokens } from "@winnow/os-api";
import { CommandIcon } from "./icons";

export interface QuickSettingsPanelProps {
  theme: ThemeTokens;
  notifications: ShellNotification[];
  onToggleTheme(): void;
  onToggleDensity(): void;
  onToggleMotion(): void;
  onCreateTestNotification(): void;
  onClearNotifications(): void;
}

export function QuickSettingsPanel({
  theme,
  notifications,
  onToggleTheme,
  onToggleDensity,
  onToggleMotion,
  onCreateTestNotification,
  onClearNotifications
}: QuickSettingsPanelProps) {
  return (
    <section className="quick-settings-panel" data-testid="quick-settings-panel" aria-label="Quick settings">
      <div className="quick-settings-grid">
        <button type="button" onClick={onToggleTheme} data-testid="quick-toggle-theme">
          <CommandIcon name={theme.mode === "dark" ? "darkTheme" : "color"} />
          <strong>{theme.mode === "dark" ? "Dark" : "Light"}</strong>
          <span>Theme</span>
        </button>
        <button type="button" onClick={onToggleDensity} data-testid="quick-toggle-density">
          <CommandIcon name="density" />
          <strong>{theme.density === "compact" ? "Compact" : "Comfort"}</strong>
          <span>Density</span>
        </button>
        <button type="button" onClick={onToggleMotion} data-testid="quick-toggle-motion">
          <CommandIcon name="motion" />
          <strong>{theme.motion === "reduced" ? "Reduced" : "Full"}</strong>
          <span>Motion</span>
        </button>
        <button type="button" onClick={onCreateTestNotification} data-testid="quick-test-notification">
          <CommandIcon name="alert" />
          <strong>Notify</strong>
          <span>Test toast</span>
        </button>
      </div>

      <section className="notification-center" aria-label="Notifications" data-testid="notification-center">
        <header>
          <h2>Notifications</h2>
          <button type="button" onClick={onClearNotifications} disabled={notifications.length === 0} data-testid="clear-notifications">
            <CommandIcon name="clear" />
            Clear
          </button>
        </header>
        <div className="notification-list">
          {notifications.length ? (
            notifications.map((notification) => (
              <article className="notification-item" key={notification.id}>
                <strong>{notification.title}</strong>
                {notification.body ? <span>{notification.body}</span> : null}
                <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
              </article>
            ))
          ) : (
            <p className="empty-state">No notifications.</p>
          )}
        </div>
      </section>
    </section>
  );
}
