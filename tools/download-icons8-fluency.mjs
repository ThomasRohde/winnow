import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const targetDir = path.join(root, "apps", "os-shell", "public", "assets", "icons8", "fluency");
const sizes = [48, 64, 96, 256];

const icons = [
  ["app-store", "shopping-bag", "App Store"],
  ["archive", "archive", "Archive"],
  ["calculator", "calculator", "Calculator"],
  ["collection", "opened-folder", "Collection"],
  ["dashboard", "analytics", "Dashboard"],
  ["dataset", "database", "Dataset"],
  ["document", "document", "Document"],
  ["evidence", "microscope", "Evidence"],
  ["files", "opened-folder", "File Explorer"],
  ["insight", "light-on", "Insight"],
  ["knowledge-base", "books", "Knowledge Base"],
  ["notebook", "journal", "Notebook"],
  ["notepad", "notepad", "Notepad"],
  ["pipeline", "hub", "Pipeline"],
  ["project", "briefcase", "Project"],
  ["report", "report-card", "Report"],
  ["settings", "settings", "Settings"],
  ["source", "database", "Source"],
  ["tasks", "task-planning", "Task Manager"],
  ["workflow", "flow-chart", "Workflow"],
  ["workspace", "window", "Workspace"],
  ["agent", "robot", "Agent"]
];

await mkdir(targetDir, { recursive: true });

const manifest = {
  provider: "Icons8",
  style: "Fluency Color",
  source: "https://icons8.com/l/fluency-system/",
  note: "Bundled locally so WinNow does not request icon CDN assets at runtime.",
  icons: []
};

for (const [name, slug, label] of icons) {
  for (const size of sizes) {
    const url = `https://img.icons8.com/fluency/${size}/${slug}.png`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("image/png")) throw new Error(`Expected PNG for ${url}, got ${contentType}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
      throw new Error(`Downloaded asset is not a PNG: ${url}`);
    }
    await writeFile(path.join(targetDir, `${name}-${size}.png`), bytes);
  }
  manifest.icons.push({
    name,
    label,
    slug,
    sourceUrl: `https://icons8.com/icon/set/${encodeURIComponent(slug)}/fluency`
  });
}

await writeFile(path.join(targetDir, "icons8-fluency-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Downloaded ${icons.length * sizes.length} Icons8 Fluency PNG assets to ${path.relative(root, targetDir)}`);
