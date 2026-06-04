import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { setTimeout as delay } from "node:timers/promises";

const siteUrl = requiredEnv("WINNOW_SITE_URL");
const sitePassword = process.env.WINNOW_SITE_PASSWORD ?? readLocalSecret(".herenow/private-password.txt", "WINNOW_SITE_PASSWORD");
const calculatorManifestUrl = process.env.VITE_CALCULATOR_MANIFEST_URL ?? process.env.WINNOW_CALCULATOR_MANIFEST_URL ?? "";

const requests = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(15_000);
page.on("request", (request) => {
  requests.push({ url: request.url(), headers: request.headers() });
});
page.on("console", (message) => {
  if (message.type() === "error") console.error(`[browser] ${message.text()}`);
});
page.on("pageerror", (error) => console.error(`[pageerror] ${error.message}`));

try {
  console.log(`live-smoke: navigating ${siteUrl}`);
  await page.goto(siteUrl, { waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  await closeAllWindows("com.winnow.notepad");
  await closeAllWindows("system.settings");
  await closeAllWindows("system.app-store");
  await closeAllWindows("system.file-explorer");
  await closeAllWindows("com.winnow.calculator");
  await delay(800);

  console.log("live-smoke: stale Site Data session cleanup");
  await seedStaleSession();
  await page.reload({ waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  await page.getByTestId("window-system.settings").waitFor();
  if ((await page.getByTestId("window-system.settings").count()) !== 1) {
    throw new Error("Expected stale session cleanup to restore exactly one Settings window.");
  }
  if ((await page.getByTestId("window-com.example.missing").count()) !== 0) {
    throw new Error("Expected stale app session without a manifest to be dropped.");
  }
  await closeAllWindows("system.settings");

  console.log("live-smoke: M7 snap, search, quick settings, and notifications");
  await closeAllWindows("system.settings");
  await page.getByTestId("open-settings").click();
  const settingsWindow = page.getByTestId("window-system.settings").last();
  await settingsWindow.waitFor();
  await settingsWindow.getByTestId("snap-left-system.settings").click({ force: true });
  await delay(150);
  const snappedBox = await settingsWindow.boundingBox();
  assertSnappedLeft(snappedBox, await page.viewportSize());
  await delay(1_500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  const restoredBox = await page.getByTestId("window-system.settings").last().boundingBox();
  assertSnappedLeft(restoredBox, await page.viewportSize());
  await page.getByTestId("start-button").click();
  await page.getByTestId("start-search-input").fill("task");
  await page.getByTestId("search-result-system.task-manager").click();
  await page.locator('[data-testid="title-system.task-manager"]', { hasText: "Task Manager" }).waitFor();
  await page.getByTestId("task-row-system.settings").last().click();
  await page.getByTestId("task-details").last().waitFor();
  await page.getByTestId("restore-window-system.settings").last().click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="window-system.settings"]')?.classList.contains("is-snapped"));
  await page.getByTestId("focus-window-system.settings").last().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="window-system.settings"]')?.classList.contains("is-focused"));
  await closeAllWindows("system.settings");
  await closeAllWindows("system.task-manager");
  await page.getByTestId("open-quick-settings").click();
  await page.getByTestId("quick-test-notification").click();
  await page.locator('[data-testid="notification-center"]', { hasText: "WinNow OS" }).waitFor();
  await page.getByTestId("notification-count").waitFor();
  await page.getByTestId("clear-notifications").click();
  await page.locator('[data-testid="notification-center"]', { hasText: "No notifications." }).waitFor();
  await page.getByTestId("open-quick-settings").click();

  console.log("live-smoke: Site Data theme persistence");
  await page.getByTestId("open-settings").click();
  const settingsApp = page.getByTestId("settings-app").last();
  await settingsApp.waitFor();
  await settingsApp.getByRole("button", { name: "Light" }).click();
  await delay(300);
  await settingsApp.getByTestId("theme-dark").click();
  await page.locator(".theme-dark").waitFor();
  await delay(800);
  await page.reload({ waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  await page.locator(".theme-dark").waitFor();

  console.log("live-smoke: App Store registry persistence");
  await page.getByTestId("open-app-store").click();
  await page.getByTestId("app-store-app-com.winnow.notepad").first().waitFor();
  await delay(800);
  await page.reload({ waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  if ((await page.getByTestId("app-store-app-com.winnow.notepad").count()) === 0) {
    await page.getByTestId("open-app-store").click();
  }
  await page.getByTestId("app-store-app-com.winnow.notepad").first().waitFor();

  console.log("live-smoke: WASM Calculator launch");
  await page.getByTestId("launch-calculator").click();
  await page.locator('[data-testid="title-com.winnow.calculator"]', { hasText: "Calculator" }).waitFor();
  const calculatorWindow = page.getByTestId("window-com.winnow.calculator").last();
  await expectNoCalculatorResizeControls(calculatorWindow);
  const calculatorCanvas = page.getByTestId("worker-canvas-com.winnow.calculator").last();
  await calculatorCanvas.waitFor();
  const beforeCalc = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  const beforeRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await calculatorCanvas.click();
  for (const key of ["2", "^", "8", "Enter"]) {
    await page.keyboard.press(key);
  }
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeRenderCount }
  );
  const afterCalc = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeCalc === afterCalc) throw new Error("Expected live Calculator canvas to change after Go/WASM scientific input.");
  const beforeGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  const graphRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await page.keyboard.press("g");
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: graphRenderCount }
  );
  const afterGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeGraph === afterGraph) throw new Error("Expected live Calculator graph mode to redraw.");
  await expectCalculatorGraphFooterAboveButtons(calculatorCanvas);
  const beforeCosGraph = afterGraph;
  const beforeCosRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 2, 0, 7);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeCosRenderCount }
  );
  const afterCosGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeCosGraph === afterCosGraph) throw new Error("Expected live cos(x) graph preset to redraw.");
  await expectCalculatorGraphFooterAboveButtons(calculatorCanvas);
  const beforeSquareGraph = afterCosGraph;
  const beforeSquareRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 4, 0, 7);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeSquareRenderCount }
  );
  const afterSquareGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeSquareGraph === afterSquareGraph) throw new Error("Expected live x^2 graph preset to redraw.");
  await expectCalculatorGraphFooterAboveButtons(calculatorCanvas);
  const beforeAngleGraph = afterCosGraph;
  const beforeAngleRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 2, 0, 7);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeAngleRenderCount }
  );
  const beforeAngleToggleCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 0, 1, 6);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeAngleToggleCount }
  );
  const afterAngleGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeAngleGraph === afterAngleGraph) throw new Error("Expected live DEG/RAD toggle to redraw the graph viewport.");
  await closeAllWindows("com.winnow.calculator");

  console.log("live-smoke: Drive-backed File Explorer and Notepad");
  const liveName = `live-${Date.now()}.txt`;
  const liveInitial = "Live private Drive initial";
  const liveSaved = "Live private Drive saved";
  await createFile(liveName, liveInitial);
  await openFile(liveName);
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${liveName} - Notepad` }).waitFor();
  let frame = latestNotepadFrame();
  await expectFrameValue(frame, liveInitial);
  await expectNotepadTabIconLoaded(frame, "live Notepad");
  const sandbox = await page.locator('[data-testid="iframe-com.winnow.notepad"]').last().getAttribute("sandbox");
  if (sandbox !== "allow-scripts") throw new Error(`Expected iframe sandbox allow-scripts, got ${sandbox}`);
  await frame.getByTestId("notepad-editor").fill(liveSaved);
  await frame.getByTestId("save-button").click();
  await waitForText(() => frame.getByTestId("save-result").textContent(), "Saved", 8_000);
  await page.reload({ waitUntil: "domcontentloaded" });
  await unlock();
  await waitForLoadedDesktop();
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${liveName} - Notepad` }).waitFor();
  frame = latestNotepadFrame();
  await expectFrameValue(frame, liveSaved);
  await closeAllWindows("com.winnow.notepad");
  await deleteFile(liveName);

  console.log("live-smoke: Drive conflict handling");
  const conflictName = `live-conflict-${Date.now()}.txt`;
  await createFile(conflictName, "Live conflict base");
  await openFile(conflictName);
  await openFile(conflictName);
  await page.locator('[data-testid="iframe-com.winnow.notepad"]').nth(1).waitFor({ state: "attached" });
  const staleFrame = notepadFrameAt(0);
  const freshFrame = notepadFrameAt(1);
  await expectFrameValue(staleFrame, "Live conflict base");
  await expectFrameValue(freshFrame, "Live conflict base");
  await freshFrame.getByTestId("notepad-editor").fill("Live second writer");
  await freshFrame.getByTestId("save-button").click();
  await waitForText(() => freshFrame.getByTestId("save-result").textContent(), "Saved", 8_000);
  await page.locator('[data-testid="window-com.winnow.notepad"]').nth(0).dispatchEvent("mousedown");
  await staleFrame.getByTestId("notepad-editor").fill("Live stale writer");
  await staleFrame.getByTestId("save-button").click();
  const conflictStatus = await waitForContains(() => staleFrame.getByTestId("save-result").textContent(), "Conflict", 8_000);
  if (!conflictStatus.includes("Conflict")) throw new Error(`Expected live conflict status, got ${conflictStatus}`);
  await closeAllWindows("com.winnow.notepad");
  await deleteFile(conflictName);

  auditNetwork();
  await auditIframes();
  console.log("live-smoke: private here.now smoke passed");
} finally {
  await browser.close();
}

