import type { ElementType } from "react";
import {
  Add20Regular,
  Alert20Regular,
  Apps20Regular,
  ArrowClockwise20Regular,
  ArrowLeft20Regular,
  ArrowRight20Regular,
  BookOpen20Regular,
  Checkmark20Regular,
  ChevronDown20Regular,
  ChevronUp20Regular,
  Color20Regular,
  DarkTheme20Regular,
  Delete20Regular,
  Dismiss20Regular,
  DocumentAdd20Regular,
  FullScreenMaximize20Regular,
  Info20Regular,
  Maximize20Regular,
  MoreHorizontal20Regular,
  Open20Regular,
  OpenFolder20Regular,
  PanelLeft20Regular,
  Power20Regular,
  Resize20Regular,
  Save20Regular,
  Search20Regular,
  Settings20Regular,
  Square20Regular,
  Subtract20Regular,
  TextDensity20Regular,
  WeatherMoon20Regular,
  Window20Regular
} from "@fluentui/react-icons";
import { icons8FluencyAsset, iconForAppId, type Icons8FluencyIconName } from "../services/icon-assets";

export type CommandIconName =
  | "add"
  | "alert"
  | "apps"
  | "back"
  | "check"
  | "chevronDown"
  | "chevronUp"
  | "clear"
  | "close"
  | "color"
  | "createDocument"
  | "darkTheme"
  | "delete"
  | "density"
  | "docs"
  | "fileOpen"
  | "forward"
  | "info"
  | "launch"
  | "maximize"
  | "menu"
  | "minimize"
  | "motion"
  | "open"
  | "power"
  | "refresh"
  | "resize"
  | "restore"
  | "save"
  | "search"
  | "settings"
  | "snapLeft"
  | "snapRight"
  | "window";

export type DomainIconName =
  | "agent"
  | "archive"
  | "collection"
  | "dashboard"
  | "dataset"
  | "document"
  | "evidence"
  | "insight"
  | "knowledgeBase"
  | "notebook"
  | "pipeline"
  | "project"
  | "report"
  | "source"
  | "workflow"
  | "workspace";

const commandIconComponents: Record<CommandIconName, ElementType> = {
  add: Add20Regular,
  alert: Alert20Regular,
  apps: Apps20Regular,
  back: ArrowLeft20Regular,
  check: Checkmark20Regular,
  chevronDown: ChevronDown20Regular,
  chevronUp: ChevronUp20Regular,
  clear: Dismiss20Regular,
  close: Dismiss20Regular,
  color: Color20Regular,
  createDocument: DocumentAdd20Regular,
  darkTheme: DarkTheme20Regular,
  delete: Delete20Regular,
  density: TextDensity20Regular,
  docs: BookOpen20Regular,
  fileOpen: OpenFolder20Regular,
  forward: ArrowRight20Regular,
  info: Info20Regular,
  launch: Open20Regular,
  maximize: Maximize20Regular,
  menu: MoreHorizontal20Regular,
  minimize: Subtract20Regular,
  motion: WeatherMoon20Regular,
  open: Open20Regular,
  power: Power20Regular,
  refresh: ArrowClockwise20Regular,
  resize: Resize20Regular,
  restore: Square20Regular,
  save: Save20Regular,
  search: Search20Regular,
  settings: Settings20Regular,
  snapLeft: PanelLeft20Regular,
  snapRight: FullScreenMaximize20Regular,
  window: Window20Regular
};

const domainAssetMap: Record<DomainIconName, Icons8FluencyIconName> = {
  agent: "agent",
  archive: "archive",
  collection: "collection",
  dashboard: "dashboard",
  dataset: "dataset",
  document: "document",
  evidence: "evidence",
  insight: "insight",
  knowledgeBase: "knowledge-base",
  notebook: "notebook",
  pipeline: "pipeline",
  project: "project",
  report: "report",
  source: "source",
  workflow: "workflow",
  workspace: "workspace"
};

export function CommandIcon({ name, className = "command-icon", size = 20 }: { name: CommandIconName; className?: string; size?: 20 | 24 }) {
  const Icon = commandIconComponents[name];
  return <Icon aria-hidden="true" className={className} fontSize={size} focusable="false" />;
}

export function DomainIcon({
  name,
  className = "domain-icon",
  size = 48
}: {
  name: DomainIconName;
  className?: string;
  size?: 20 | 24 | 48 | 64 | 96;
}) {
  const assetSize = size === 20 || size === 24 ? 48 : size;
  return <img className={className} src={icons8FluencyAsset(domainAssetMap[name], assetSize)} alt="" aria-hidden="true" width={size} height={size} />;
}

export function AppIcon({ appId, className = "domain-icon", size = 48 }: { appId: string; className?: string; size?: 20 | 24 | 48 | 64 | 96 }) {
  return <img className={className} src={iconForAppId(appId)} alt="" aria-hidden="true" width={size} height={size} />;
}
