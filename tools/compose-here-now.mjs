import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const publicDemo = process.argv.includes("--public-demo");
const target = path.join(root, ".deploy", publicDemo ? "here-now-public-demo" : "here-now");
const notepadBase = "/apps/notepad/";
const privateDriveId = publicDemo ? "" : resolvePrivateDriveId();
const calculatorManifestUrl = resolveCalculatorManifestUrl();

run("pnpm", ["--dir", "apps/examples-notepad", "exec", "vite", "build", "--base", notepadBase]);
run("pnpm", ["--filter", "@winnow/os-shell", "build"], {
  VITE_NOTEPAD_URL: notepadBase,
  ...(calculatorManifestUrl ? { VITE_CALCULATOR_MANIFEST_URL: calculatorManifestUrl } : {}),
  ...(publicDemo
    ? { VITE_WINNOW_RUNTIME_MODE: "public-demo" }
    : { VITE_WINNOW_RUNTIME_MODE: "private", VITE_WINNOW_DRIVE_ID: privateDriveId })
});

assertInsideWorkspace(target);
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(path.join(root, "apps", "os-shell", "dist"), target, { recursive: true });
copyHereNowManifests();

const notepadTarget = path.join(target, "apps", "notepad");
mkdirSync(notepadTarget, { recursive: true });
cpSync(path.join(root, "apps", "examples-notepad", "dist"), notepadTarget, { recursive: true });

hardenShellIndex(path.join(target, "index.html"));
hardenNotepadIndex(path.join(notepadTarget, "index.html"));

function run(command, args, env = {}) {
  const invocation = commandInvocation(command, args);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed with exit code ${result.status}.`);
  }
}

function commandInvocation(command, args) {
  if (process.platform === "win32" && command === "pnpm") {
    return { command: process.env.ComSpec ?? "cmd.exe", args: ["/d", "/s", "/c", command, ...args] };
  }
  return { command, args };
}

function hardenShellIndex(file) {
  let html = readFileSync(file, "utf8");
  const calculatorOrigin = calculatorManifestUrl ? new URL(calculatorManifestUrl).origin : "";
  html = html.replace(/connect-src [^;]+;/, `connect-src 'self'${calculatorOrigin ? ` ${calculatorOrigin}` : ""};`);
  html = html.replace(/frame-src [^;]+;/, "frame-src 'self' blob:;");
  writeFileSync(file, html);
}

function hardenNotepadIndex(file) {
  let html = readFileSync(file, "utf8");
  let inlineScript = "";
  html = html.replace(/connect-src [^;]+;/, "connect-src 'none';");
  html = html.replace(/script-src [^;]+;/, "script-src 'unsafe-inline';");
  html = html.replace(/style-src [^;]+;/, "style-src 'unsafe-inline';");
  html = html.replace(/\s*<link rel="(?:icon|apple-touch-icon)"[^>]*>\n?/g, "");
  html = html.replace(/\s*<link rel="modulepreload"[^>]*>\n?/g, "");
  html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src) => {
    inlineScript = readFileSync(assetPathFromPublicPath(src), "utf8").replaceAll("</script", "<\\/script");
    return "";
  });
  html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href) => {
    const css = readFileSync(assetPathFromPublicPath(href), "utf8").replaceAll("</style", "<\\/style");
    return `<style>${css}</style>`;
  });
  if (inlineScript) html = html.replace("</body>", () => `    <script>${inlineScript}</script>\n  </body>`);
  writeFileSync(file, html);
}

function assetPathFromPublicPath(publicPath) {
  return path.join(target, publicPath.replace(/^\/+/, ""));
}

function copyHereNowManifests() {
  const manifestSource = path.join(root, ".herenow");
  const manifestTarget = path.join(target, ".herenow");
  mkdirSync(manifestTarget, { recursive: true });
  for (const file of publicDemo ? ["data.json"] : ["data.json", "proxy.json"]) {
    cpSync(path.join(manifestSource, file), path.join(manifestTarget, file));
  }
}

function assertInsideWorkspace(candidate) {
  const relative = path.relative(root, candidate);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to write outside the workspace: ${candidate}`);
  }
}

function resolvePrivateDriveId() {
  const configured = process.env.VITE_WINNOW_DRIVE_ID?.trim();
  if (configured) return configured;
  try {
    const fileValue = readFileSync(path.join(root, ".herenow", "drive-id.txt"), "utf8").trim();
    if (fileValue) return fileValue;
  } catch {
    // The explicit error below keeps private builds fail-closed.
  }
  throw new Error("Private here.now build requires VITE_WINNOW_DRIVE_ID or .herenow/drive-id.txt.");
}

function resolveCalculatorManifestUrl() {
  const configured = process.env.VITE_CALCULATOR_MANIFEST_URL?.trim();
  if (configured) return assertHttpUrl(configured, "VITE_CALCULATOR_MANIFEST_URL");
  try {
    const fileValue = readFileSync(path.join(root, ".herenow", "calculator-manifest-url.txt"), "utf8").trim();
    if (fileValue) return assertHttpUrl(fileValue, ".herenow/calculator-manifest-url.txt");
  } catch {
    // Calculator is now an independently deployed app; shell builds can omit it.
  }
  return "";
}

function assertHttpUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be an absolute HTTP(S) URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${label} must use HTTP or HTTPS.`);
  }
  return url.toString();
}
