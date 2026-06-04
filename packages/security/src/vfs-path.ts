export type KnownVfsScheme = "Desktop" | "Documents" | "Downloads" | "Pictures" | "AppData" | "Apps" | "System";

export interface NormalizeVfsOptions {
  appId: string;
  allowCrossApp?: boolean;
}

export interface NormalizedVfsUri {
  scheme: KnownVfsScheme;
  relPath: string;
  drivePath: string;
}

const knownSchemes = new Set<KnownVfsScheme>([
  "Desktop",
  "Documents",
  "Downloads",
  "Pictures",
  "AppData",
  "Apps",
  "System"
]);

const driveRoots: Record<KnownVfsScheme, string> = {
  Desktop: "/winnow/users/default/Desktop",
  Documents: "/winnow/users/default/Documents",
  Downloads: "/winnow/users/default/Downloads",
  Pictures: "/winnow/users/default/Pictures",
  AppData: "/winnow/appdata",
  Apps: "/winnow/apps",
  System: "/winnow/system"
};

export class VfsPathError extends Error {
  readonly code = "invalid_request";

  constructor(message: string) {
    super(message);
    this.name = "VfsPathError";
  }
}

export function normalizeVfsUri(uri: string, options: NormalizeVfsOptions): NormalizedVfsUri {
  rejectControls(uri);

  const match = /^([A-Za-z][A-Za-z0-9]*):\/(.*)$/.exec(uri);
  if (!match) {
    throw new VfsPathError("VFS URI must use Scheme:/path form.");
  }

  const scheme = match[1] as KnownVfsScheme;
  if (!knownSchemes.has(scheme)) {
    throw new VfsPathError(`Unknown VFS scheme: ${match[1]}.`);
  }

  const rawRest = match[2];
  if (rawRest.includes("\\")) {
    throw new VfsPathError("Backslashes are not valid VFS separators.");
  }

  const decoded = decodeOnceStrict(rawRest);
  rejectControls(decoded);
  if (decoded.includes("\\")) {
    throw new VfsPathError("Backslashes are not valid VFS separators.");
  }

  const normalized = decoded.normalize("NFC");
  if (normalized === "") {
    const drivePath = driveRoots[scheme];
    if (!drivePath.startsWith("/winnow/")) {
      throw new VfsPathError("VFS path escaped the WinNow Drive prefix.");
    }
    return { scheme, relPath: "", drivePath };
  }

  const segments = normalized.split("/");
  if (segments.length === 0 || segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new VfsPathError("VFS paths cannot contain empty, current, or parent segments.");
  }

  if ((scheme === "AppData" || scheme === "Apps") && segments.length === 0) {
    throw new VfsPathError(`${scheme} paths require an app id segment.`);
  }

  if ((scheme === "AppData" || scheme === "Apps") && !options.allowCrossApp && segments[0] !== options.appId) {
    throw new VfsPathError(`${scheme} path escapes the caller app namespace.`);
  }

  const relPath = segments.join("/");
  const drivePath = `${driveRoots[scheme]}/${relPath}`;
  if (!drivePath.startsWith("/winnow/")) {
    throw new VfsPathError("VFS path escaped the WinNow Drive prefix.");
  }

  return { scheme, relPath, drivePath };
}

function rejectControls(value: string): void {
  if (/[\x00-\x1F]/u.test(value)) {
    throw new VfsPathError("Control characters are not allowed in VFS URIs.");
  }
}

function decodeOnceStrict(value: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    throw new VfsPathError("VFS URI contains invalid percent encoding.");
  }

  let decodedTwice: string;
  try {
    decodedTwice = decodeURIComponent(decoded);
  } catch {
    throw new VfsPathError("VFS URI contains invalid nested percent encoding.");
  }

  if (decodedTwice !== decoded) {
    throw new VfsPathError("VFS URI must not rely on double percent decoding.");
  }

  return decoded;
}
