export interface ThemeTokens {
  mode: "light" | "dark";
  accent: string;
  colors: {
    bg: string;
    surface: string;
    text: string;
    subtext: string;
    border: string;
    accent: string;
    danger: string;
  };
  radius: { sm: number; md: number; lg: number };
  density: "comfortable" | "compact";
  motion: "full" | "reduced";
  fontFamily: string;
}

export type LaunchContext =
  | { reason: "user-launch" }
  | { reason: "file-open"; uri: string; mimeType?: string }
  | { reason: "command"; commandId: string; args?: Record<string, unknown> }
  | { reason: "reopen-session"; previousWindowId: string };

export interface WriteOptions {
  baseVersionId?: string;
  createParents?: boolean;
  ifAbsent?: boolean;
}

export interface DeleteOptions {
  baseVersionId?: string;
  recursive?: boolean;
}

export interface MoveOptions {
  baseVersionId?: string;
  overwrite?: boolean;
}

export interface VfsFileInfo {
  uri: string;
  name: string;
  kind: "file" | "directory";
  size: number;
  updatedAt: string;
  versionId: string;
}

export interface CanvasInfo {
  width: number;
  height: number;
  dpr: number;
}

export type CanvasCommand =
  | { op: "clear"; color: string }
  | {
      op: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      fill?: string;
      stroke?: string;
      lineWidth?: number;
      radius?: number;
    }
  | {
      op: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      lineWidth?: number;
    }
  | {
      op: "polyline";
      points: Array<{ x: number; y: number }>;
      stroke: string;
      lineWidth?: number;
    }
  | {
      op: "text";
      text: string;
      x: number;
      y: number;
      color: string;
      font: string;
      align?: "left" | "center" | "right";
      baseline?: "top" | "middle" | "bottom" | "alphabetic";
      maxWidth?: number;
    };

export interface CanvasPointerEvent {
  event: "pointerdown" | "pointermove" | "pointerup";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasKeyEvent {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

export interface OsError {
  code:
    | "permission_denied"
    | "not_found"
    | "invalid_request"
    | "conflict"
    | "quota_exceeded"
    | "storage_unavailable"
    | "unsupported_api"
    | "payload_too_large"
    | "rate_limited"
    | "timeout"
    | "internal_error";
  message: string;
  details?: unknown;
}