async function unlock() {
  if ((await page.getByTestId("desktop").count()) > 0) return;
  const password = page.locator('input[type="password"]').first();
  try {
    await password.waitFor({ state: "visible", timeout: 8_000 });
  } catch {
    return;
  }
  await password.fill(sitePassword);
  await password.press("Enter");
}

async function waitForLoadedDesktop() {
  await page.locator('[data-testid="desktop"][data-loaded="true"]').waitFor();
}

async function seedStaleSession() {
  await page.evaluate(async () => {
    const staleSession = {
      windows: [
        {
          id: "stale-settings-old",
          appId: "system.settings",
          kind: "system-module",
          title: "Settings",
          rect: { x: 20, y: 24, width: 620, height: 420 },
          zIndex: 1,
          focused: false,
          lifecycle: "active"
        },
        {
          id: "stale-settings-new",
          appId: "system.settings",
          kind: "system-module",
          title: "Settings",
          rect: { x: 64, y: 72, width: 700, height: 500 },
          zIndex: 5,
          focused: true,
          lifecycle: "active"
        },
        {
          id: "stale-missing-app",
          appId: "com.example.missing",
          kind: "iframe-app",
          title: "Missing",
          rect: { x: 80, y: 96, width: 500, height: 360 },
          zIndex: 4,
          focused: false,
          lifecycle: "active"
        }
      ]
    };
    const listResponse = await fetch("/.herenow/data/sessions?limit=100", { headers: { accept: "application/json" } });
    if (!listResponse.ok) throw new Error(`Could not list sessions: HTTP ${listResponse.status}`);
    const list = await listResponse.json();
    const existing = list.records.find((record) => record.data?.record_key === "layout");
    const body = {
      record_key: "layout",
      value_json: JSON.stringify(staleSession),
      version: Number(existing?.data?.version ?? 0) + 1
    };
    const response = await fetch(existing ? `/.herenow/data/sessions/${existing.id}` : "/.herenow/data/sessions", {
      method: existing ? "PATCH" : "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(existing ? {} : { "idempotency-key": "sessions:layout-live-smoke-stale" })
      },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error(`Could not seed stale session: HTTP ${response.status}`);
  });
}

async function createFile(name, content) {
  await page.getByTestId("open-file-explorer").click();
  await focusWindow("system.file-explorer");
  const explorer = page.getByTestId("file-explorer-app").last();
  await explorer.waitFor();
  await selectExplorerRoot(explorer, "Documents:/");
  await explorer.getByTestId("new-file-name").fill(name);
  await explorer.getByTestId("new-file-content").fill(content);
  await explorer.getByTestId("create-text-file").click();
  await explorer.getByTestId(`file-entry-${name}`).waitFor();
}

async function openFile(name) {
  await page.getByTestId("open-file-explorer").click();
  await focusWindow("system.file-explorer");
  const explorer = page.getByTestId("file-explorer-app").last();
  await explorer.waitFor();
  await selectExplorerRoot(explorer, "Documents:/");
  await explorer.getByTestId(`open-file-${name}`).click({ force: true });
}

async function deleteFile(name) {
  await page.getByTestId("open-file-explorer").click();
  await focusWindow("system.file-explorer");
  const explorer = page.getByTestId("file-explorer-app").last();
  await explorer.waitFor();
  await selectExplorerRoot(explorer, "Documents:/");
  const entry = explorer.getByTestId(`file-entry-${name}`).first();
  await entry.waitFor();
  await explorer.getByTestId(`delete-file-${name}`).first().click({ force: true });
  await explorer.getByTestId("file-explorer-status").waitFor({ state: "visible" });
}

async function selectExplorerRoot(explorer, uri) {
  const rootTestId = uri === "Desktop:/" ? "vfs-root-Desktop--" : uri === "AppData:/system" ? "vfs-root-AppData--system" : "vfs-root-Documents--";
  await explorer.getByTestId(rootTestId).click();
  const selected = await waitForText(() => explorer.getByTestId("vfs-current-root").textContent(), uri, 5_000);
  if (selected !== uri) throw new Error(`Expected File Explorer root ${uri}, got ${selected}.`);
}

async function focusWindow(appId) {
  const window = page.getByTestId(`window-${appId}`).last();
  await window.waitFor();
  await window.dispatchEvent("mousedown");
  await delay(100);
}

async function closeAllWindows(appId) {
  const windows = page.locator(`[data-testid="window-${appId}"]`);
  let closed = false;
  while ((await windows.count()) > 0) {
    await windows.last().getByLabel("Close window").evaluate((button) => button.click());
    closed = true;
    await delay(50);
  }
  if (closed) await delay(900);
}

async function clickCalculatorGraphButton(canvas, col, row, columns) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Could not read Calculator canvas bounds.");
  const gap = 8;
  const left = 16;
  const top = box.height - 118;
  const usableWidth = box.width - 32;
  const usableHeight = 104;
  const cellWidth = (usableWidth - gap * (columns - 1)) / columns;
  const cellHeight = (usableHeight - gap) / 2;
  await canvas.click({
    position: {
      x: left + col * (cellWidth + gap) + cellWidth / 2,
      y: top + row * (cellHeight + gap) + cellHeight / 2
    }
  });
}

