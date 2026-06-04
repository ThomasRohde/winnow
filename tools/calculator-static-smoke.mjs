import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const artifact = path.join(root, "apps", "calculator-go", "dist");
const failures = [];

await mustExist(path.join(artifact, "index.html"), "Calculator landing page is missing");
await mustExist(path.join(artifact, "adapter.js"), "Calculator worker adapter is missing");
await mustExist(path.join(artifact, "calculator.wasm"), "Calculator WASM module is missing");
await mustExist(path.join(artifact, "winnow-manifest.json"), "Calculator WinNow manifest is missing");

const manifest = JSON.parse(await readFile(path.join(artifact, "winnow-manifest.json"), "utf8"));
if (manifest.id !== "com.winnow.calculator") failures.push("Calculator manifest id changed unexpectedly");
if (manifest.kind !== "wasm-worker") failures.push("Calculator manifest must stay wasm-worker");
if (manifest.entry?.url !== `adapter.js?v=${manifest.version}`) failures.push("Calculator manifest entry must be versioned and relative for independent hosting");
if (manifest.window?.resizable !== false) failures.push("Calculator wasm-worker window must stay fixed-size");
if (manifest.permissions?.join(",") !== "window:control:self") failures.push("Calculator should only request window:control:self");

const adapter = await readFile(path.join(artifact, "adapter.js"), "utf8");
if (!adapter.includes("globalThis.Go = class")) failures.push("Calculator adapter must include the Go WASM runtime");
if (/HERENOW_API_KEY|HERE_NOW_API_KEY|WINNOW_DRIVE_TOKEN|api[_-]?key/i.test(adapter)) failures.push("Calculator adapter contains a secret marker");
if (/Authorization/i.test(adapter)) failures.push("Calculator adapter must not construct Authorization headers");

for (const file of await walk(artifact)) {
  const relative = path.relative(artifact, file).replaceAll("\\", "/");
  if (![".html", ".js", ".json", ".txt", ".map"].includes(path.extname(file))) continue;
  const text = await readFile(file, "utf8");
  if (/https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(text)) failures.push(`${relative}: dev URL leaked into Calculator artifact`);
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Calculator static artifact smoke passed.");

async function mustExist(file, message) {
  try {
    const info = await stat(file);
    if (!info.isFile()) failures.push(message);
  } catch {
    failures.push(message);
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
