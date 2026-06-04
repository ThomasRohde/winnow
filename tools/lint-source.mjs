import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const extensions = new Set([".ts", ".tsx", ".js", ".mjs", ".html", ".css", ".json", ".md"]);
const skipped = new Set([".git", "node_modules", "dist", "coverage", ".vite", ".deploy", "test-results", "playwright-report"]);
const failures = [];

const rules = [
  {
    name: "no dangerouslySetInnerHTML",
    test: (file, text) => isCheckedSource(file) && text.includes("dangerouslySetInnerHTML"),
    message: "Render untrusted text as textContent/escaped JSX; dangerouslySetInnerHTML is not allowed in this slice."
  },
  {
    name: "no event.origin trust",
    test: (file, text) => isCheckedSource(file) && text.includes("event.origin"),
    message: "Sandboxed iframe origin is null; bridge identity must use event.source + port + sessionSecret."
  },
  {
    name: "allow-scripts-only iframe sandbox",
    test: (file, text) => isCheckedSource(file) && text.includes("allow-same-origin"),
    message: "Untrusted iframe sandbox must not include allow-same-origin."
  },
  {
    name: "no here.now browser secrets",
    test: (file, text) => isCheckedSource(file) && /drv_live_|HERE_NOW_API_KEY|HERENOW_API_KEY|api[_-]?key/i.test(text),
    message: "Deploy/admin secrets must not appear in browser source or config."
  }
];

for (const file of await walk(root)) {
  const text = await readFile(file, "utf8");
  const relative = path.relative(root, file);
  for (const rule of rules) {
    if (rule.test(relative, text)) {
      failures.push(`${relative}: ${rule.name}: ${rule.message}`);
    }
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Source lint passed.");

function isCheckedSource(file) {
  return (
    !file.endsWith(".md") &&
    file !== path.join("tools", "lint-source.mjs") &&
    file !== path.join("tools", "static-smoke.mjs") &&
    file !== path.join("tools", "calculator-static-smoke.mjs") &&
    file !== path.join("tools", "live-private-smoke.mjs") &&
    file !== path.join("tools", "public-demo-smoke.mjs")
  );
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (skipped.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else if (extensions.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}