async function expectNoCalculatorResizeControls(calculatorWindow) {
  if ((await calculatorWindow.getByTestId("snap-left-com.winnow.calculator").count()) !== 0) {
    throw new Error("Calculator should not expose snap-left controls.");
  }
  if ((await calculatorWindow.getByTestId("snap-right-com.winnow.calculator").count()) !== 0) {
    throw new Error("Calculator should not expose snap-right controls.");
  }
  if ((await calculatorWindow.getByTestId("resize-com.winnow.calculator").count()) !== 0) {
    throw new Error("Calculator should not expose a resize handle.");
  }
  if ((await calculatorWindow.getByLabel("Maximize window").count()) !== 0) {
    throw new Error("Calculator should not expose a maximize control.");
  }
}

async function expectCalculatorGraphFooterAboveButtons(canvas) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Could not read Calculator canvas bounds.");
  const layout = calculatorGraphLayout(box.width, box.height);
  if (layout.traceY >= layout.buttonTop) {
    throw new Error(`Expected graph trace y=${layout.traceY} to be above button top y=${layout.buttonTop}.`);
  }
  if (layout.errorY >= layout.buttonTop) {
    throw new Error(`Expected graph error y=${layout.errorY} to be above button top y=${layout.buttonTop}.`);
  }
}

