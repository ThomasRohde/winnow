import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const repoRoot = path.resolve(root, "../..");
const dist = path.join(root, "dist");
const calculatorVersion = "0.2.3";

run("pnpm", ["exec", "vite", "build"]);
prependGoRuntime();
run("go", ["build", "-o", path.join(dist, "calculator.wasm"), "./cmd/calculator-wasm"], {
  GOOS: "js",
  GOARCH: "wasm"
});
copyIcons();
writeManifest();
writeIndex();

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

function prependGoRuntime() {
  const goRoot = runCapture("go", ["env", "GOROOT"]).trim();
  const runtimePath = path.join(goRoot, "lib", "wasm", "wasm_exec.js");
  const adapterPath = path.join(dist, "adapter.js");
  const runtime = readFileSync(runtimePath, "utf8");
  const adapter = readFileSync(adapterPath, "utf8");
  writeFileSync(adapterPath, `${runtime}\n;${adapter}`);
}

function runCapture(command, args) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

function copyIcons() {
  const sourceDir = path.join(repoRoot, "apps", "os-shell", "public", "assets", "icons");
  const targetDir = path.join(dist, "assets", "icons");
  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });
  for (const size of [32, 64, 128, 256, 512]) {
    cpSync(path.join(sourceDir, `calculator-${size}.png`), path.join(targetDir, `calculator-${size}.png`));
  }
  cpSync(path.join(sourceDir, "calculator.png"), path.join(targetDir, "calculator.png"));
}

function writeManifest() {
  writeFileSync(
    path.join(dist, "winnow-manifest.json"),
    `${JSON.stringify(
      {
        $schema: "https://winnow-os.dev/schemas/app-manifest.v1.json",
        manifestVersion: 1,
        id: "com.winnow.calculator",
        name: "Calculator",
        description: "Independent Go/WASM scientific and graphing calculator for WinNow OS.",
        version: calculatorVersion,
        publisher: { name: "WinNow" },
        api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
        kind: "wasm-worker",
        entry: { url: `adapter.js?v=${calculatorVersion}` },
        icons: {
          "32": "/assets/icons/calculator-32.png",
          "128": "/assets/icons/calculator-128.png",
          "256": "/assets/icons/calculator-256.png"
        },
        window: {
          defaultTitle: "Calculator",
          defaultWidth: 520,
          defaultHeight: 680,
          minWidth: 420,
          minHeight: 560,
          resizable: false
        },
        permissions: ["window:control:self"],
        capabilities: { network: "none", background: false }
      },
      null,
      2
    )}\n`
  );
}

function writeIndex() {
  writeFileSync(
    path.join(dist, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/png" sizes="32x32" href="/assets/icons/calculator-32.png" />
    <title>WinNow Calculator</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 15px Arial, sans-serif; color: #0f172a; background: #eef2ff; }
      main { width: min(680px, calc(100vw - 32px)); padding: 28px; border: 1px solid #cbd5e1; border-radius: 14px; background: #fff; box-shadow: 0 18px 48px rgb(15 23 42 / 18%); }
      h1 { margin: 0 0 8px; font-size: 28px; }
      p { margin: 0 0 18px; color: #475569; line-height: 1.5; }
      code { padding: 3px 6px; border-radius: 6px; background: #e2e8f0; }
    </style>
  </head>
  <body>
    <main>
      <h1>WinNow Calculator</h1>
      <p>This is an independently deployed Go/WASM WinNow app. Register <code>/winnow-manifest.json</code> in WinNow App Store to launch it.</p>
    </main>
  </body>
</html>
`
  );
}
