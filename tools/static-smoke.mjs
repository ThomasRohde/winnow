import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const artifact = path.join(root, ".deploy", "here-now");
const textExtensions = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".map"]);
const failures = [];

await mustExist(path.join(artifact, "index.html"), "composed shell index.html is missing");
await mustExist(path.join(artifact, "apps", "notepad", "index.html"), "composed Notepad index.html is missing");
await mustNotExist(path.join(artifact, "apps", "calculator", "adapter.js"), "Calculator must be deployed independently, not bundled into the shell artifact");
for (const icon of ["winnow-os", "settings", "notepad", "files", "docs", "tasks", "app-store", "calculator"]) {
  await mustExist(path.join(artifact, "assets", "icons", `${icon}-256.png`), `${icon} icon is missing from the shell artifact`);
}
for (const icon of [
  "agent",
  "app-store",
  "archive",
  "calculator",
  "collection",
  "dashboard",
  "dataset",
  "document",
  "evidence",
  "files",
  "insight",
  "knowledge-base",
  "notebook",
  "notepad",
  "pipeline",
  "project",
  "report",
  "settings",
  "source",
  "tasks",
  "workflow",
  "workspace"
]) {
  await mustExist(path.join(artifact, "assets", "icons8", "fluency", `${icon}-256.png`), `Icons8 Fluency ${icon} icon is missing from the shell artifact`);
}
await mustExist(path.join(artifact, "assets", "icons8", "fluency", "icons8-fluency-manifest.json"), "Icons8 Fluency attribution manifest is missing");
await mustExist(path.join(artifact, ".herenow", "data.json"), "Site Data manifest was not copied");
await mustExist(path.join(artifact, ".herenow", "proxy.json"), "proxy manifest was not copied");

const shellHtml = await readFile(path.join(artifact, "index.html"), "utf8");
if (!shellHtml.includes("Content-Security-Policy")) failures.push("shell index.html is missing CSP meta");
if (!shellHtml.includes("connect-src 'self'")) failures.push("shell CSP must restrict connect-src to self for the composed artifact");
if (!shellHtml.includes("script-src 'self' 'wasm-unsafe-eval'")) {
  failures.push("shell CSP must allow WebAssembly compilation without allowing general unsafe-eval");
}
if (!shellHtml.includes("worker-src 'self' blob:")) failures.push("shell CSP must allow same-origin/blob workers for wasm-worker apps");
if (shellHtml.includes("/apps/calculator/")) failures.push("shell artifact must not point at a bundled Calculator path");

const proxy = JSON.parse(await readFile(path.join(artifact, ".herenow", "proxy.json"), "utf8"));
if (!proxy.proxies?.["/api/hn/*"]) failures.push("proxy manifest must expose the /api/hn/* Drive API proxy route");
if (proxy.proxies?.["/api/hn/*"]?.headers?.Authorization !== "Bearer ${WINNOW_DRIVE_TOKEN}") {
  failures.push("proxy manifest must inject WINNOW_DRIVE_TOKEN as a server-side variable placeholder");
}
if (!proxy.proxies?.["/api/hn-upload/*"]) failures.push("proxy manifest must expose the /api/hn-upload/* signed upload proxy route");
if (proxy.proxies?.["/api/hn-upload/*"]?.headers?.Authorization) {
  failures.push("signed upload proxy route must not inject Authorization");
}
await mustNotExist(path.join(artifact, "proxy.json"), "proxy manifest must stay under .herenow and not be served as a root static file");

for (const file of await walk(artifact)) {
  const relative = path.relative(artifact, file).replaceAll("\\", "/");
  if (!textExtensions.has(path.extname(file))) continue;
  const text = await readFile(file, "utf8");
  if (/https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(text)) failures.push(`${relative}: dev URL leaked into artifact`);
  if (/allow-same-origin/.test(text)) failures.push(`${relative}: iframe sandbox must not include allow-same-origin`);
  if (/HERENOW_API_KEY|HERE_NOW_API_KEY|api[_-]?key/i.test(text)) failures.push(`${relative}: API key marker leaked into artifact`);
  if (/Bearer\s+(?!\$\{WINNOW_DRIVE_TOKEN\})[A-Za-z0-9._-]{16,}/.test(text)) {
    failures.push(`${relative}: bearer token value leaked into artifact`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Static here.now artifact smoke passed.");

async function mustExist(file, message) {
  try {
    const info = await stat(file);
    if (!info.isFile()) failures.push(message);
  } catch {
    failures.push(message);
  }
}

async function mustNotExist(file, message) {
  try {
    await stat(file);
    failures.push(message);
  } catch {
    // Missing is expected.
  }
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}