function calculatorGraphLayout(width, height) {
  const buttonTop = height - 118;
  const footerTop = buttonTop - 80;
  const graphTop = 124;
  const graphHeight = Math.max(220, footerTop - graphTop - 12);
  return {
    traceY: graphTop + graphHeight + 28,
    errorY: graphTop + graphHeight + 50,
    buttonTop
  };
}

function latestNotepadFrame() {
  return page.locator('[data-testid="iframe-com.winnow.notepad"]').last().contentFrame();
}

function notepadFrameAt(index) {
  return page.locator('[data-testid="iframe-com.winnow.notepad"]').nth(index).contentFrame();
}

async function expectFrameValue(frame, expected) {
  const value = await waitForText(() => frame.getByTestId("notepad-editor").inputValue(), expected, 8_000);
  if (value !== expected) throw new Error(`Expected editor value ${JSON.stringify(expected)}, got ${JSON.stringify(value)}.`);
}

async function expectNotepadTabIconLoaded(frame, label) {
  const icon = frame.getByTestId("notepad-tab-icon").first();
  await icon.waitFor({ state: "visible" });
  const result = await icon.evaluate((element) => {
    const image = element;
    return {
      src: image.currentSrc || image.src,
      complete: image.complete,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight
    };
  });
  if (!result.complete || result.naturalWidth <= 0 || result.naturalHeight <= 0) {
    throw new Error(`Expected ${label} tab icon to load. ${JSON.stringify(result)}`);
  }
}

