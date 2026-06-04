import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const slug = process.env.WINNOW_CALCULATOR_SLUG?.trim();
const publishScript = resolvePublishScript();

run("pnpm", ["--filter", "@winnow/calculator-go", "build"]);
run("pnpm", ["smoke:calculator"]);

const publishArgs = [publishScript, "apps/calculator-go/dist", "--client", "codex"];
if (slug) publishArgs.push("--slug", slug);
const result = spawnSync("bash", publishArgs, {
  cwd: root,
  encoding: "utf8"
});

process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
if (result.status !== 0) {
  throw new Error(`Calculator publish failed with exit code ${result.status}.`);
}

const siteUrl = result.stdout.match(/https:\/\/[^\s]+/)?.[0] ?? result.stderr.match(/publish_result\.site_url=(https:\/\/[^\s]+)/)?.[1];
if (!siteUrl) {
  throw new Error("Calculator publish did not return a site URL.");
}
const manifestUrl = new URL("winnow-manifest.json", siteUrl).toString();
mkdirSync(path.join(root, ".herenow"), { recursive: true });
writeFileSync(path.join(root, ".herenow", "calculator-manifest-url.txt"), `${manifestUrl}\n`);
console.log(`calculator_manifest_url=${manifestUrl}`);

function run(command, args) {
  const invocation = commandInvocation(command, args);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd: root,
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

function resolvePublishScript() {
  const configured = process.env.HERENOW_PUBLISH_SCRIPT?.trim();
  if (configured) return configured;
  if (process.platform === "win32") {
    const userProfile = process.env.USERPROFILE?.replace(/\\/g, "/");
    const wslProfile = userProfile?.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`);
    if (wslProfile) return path.posix.join(wslProfile, ".agents", "skills", "here-now", "scripts", "publish.sh");
  }
  return path.join(process.env.HOME ?? "", ".agents", "skills", "here-now", "scripts", "publish.sh");
}
