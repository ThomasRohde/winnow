import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const artifact = path.join(root, ".deploy", "here-now-public-demo");
const textExtensions = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".map"]);
const failures = [];

await mustExist(path.join(artifact, "index.html"), "public-demo shell index.html is missing");
await mustExist(path.join(artifact, "apps", "notepad", "index.html"), "public-demo Notepad index.html is missing");
await mustNotExist(path.join(artifact, "apps", "calculator", "adapter.js"), "public-demo Calculator must not be bundled into the shell artifact");
for (const icon of ["winnow-os", "settings", "notepad", "files", "docs", "tasks", "app-store", "calculator"]) {
  await mustExist(path.join(artifact, "assets", "icons", `${icon}-256.png`), `${icon} icon is missing from the public-demo artifact`);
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
  await mustExist(path.join(artifact, "assets", "icons8", "fluency", `${icon}-256.png`), `Icons8 Fluency ${icon} icon is missing from the public-demo artifact`);
}
await mustExist(path.join(artifact, "assets", "icons8", "fluency", "icons8-fluency-manifest.json"), "Icons8 Fluency attribution manifest is missing");
await mustExist(path.join(artifact, ".herenow", "data.json"), "public-demo Site Data shape manifest was not copied");
await mustNotExist(path.join(artifact, ".herenow", "proxy.json"), "public-demo artifact must not include private Drive proxy config");

const shellHtml = await readFile(path.join(artifact, "index.html"), "utf8");
if (!shellHtml.includes("Content-Security-Policy")) failures.push("public-demo shell index.html is missing CSP meta");
if (!shellHtml.includes("connect-src 'self'")) failures.push("public-demo CSP must keep connect-src restricted to self");
if (!shellHtml.includes("worker-src 'self' blob:")) failures.push("public-demo CSP must allow same-origin/blob workers");
if (shellHtml.includes("/apps/calculator/")) failures.push("public-demo artifact must not point at a bundled Calculator path");

for (const file of await walk(artifact)) {
  const relative = path.relative(artifact, file).replaceAll("\\", "/");
  if (!textExtensions.has(path.extname(file))) continue;
  const text = await readFile(file, "utf8");
  if (/https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(text)) failures.push(`${relative}: dev URL leaked into public-demo artifact`);
  if (/allow-same-origin/.test(text)) failures.push(`${relative}: iframe sandbox must not include allow-same-origin`);
  if (/WINNOW_DRIVE_TOKEN|HERENOW_API_KEY|HERE_NOW_API_KEY|api[_-]?key/i.test(text)) {
    failures.push(`${relative}: secret marker leaked into public-demo artifact`);
  }
  if (/Bearer\s+[A-Za-z0-9._-]{16,}/.test(text)) failures.push(`${relative}: bearer token value leaked into public-demo artifact`);
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Public-demo static artifact smoke passed.");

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
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}