async function waitForText(read, expected, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let latest = "";
  while (Date.now() < deadline) {
    latest = (await read()) ?? "";
    if (latest === expected) return latest;
    await delay(100);
  }
  return latest;
}

async function waitForContains(read, expected, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let latest = "";
  while (Date.now() < deadline) {
    latest = (await read()) ?? "";
    if (latest.includes(expected)) return latest;
    await delay(100);
  }
  return latest;
}

function auditNetwork() {
  const failures = [];
  const siteOrigin = new URL(siteUrl).origin;
  const calculatorOrigin = calculatorManifestUrl ? new URL(calculatorManifestUrl).origin : "";
  for (const request of requests) {
    const url = new URL(request.url);
    if (url.origin !== siteOrigin && url.origin !== calculatorOrigin) failures.push(`external request: ${request.url}`);
    if (/https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(request.url)) failures.push(`dev URL request: ${request.url}`);
    if (/drv_live_|WINNOW_DRIVE_TOKEN|HERENOW_API_KEY|HERE_NOW_API_KEY|api[_-]?key/i.test(request.url)) {
      failures.push(`secret marker in request URL: ${request.url}`);
    }
    if (request.headers.authorization) failures.push(`browser sent Authorization header to ${request.url}`);
  }
  if (failures.length) throw new Error(failures.join("\n"));
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required for live private smoke. Set it to your password-protected here.now site URL.`);
  }
  return value;
}

function readLocalSecret(file, envName) {
  try {
    const value = readFileSync(file, "utf8").trim();
    if (value) return value;
  } catch {
    // Fall through to the explicit setup error below.
  }
  throw new Error(`${envName} is required for live private smoke, or provide ignored local file ${file}.`);
}

async function auditIframes() {
  const failures = [];
  const iframes = page.locator("iframe");
  for (let index = 0; index < (await iframes.count()); index += 1) {
    const sandbox = await iframes.nth(index).getAttribute("sandbox");
    if (sandbox !== "allow-scripts") failures.push(`iframe ${index} sandbox changed to ${sandbox}`);
  }
  if (failures.length) throw new Error(failures.join("\n"));
}

function assertSnappedLeft(box, viewport) {
  if (!box || !viewport) throw new Error("Could not read snapped window bounds.");
  if (box.x > 24 || box.width > viewport.width * 0.58 || box.y > 24 || box.y + box.height > viewport.height - 58) {
    throw new Error(`Expected snapped window to stay left of taskbar. Box ${JSON.stringify(box)}, viewport ${JSON.stringify(viewport)}.`);
  }
}
