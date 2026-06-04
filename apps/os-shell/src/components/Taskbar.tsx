import { useEffect, useState } from "react";
import { formatClock } from "../services/clock";
import { iconAssets } from "../services/icon-assets";
import { AppIcon } from "./icons";

export interface TaskbarProps {
  onOpenStart(): void;
  onOpenSettings(): void;
  onOpenAppStore(): void;
  onOpenFileExplorer(): void;
  onOpenTaskManager(): void;
  onOpenDocumentation(): void;
  onOpenQuickSettings(): void;
  onLaunchNotepad(): void;
  onLaunchCalculator(): void;
  canLaunchNotepad: boolean;
  canLaunchCalculator: boolean;
  isNotepadRunning: boolean;
  isCalculatorRunning: boolean;
  startOpen: boolean;
  quickSettingsOpen: boolean;
  notificationCount: number;
}

export function Taskbar({
  onOpenStart,
  onOpenSettings,
  onOpenAppStore,
  onOpenFileExplorer,
  onOpenTaskManager,
  onOpenDocumentation,
  onOpenQuickSettings,
  onLaunchNotepad,
  onLaunchCalculator,
  canLaunchNotepad,
  canLaunchCalculator,
  isNotepadRunning,
  isCalculatorRunning,
  startOpen,
  quickSettingsOpen,
  notificationCount
}: TaskbarProps) {
  const [now, setNow] = useState(() => new Date());
  const clock = formatClock(now, {
    locales: navigator.languages.length > 0 ? navigator.languages : navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
  });

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <footer className="taskbar" data-testid="taskbar">
      <span aria-hidden="true" />

      <div className="taskbar-cluster center">
        <button
          type="button"
          className={`taskbar-button start-button ${startOpen ? "is-open" : ""}`}
          onClick={onOpenStart}
          data-testid="start-button"
          aria-label="Start"
          aria-expanded={startOpen}
        >
          <img className="taskbar-icon" src={iconAssets.winnow} alt="" aria-hidden="true" />
        </button>

        <span className="taskbar-divider" aria-hidden="true" />

        <button type="button" className="taskbar-button" onClick={onOpenSettings} data-testid="open-settings">
          <AppIcon appId="system.settings" className="taskbar-icon" size={24} />
          <span>Settings</span>
        </button>
        <button type="button" className="taskbar-button" onClick={onOpenAppStore} data-testid="open-app-store">
          <AppIcon appId="system.app-store" className="taskbar-icon" size={24} />
          <span>Apps</span>
        </button>
        <button type="button" className="taskbar-button" onClick={onOpenFileExplorer} data-testid="open-file-explorer">
          <AppIcon appId="system.file-explorer" className="taskbar-icon" size={24} />
          <span>Files</span>
        </button>
        <button type="button" className="taskbar-button" onClick={onOpenTaskManager} data-testid="open-task-manager">
          <AppIcon appId="system.task-manager" className="taskbar-icon" size={24} />
          <span>Tasks</span>
        </button>
        <button type="button" className="taskbar-button" onClick={onOpenDocumentation} data-testid="open-documentation">
          <AppIcon appId="system.documentation" className="taskbar-icon" size={24} />
          <span>Docs</span>
        </button>
        <button
          type="button"
          className={`taskbar-button ${isNotepadRunning ? "has-indicator" : ""}`}
          onClick={onLaunchNotepad}
          disabled={!canLaunchNotepad}
          data-testid="launch-notepad"
        >
          <AppIcon appId="com.winnow.notepad" className="taskbar-icon" size={24} />
          <span>Notepad</span>
        </button>
        <button
          type="button"
          className={`taskbar-button ${isCalculatorRunning ? "has-indicator" : ""}`}
          onClick={onLaunchCalculator}
          disabled={!canLaunchCalculator}
          data-testid="launch-calculator"
        >
          <AppIcon appId="com.winnow.calculator" className="taskbar-icon" size={24} />
          <span>Calculator</span>
        </button>
      </div>

      <div className="taskbar-cluster tray">
        <button
          type="button"
          className={`tray-button ${quickSettingsOpen ? "is-open" : ""}`}
          onClick={onOpenQuickSettings}
          data-testid="open-quick-settings"
          aria-label={clock.ariaLabel}
          title={clock.title}
          aria-expanded={quickSettingsOpen}
        >
          <time className="clock" dateTime={now.toISOString()}>
            <span className="time" data-testid="local-time">
              {clock.time}
            </span>
            <span className="date" data-testid="local-date">
              {clock.date}
            </span>
            <span className="zone" data-testid="time-zone">
              {clock.zone} {clock.offset}
            </span>
            <span className="visually-hidden" data-testid="iana-time-zone">
              {clock.timeZone}
            </span>
          </time>
          {notificationCount > 0 ? (
            <span className="notification-count" data-testid="notification-count">
              {notificationCount}
            </span>
          ) : null}
        </button>
      </div>
    </footer>
  );
}
