import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const root = path.resolve("apps/examples-notepad/dist");
const port = Number(process.env.PORT ?? 5274);
const host = process.env.HOST ?? "127.0.0.1";

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".png", "image/png"],
  [".json", "application/json; charset=utf-8"]
]);

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://${host}:${port}`);
  if (url.pathname === "/winnow-manifest.json") {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify(notepadManifest()));
    return;
  }
  const requestedPath = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  if (!requestedPath.startsWith(root)) {
    response.writeHead(403).end();
    return;
  }

  let filePath = requestedPath;
  if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = path.join(filePath, "index.html");
  if (!existsSync(filePath)) {
    response.writeHead(404).end();
    return;
  }

  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Content-Type", contentTypes.get(path.extname(filePath)) ?? "application/octet-stream");
  createReadStream(filePath).pipe(response);
});

server.listen(port, host, () => {
  console.log(`Notepad static server ready on http://${host}:${port}/`);
});

function notepadManifest() {
  const origin = `http://${host}:${port}`;
  return {
    $schema: "https://winnow-os.dev/schemas/app-manifest.v1.json",
    manifestVersion: 1,
    id: "com.winnow.notepad",
    name: "Notepad",
    description: "Simple text editor for WinNow OS.",
    version: "0.1.0",
    publisher: { name: "WinNow" },
    api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
    kind: "iframe-app",
    entry: { url: `${origin}/` },
    icons: {
      32: `${origin}/assets/icons/notepad-32.png`,
      128: `${origin}/assets/icons/notepad-128.png`,
      256: `${origin}/assets/icons/notepad-256.png`
    },
    window: {
      defaultTitle: "Notepad",
      defaultWidth: 720,
      defaultHeight: 520,
      minWidth: 360,
      minHeight: 240,
      resizable: true
    },
    permissions: ["window:control:self", "fs:documents:read", "fs:documents:write", "dialogs:open-file", "dialogs:save-file"],
    commands: [{ id: "new-file", title: "New text file", shortcut: "Ctrl+N" }],
    fileAssociations: [{ extensions: ["txt", "md", "log"], mimeTypes: ["text/plain", "text/markdown"] }],
    capabilities: { network: "none", background: false }
  };
}
