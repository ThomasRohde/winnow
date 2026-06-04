import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const root = process.cwd();
const servers = [];
const staticServers = [];
const stopping = new WeakSet();
const shellPort = 5175;
const notepadPort = 5275;
const calculatorPort = 5276;
const shellUrl = `http://127.0.0.1:${shellPort}/`;
const notepadUrl = `http://127.0.0.1:${notepadPort}/`;
const calculatorUrl = `http://127.0.0.1:${calculatorPort}/`;

async function main() {
  buildStaticNotepad();
  buildStaticCalculator();

  if (!(await isReady(notepadUrl))) {
    staticServers.push(await startStaticServer(path.join(root, "apps", "examples-notepad", "dist"), notepadPort, notepadManifestForPort));
  }
  if (!(await isReady(`${calculatorUrl}adapter.js`))) {
    staticServers.push(
      await startStaticServer(path.join(root, "apps", "calculator-go", "dist"), calculatorPort, calculatorManifestForPort)
    );
  }
  if (!(await isReady(shellUrl))) {
    servers.push(
      start("pnpm", ["--filter", "@winnow/os-shell", "dev", "--host", "127.0.0.1", "--port", String(shellPort), "--strictPort"], {
        VITE_NOTEPAD_URL: notepadUrl,
        VITE_CALCULATOR_MANIFEST_URL: `${calculatorUrl}winnow-manifest.json`
      })
    );
  }

  await Promise.all([waitFor(shellUrl), waitFor(notepadUrl), waitFor(`${calculatorUrl}adapter.js`)]);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  page.on("console", (message) => {
    if (message.type() === "error") console.error(`[browser] ${message.text()}`);
  });
  page.on("pageerror", (error) => console.error(`[pageerror] ${error.message}`));

  try {
  console.log("e2e: navigating shell");
  await page.goto(shellUrl, { waitUntil: "domcontentloaded" });
  await expectBootScreenIfVisible(page);
  console.log("e2e: waiting for desktop");
  await waitForLoadedDesktop(page);
  console.log("e2e: checking local time zone");
  const timeZone = await page.getByTestId("time-zone").textContent();
  const ianaTimeZone = await page.getByTestId("iana-time-zone").textContent();
  const localTime = await page.getByTestId("local-time").textContent();
  const localDate = await page.getByTestId("local-date").textContent();
  if (!timeZone?.trim() || !ianaTimeZone?.trim() || !localTime?.trim() || !localDate?.trim()) {
    throw new Error(`Expected local time, date, and time zone in taskbar. time=${localTime}, date=${localDate}, zone=${timeZone}, iana=${ianaTimeZone}`);
  }
  if (ianaTimeZone.trim() === "Europe/Copenhagen" && !/^\d{2}[:.]\d{2}$/.test(localTime.trim())) {
    throw new Error(`Expected Copenhagen taskbar clock to use 24-hour time. time=${localTime}`);
  }
  console.log("e2e: checking generated icons");
  await page.waitForFunction(() => {
    const icons = [...document.querySelectorAll('img[src*="/assets/icons/"], img[src*="/assets/icons8/fluency/"]')];
    const sources = new Set(icons.map((icon) => new URL(icon.src).pathname));
    const hasIcons8 = [...sources].some((source) => source.startsWith("/assets/icons8/fluency/"));
    return icons.length >= 7 && sources.size >= 7 && hasIcons8 && icons.every((icon) => icon.complete && icon.naturalWidth > 0);
  });
  console.log("e2e: checking settings persistence");
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-app").waitFor();
  await page.getByTestId("settings-tab-apps").click();
  await page.getByTestId("settings-panel-apps").waitFor();
  await page.getByTestId("open-app-store-from-apps").waitFor();
  await page.getByTestId("settings-tab-developer").click();
  await page.getByTestId("settings-panel-developer").waitFor();
  await page.getByTestId("open-app-store-from-settings").waitFor();
  await page.getByTestId("settings-tab-about").click();
  await page.getByTestId("settings-panel-about").waitFor();
  await page.getByTestId("open-about-dialog").click();
  await page.locator('[data-testid="about-dialog"]', { hasText: "Icons8" }).waitFor();
  await page.locator('[data-testid="about-dialog"]', { hasText: "MIT License" }).waitFor();
  const aboutCloseButtonStyle = await page.getByTestId("close-about-dialog-primary").evaluate((button) => {
    const style = getComputedStyle(button);
    return { backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage, color: style.color };
  });
  if (aboutCloseButtonStyle.backgroundImage === "none" || aboutCloseButtonStyle.backgroundColor === "rgb(255, 255, 255)") {
    throw new Error(`Expected About dialog primary Close button to be themed, got ${JSON.stringify(aboutCloseButtonStyle)}.`);
  }
  await page.getByTestId("close-about-dialog-primary").click();
  await page.getByTestId("about-dialog").waitFor({ state: "detached" });
  await page.getByTestId("settings-tab-personalization").click();
  await page.getByTestId("settings-panel-personalization").waitFor();
  await page.getByTestId("theme-dark").click();
  await page.locator(".theme-dark").waitFor();
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForLoadedDesktop(page);
  await page.locator(".theme-dark").waitFor();
  console.log("e2e: checking snap layout persistence");
  let settingsWindow = page.locator('[data-testid="window-system.settings"]').last();
  await settingsWindow.waitFor();
  await page.getByTestId("snap-left-system.settings").last().click();
  await page.waitForTimeout(100);
  const snappedBox = await settingsWindow.boundingBox();
  const viewport = page.viewportSize();
  if (!snappedBox || !viewport) throw new Error("Could not read snapped Settings window bounds.");
  if (snappedBox.x > 20 || snappedBox.width > viewport.width * 0.56 || snappedBox.y > 20 || snappedBox.y + snappedBox.height > viewport.height - 64) {
    throw new Error(
      `Expected Settings to snap left without overlapping taskbar. Box ${snappedBox.x},${snappedBox.y},${snappedBox.width}x${snappedBox.height}, viewport ${viewport.width}x${viewport.height}.`
    );
  }
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForLoadedDesktop(page);
  settingsWindow = page.locator('[data-testid="window-system.settings"]').last();
  await settingsWindow.waitFor();
  const reloadedSnapBox = await settingsWindow.boundingBox();
  if (
    !reloadedSnapBox ||
    Math.abs(reloadedSnapBox.x - snappedBox.x) > 2 ||
    Math.abs(reloadedSnapBox.width - snappedBox.width) > 2 ||
    reloadedSnapBox.y + reloadedSnapBox.height > viewport.height - 64
  ) {
    throw new Error(`Expected snapped Settings bounds to persist after reload. Before ${JSON.stringify(snappedBox)}, after ${JSON.stringify(reloadedSnapBox)}.`);
  }
  console.log("e2e: checking window and desktop context menus");
  await settingsWindow.getByTestId("titlebar-system.settings").click({ button: "right" });
  await page.getByTestId("context-menu-restore-window").waitFor();
  if (!(await page.getByTestId("context-menu-restore-window").isEnabled())) {
    throw new Error("Expected snapped Settings context menu to enable Restore.");
  }
  await page.getByTestId("context-menu-restore-window").click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="window-system.settings"]')?.classList.contains("is-snapped"));
  await closeAllWindows(page, "system.settings");
  await page.getByTestId("desktop-icon-settings").click({ button: "right" });
  await page.getByTestId("context-menu-open-icon").waitFor();
  await page.keyboard.press("Escape");
  await page.getByTestId("context-menu").waitFor({ state: "detached" });
  const desktopSurface = page.getByTestId("desktop-surface");
  const desktopBox = await desktopSurface.boundingBox();
  const menuViewport = page.viewportSize();
  if (!desktopBox || !menuViewport) throw new Error("Could not read desktop surface bounds for context menu test.");
  await page.mouse.click(desktopBox.x + desktopBox.width - 6, desktopBox.y + desktopBox.height - 82, { button: "right" });
  await page.getByTestId("context-menu-refresh-desktop").waitFor();
  await expectMenuInsideViewport(page);
  await page.getByTestId("context-menu-refresh-desktop").click();
  await page.getByTestId("context-menu").waitFor({ state: "detached" });
  await desktopSurface.click({ button: "right", position: { x: 420, y: 320 } });
  await page.getByTestId("context-menu-open-files").waitFor();
  await page.mouse.click(desktopBox.x + desktopBox.width - 24, desktopBox.y + 24);
  await page.getByTestId("context-menu").waitFor({ state: "detached" });
  console.log("e2e: checking search and quick settings");
  await page.getByTestId("start-button").click();
  await page.getByTestId("start-search-input").fill("task");
  await page.getByTestId("search-result-system.task-manager").click();
  await page.getByTestId("task-manager-app").waitFor();
  await closeAllWindows(page, "system.task-manager");
  await page.getByTestId("open-quick-settings").click();
  await page.getByTestId("quick-settings-panel").waitFor();
  await page.getByTestId("quick-test-notification").click();
  await page.locator('[data-testid="notification-center"]', { hasText: "WinNow OS" }).waitFor();
  await page.getByTestId("notification-count").waitFor();
  await page.getByTestId("clear-notifications").click();
  await page.locator('[data-testid="notification-center"]', { hasText: "No notifications." }).waitFor();
  await page.getByTestId("open-quick-settings").click();
  console.log("e2e: checking Documentation app");
  await page.getByTestId("start-button").click();
  await page.getByTestId("start-search-input").fill("docs");
  await page.getByTestId("search-result-system.documentation").click();
  await page.getByTestId("documentation-app").waitFor();
  await page.getByTestId("documentation-search-input").fill("fs.writeText");
  await page.getByTestId("documentation-section-api-reference").waitFor();
  await page.locator('[data-testid="documentation-app"]', { hasText: "fs.writeText" }).waitFor();
  await page.getByTestId("documentation-search-input").fill("wasm-worker");
  await page.getByTestId("documentation-section-adding-wasm-apps").waitFor();
  await page.locator('[data-testid="documentation-app"]', { hasText: "wasm-worker" }).waitFor();
  await closeAllWindows(page, "system.documentation");
  console.log("e2e: checking App Store manifest URL registration");
  await page.getByTestId("open-app-store").click();
  await page.getByTestId("app-store-app").waitFor();
  await page.getByTestId("manifest-url-input").fill("file:///tmp/notepad.json");
  await page.getByTestId("register-manifest-url").click();
  await page.locator('[data-testid="app-store-status"]', { hasText: "HTTP or HTTPS" }).waitFor();
  await page.getByTestId("manifest-url-input").fill(`${notepadUrl}winnow-manifest.json`);
  await page.getByTestId("register-manifest-url").click();
  await page.getByTestId("permission-review").waitFor();
  await page.getByText("fs:documents:read").waitFor();
  await page.getByTestId("approve-manifest-permissions").click();
  await page.locator('[data-testid="app-store-status"]', { hasText: "Registered manifest URL" }).waitFor();
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForLoadedDesktop(page);
  await page.getByTestId("app-store-app").first().waitFor();
  await page.getByTestId("app-store-app-com.winnow.notepad").first().waitFor();
  await expectTaskbarRunningIndicator(page, "launch-notepad", false);
  console.log("e2e: launching registered notepad from App Store");
  await page.getByTestId("launch-app-com.winnow.notepad").first().click();
  console.log("e2e: waiting for notepad title bar");
  await page.getByTestId("title-com.winnow.notepad").waitFor();
  await page.getByTestId("title-com.winnow.notepad").waitFor({ state: "visible" });
  console.log("e2e: waiting for title update");
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: "notepad.txt - Notepad" }).waitFor({ timeout: 15_000 });
  await expectTaskbarRunningIndicator(page, "launch-notepad", true);
  console.log("e2e: checking Task Manager kill");
  await page.getByTestId("snap-left-com.winnow.notepad").click({ force: true });
  await page.getByTestId("open-task-manager").click();
  const taskManager = page.getByTestId("task-manager-app").last();
  await taskManager.waitFor();
  await expectNoHorizontalOverflow(taskManager.locator(".task-table"), "Task Manager task list");
  await page.getByTestId("task-row-com.winnow.notepad").last().click();
  await page.getByTestId("task-details").last().waitFor();
  await page.getByTestId("restore-window-com.winnow.notepad").last().click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="window-com.winnow.notepad"]')?.classList.contains("is-snapped"));
  await page.getByTestId("focus-window-com.winnow.notepad").last().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="window-com.winnow.notepad"]')?.classList.contains("is-focused"));
  await page.getByTestId("open-task-manager").click();
  await page.getByTestId("task-manager-app").last().waitFor();
  await page.getByTestId("kill-window-com.winnow.notepad").last().click();
  await page.locator('[data-testid="window-com.winnow.notepad"]').waitFor({ state: "detached" });
  await expectTaskbarRunningIndicator(page, "launch-notepad", false);
  await closeAllWindows(page, "system.task-manager");
  await page.getByTestId("launch-notepad").click();
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: "notepad.txt - Notepad" }).waitFor({ timeout: 15_000 });
  await expectTaskbarRunningIndicator(page, "launch-notepad", true);
  console.log("e2e: saving from notepad");
  const notepadFrame = page.frameLocator('[data-testid="iframe-com.winnow.notepad"]');
  await expectNotepadTabIconLoaded(notepadFrame, "local Notepad");
  const persistedText = `Persisted local note ${Date.now()}`;
  await notepadFrame.getByTestId("notepad-editor").fill(persistedText);
  await notepadFrame.getByTestId("save-button").click();
  const saveResult = await waitForText(() => notepadFrame.getByTestId("save-result").textContent(), "Saved", 5_000);
  if (saveResult !== "Saved") {
    throw new Error(`Expected Notepad save to succeed, got: ${saveResult}`);
  }
  console.log("e2e: checking notepad tab switching");
  await notepadFrame.getByLabel("New document").click();
  await notepadFrame.getByTestId("notepad-tab-doc-2").waitFor({ state: "visible" });
  await notepadFrame.getByTestId("notepad-editor").fill("Second tab local note");
  await notepadFrame.getByTestId("notepad-tab-doc-1").click();
  const firstTabValue = await notepadFrame.getByTestId("notepad-editor").inputValue();
  if (firstTabValue !== persistedText) {
    throw new Error(`Expected original Notepad tab to stay reachable. Before ${persistedText}, after ${firstTabValue}.`);
  }
  await notepadFrame.getByTestId("notepad-tab-doc-2").click();
  const secondTabValue = await notepadFrame.getByTestId("notepad-editor").inputValue();
  if (secondTabValue !== "Second tab local note") {
    throw new Error(`Expected second Notepad tab content to stay reachable, got: ${secondTabValue}.`);
  }
  await notepadFrame.getByTestId("notepad-tab-doc-1").click();
  console.log("e2e: checking notepad editor tools");
  await notepadFrame.getByRole("button", { name: "Find" }).click();
  await notepadFrame.getByTestId("find-input").fill("Persisted");
  await notepadFrame.getByTestId("match-status").waitFor({ state: "visible" });
  const matchStatus = await notepadFrame.getByTestId("match-status").textContent();
  if (matchStatus !== "1 match") {
    throw new Error(`Expected Notepad find to report one match, got: ${matchStatus}`);
  }
  await notepadFrame.getByTestId("word-wrap-toggle").click();
  const wrapStatus = await notepadFrame.getByTestId("word-wrap-status").textContent();
  if (wrapStatus !== "Wrap off") {
    throw new Error(`Expected word wrap toggle to update status, got: ${wrapStatus}`);
  }
  console.log("e2e: checking notepad persisted content");
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: "notepad.txt - Notepad" }).waitFor({ timeout: 15_000 });
  const reloadedEditor = page.frameLocator('[data-testid="iframe-com.winnow.notepad"]').getByTestId("notepad-editor");
  const persistedValue = await waitForText(() => reloadedEditor.inputValue(), persistedText, 5_000);
  if (persistedValue !== persistedText) {
    throw new Error(`Expected persisted note after reload. Before ${persistedText}, after ${persistedValue}.`);
  }
  const connectedOverlays = await page.locator('[data-testid="app-frame-status"]').count();
  if (connectedOverlays !== 0) {
    throw new Error(`Expected no duplicate OS connected overlay, found ${connectedOverlays}.`);
  }
  console.log("e2e: checking WASM Calculator registration and launch");
  await page.getByTestId("open-app-store").click();
  await page.getByTestId("app-store-app").last().waitFor();
  await page.getByTestId("manifest-url-input").last().fill(`${calculatorUrl}winnow-manifest.json`);
  await page.getByTestId("register-manifest-url").last().click();
  await page.getByTestId("permission-review").last().waitFor();
  await page.getByTestId("approve-manifest-permissions").last().click();
  await page.locator('[data-testid="app-store-status"]', { hasText: "Registered manifest URL" }).last().waitFor();
  await expectTaskbarRunningIndicator(page, "launch-calculator", false);
  await page.getByTestId("launch-app-com.winnow.calculator").last().click();
  await page.locator('[data-testid="title-com.winnow.calculator"]', { hasText: "Calculator" }).waitFor({ timeout: 15_000 });
  await expectTaskbarRunningIndicator(page, "launch-calculator", true);
  const calculatorWindow = page.getByTestId("window-com.winnow.calculator").last();
  await expectNoCalculatorResizeControls(calculatorWindow);
  await calculatorWindow.getByTestId("titlebar-com.winnow.calculator").click({ button: "right" });
  await page.getByTestId("context-menu-maximize-window").waitFor();
  await expectMenuItemDisabled(page, "context-menu-maximize-window", "Calculator maximize menu item");
  await expectMenuItemDisabled(page, "context-menu-snap-left", "Calculator snap-left menu item");
  await expectMenuItemDisabled(page, "context-menu-snap-right", "Calculator snap-right menu item");
  await page.keyboard.press("Escape");
  await page.getByTestId("context-menu").waitFor({ state: "detached" });
  const calculatorCanvas = page.getByTestId("worker-canvas-com.winnow.calculator").last();
  await calculatorCanvas.waitFor();
  await page.waitForFunction((selector) => {
    const canvas = document.querySelector(selector);
    if (!(canvas instanceof HTMLCanvasElement)) return false;
    const context = canvas.getContext("2d");
    if (!context || canvas.width === 0 || canvas.height === 0) return false;
    return context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data.some((value) => value !== 0);
  }, '[data-testid="worker-canvas-com.winnow.calculator"]');
  const beforeCalc = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  const beforeRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  const beforeKeyCount = Number((await calculatorCanvas.getAttribute("data-key-count")) ?? "0");
  await calculatorCanvas.click();
  for (const key of ["2", "^", "8", "Enter"]) {
    await page.keyboard.press(key);
  }
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeRenderCount }
  );
  const afterCalc = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  const afterRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  const afterKeyCount = Number((await calculatorCanvas.getAttribute("data-key-count")) ?? "0");
  if (beforeCalc === afterCalc) {
    const calcBox = await calculatorCanvas.boundingBox();
    const workerStatus = await page.getByTestId("worker-app-status").last().textContent().catch(() => "");
    throw new Error(
      `Expected Calculator canvas to change after Go/WASM scientific input. keys ${beforeKeyCount}->${afterKeyCount}, render ${beforeRenderCount}->${afterRenderCount}, box ${calcBox?.width}x${calcBox?.height}, status ${workerStatus}.`
    );
  }
  const beforeGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  const graphRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await page.keyboard.press("g");
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: graphRenderCount }
  );
  const afterGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeGraph === afterGraph) {
    throw new Error("Expected Calculator graph mode to redraw the shell-owned canvas.");
  }
  await expectCalculatorGraphFooterAboveButtons(calculatorCanvas);
  const beforeCosGraph = afterGraph;
  const beforeCosRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 2, 0, 7);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeCosRenderCount }
  );
  const afterCosGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeCosGraph === afterCosGraph) {
    throw new Error("Expected cos(x) graph preset to redraw the Calculator canvas.");
  }
  await expectCalculatorGraphFooterAboveButtons(calculatorCanvas);
  const beforeSquareGraph = afterCosGraph;
  const beforeSquareRenderCount = Number((await calculatorCanvas.getAttribute("data-render-count")) ?? "0");
  await clickCalculatorGraphButton(calculatorCanvas, 4, 0, 7);
  await page.waitForFunction(
    ({ selector, count }) => Number(document.querySelector(selector)?.getAttribute("data-render-count") ?? "0") > count,
    { selector: '[data-testid="worker-canvas-com.winnow.calculator"]', count: beforeSquareRenderCount }
  );
  const afterSquareGraph = await calculatorCanvas.evaluate((canvas) => canvas.toDataURL());
  if (beforeSquareGraph === afterSquareGraph) {
    throw new Error("Expected x^2 graph preset to redraw the Calculator canvas.");
  }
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
  if (beforeAngleGraph === afterAngleGraph) {
    throw new Error("Expected DEG/RAD toggle to redraw the Calculator graph viewport.");
  }
  await calculatorWindow.getByTestId("titlebar-com.winnow.calculator").click({ button: "right" });
  await page.getByTestId("context-menu-end-task").click();
  await page.locator('[data-testid="window-com.winnow.calculator"]').waitFor({ state: "detached" });
  await expectTaskbarRunningIndicator(page, "launch-calculator", false);
  await closeAllWindows(page, "system.app-store");
  console.log("e2e: resizing notepad window");
  const notepadWindow = page.locator('[data-testid="window-com.winnow.notepad"]');
  const beforeResize = await notepadWindow.boundingBox();
  if (!beforeResize) throw new Error("Could not read Notepad window bounds before resize.");
  const resizeHandle = page.locator('[data-testid="resize-com.winnow.notepad"]');
  const handleBox = await resizeHandle.boundingBox();
  if (!handleBox) throw new Error("Could not read Notepad resize handle bounds.");
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + handleBox.width / 2 + 96, handleBox.y + handleBox.height / 2 + 64, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  const afterResize = await notepadWindow.boundingBox();
  if (!afterResize) throw new Error("Could not read Notepad window bounds after resize.");
  if (afterResize.width <= beforeResize.width + 40 || afterResize.height <= beforeResize.height + 24) {
    throw new Error(`Notepad did not resize. Before ${beforeResize.width}x${beforeResize.height}, after ${afterResize.width}x${afterResize.height}.`);
  }
  console.log("e2e: maximizing notepad window");
  await notepadWindow.getByLabel("Maximize window").click();
  await page.waitForTimeout(100);
  const afterMaximize = await notepadWindow.boundingBox();
  if (!afterMaximize) throw new Error("Could not read Notepad window bounds after maximize.");
  if (afterMaximize.width <= afterResize.width + 80 || afterMaximize.height <= afterResize.height + 40) {
    throw new Error(
      `Notepad did not maximize. Before ${afterResize.width}x${afterResize.height}, after ${afterMaximize.width}x${afterMaximize.height}.`
    );
  }
  const maximizedFrame = page.frameLocator('[data-testid="iframe-com.winnow.notepad"]');
  const statusBarBox = await maximizedFrame.locator(".status-bar").boundingBox();
  const editorBox = await maximizedFrame.locator(".editor-shell").boundingBox();
  if (!statusBarBox || !editorBox) {
    throw new Error("Could not read Notepad editor/status layout after maximize.");
  }
  if (statusBarBox.height > 40 || editorBox.height <= statusBarBox.height * 4) {
    throw new Error(`Notepad status bar is too tall after maximize. Editor ${editorBox.height}, status ${statusBarBox.height}.`);
  }
  console.log("e2e: checking File Explorer create/open/save/reload workflow");
  await closeAllWindows(page, "com.winnow.notepad");
  const helloName = `hello-${Date.now()}.txt`;
  const helloInitial = "Drive workflow initial";
  const helloSaved = "Drive workflow saved";
  await createFileFromExplorer(page, helloName, helloInitial);
  await openFileFromExplorer(page, helloName);
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${helloName} - Notepad` }).waitFor({ timeout: 15_000 });
  let fileFrame = latestNotepadFrame(page);
  await expectFrameValue(fileFrame, helloInitial);
  await fileFrame.getByTestId("notepad-editor").fill(helloSaved);
  await fileFrame.getByTestId("save-button").click();
  await waitForText(() => fileFrame.getByTestId("save-result").textContent(), "Saved", 5_000);
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${helloName} - Notepad` }).waitFor({ timeout: 15_000 });
  fileFrame = latestNotepadFrame(page);
  await expectFrameValue(fileFrame, helloSaved);

  console.log("e2e: checking Notepad save dialog");
  const saveAsName = `save-as-${Date.now()}.txt`;
  await fileFrame.getByTestId("save-as-button").click();
  await page.getByTestId("file-dialog").waitFor();
  await page.getByTestId("save-dialog-uri").fill(`Documents:/${saveAsName}`);
  await page.getByTestId("confirm-save-dialog").click();
  await waitForText(() => fileFrame.getByTestId("save-result").textContent(), "Saved", 5_000);
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${saveAsName} - Notepad` }).waitFor({ timeout: 15_000 });

  console.log("e2e: checking Desktop files appear as desktop icons");
  await closeAllWindows(page, "com.winnow.notepad");
  await closeAllWindows(page, "system.file-explorer");
  const desktopName = `desktop-${Date.now()}.txt`;
  const renamedDesktopName = `desktop-renamed-${Date.now()}.txt`;
  const desktopInitial = "Pinned desktop file";
  await createFileFromExplorer(page, desktopName, desktopInitial, "vfs-root-Desktop--");
  await closeAllWindows(page, "system.file-explorer");
  const desktopFileIcon = page.getByTestId(`desktop-file-${desktopName}`);
  await desktopFileIcon.waitFor({ timeout: 10_000 });
  await desktopFileIcon.click({ button: "right" });
  await page.getByTestId("context-menu-rename-file").click();
  await page.getByTestId("desktop-rename-input").fill(renamedDesktopName);
  await page.getByTestId("desktop-rename-input").press("Enter");
  const renamedDesktopFileIcon = page.getByTestId(`desktop-file-${renamedDesktopName}`);
  await renamedDesktopFileIcon.waitFor({ timeout: 10_000 });
  await renamedDesktopFileIcon.click();
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${renamedDesktopName} - Notepad` }).waitFor({ timeout: 15_000 });
  const desktopFileFrame = latestNotepadFrame(page);
  await expectFrameValue(desktopFileFrame, desktopInitial);
  await closeAllWindows(page, "com.winnow.notepad");
  await renamedDesktopFileIcon.click({ button: "right" });
  await page.getByTestId("context-menu-delete-file").click();
  await page.getByTestId("desktop-delete-confirm-dialog").waitFor();
  await page.getByTestId("confirm-delete-desktop-file").click();
  await renamedDesktopFileIcon.waitFor({ state: "detached", timeout: 10_000 });

  console.log("e2e: checking local blob conflict handling");
  await closeAllWindows(page, "com.winnow.notepad");
  const conflictName = `conflict-${Date.now()}.txt`;
  await createFileFromExplorer(page, conflictName, "Conflict base");
  await openFileFromExplorer(page, conflictName);
  await page.locator('[data-testid="title-com.winnow.notepad"]', { hasText: `${conflictName} - Notepad` }).waitFor({ timeout: 15_000 });
  await openFileFromExplorer(page, conflictName);
  await page.locator('[data-testid="iframe-com.winnow.notepad"]').nth(1).waitFor({ state: "attached" });
  const staleFrame = notepadFrameAt(page, 0);
  const freshFrame = notepadFrameAt(page, 1);
  await expectFrameValue(staleFrame, "Conflict base");
  await expectFrameValue(freshFrame, "Conflict base");
  await freshFrame.getByTestId("notepad-editor").fill("Second writer wins");
  await freshFrame.getByTestId("save-button").click();
  await waitForText(() => freshFrame.getByTestId("save-result").textContent(), "Saved", 5_000);
  await page.locator('[data-testid="window-com.winnow.notepad"]').nth(0).dispatchEvent("mousedown");
  await staleFrame.getByTestId("notepad-editor").fill("Stale writer must not overwrite");
  await staleFrame.getByTestId("save-button").click();
  const conflictStatus = await waitForContains(() => staleFrame.getByTestId("save-result").textContent(), "Conflict", 5_000);
  if (!conflictStatus.includes("Conflict")) {
    throw new Error(`Expected stale Notepad save to report conflict, got: ${conflictStatus}`);
  }
  } finally {
    await browser.close();
  }
  console.log("e2e: shell boot and app launch smoke passed");
}

function start(command, args, env = {}) {
  const invocation = commandInvocation(command, args);
  const child = spawn(invocation.command, invocation.args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout.on("data", (chunk) => process.stdout.write(`[${args[1]}] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[${args[1]}] ${chunk}`));
  child.on("exit", (code) => {
    if (!stopping.has(child) && code && code !== 0) console.error(`${command} ${args.join(" ")} exited with ${code}`);
  });
  return child;
}

function buildStaticNotepad() {
  const invocation = commandInvocation("pnpm", ["--dir", "apps/examples-notepad", "exec", "vite", "build", "--base", "/"]);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd: root,
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`Failed to build static Notepad app. Exit code ${result.status}.`);
  }
}

function buildStaticCalculator() {
  const invocation = commandInvocation("pnpm", ["--filter", "@winnow/calculator-go", "build"]);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd: root,
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`Failed to build static Calculator app. Exit code ${result.status}.`);
  }
}

function startStaticServer(directory, port, manifestForPort) {
  const contentTypes = new Map([
    [".html", "text/html; charset=utf-8"],
    [".js", "text/javascript; charset=utf-8"],
    [".css", "text/css; charset=utf-8"],
    [".png", "image/png"],
    [".svg", "image/svg+xml"],
    [".json", "application/json; charset=utf-8"],
    [".wasm", "application/wasm"]
  ]);
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    if (url.pathname === "/winnow-manifest.json") {
      response.setHeader("Access-Control-Allow-Origin", "*");
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.end(JSON.stringify(manifestForPort(port)));
      return;
    }
    const requestedPath = path.normalize(path.join(directory, decodeURIComponent(url.pathname)));
    if (!requestedPath.startsWith(directory)) {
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
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

function notepadManifestForPort(port) {
  const origin = `http://127.0.0.1:${port}`;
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

function calculatorManifestForPort(port) {
  const origin = `http://127.0.0.1:${port}`;
  return {
    $schema: "https://winnow-os.dev/schemas/app-manifest.v1.json",
    manifestVersion: 1,
    id: "com.winnow.calculator",
    name: "Calculator",
    description: "Independent Go/WASM scientific and graphing calculator for WinNow OS.",
    version: "0.2.3",
    publisher: { name: "WinNow" },
    api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
    kind: "wasm-worker",
    entry: { url: `${origin}/adapter.js?v=0.2.3` },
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
  };
}

async function waitFor(url) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await isReady(url)) return;
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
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

async function expectFrameValue(frame, expected) {
  const value = await waitForText(() => frame.getByTestId("notepad-editor").inputValue(), expected, 5_000);
  if (value !== expected) {
    throw new Error(`Expected Notepad editor value ${JSON.stringify(expected)}, got ${JSON.stringify(value)}.`);
  }
}

async function createFileFromExplorer(page, name, content, rootTestId = "vfs-root-Documents--") {
  await page.getByTestId("open-file-explorer").click();
  const explorer = page.getByTestId("file-explorer-app").last();
  await explorer.waitFor();
  await explorer.getByTestId(rootTestId).click();
  const expectedRoot = rootUriFromTestId(rootTestId);
  const selectedRoot = await waitForText(() => explorer.getByTestId("vfs-current-root").textContent(), expectedRoot, 5_000);
  if (selectedRoot !== expectedRoot) {
    throw new Error(`Expected File Explorer root ${expectedRoot}, got ${selectedRoot}.`);
  }
  await explorer.getByTestId("new-file-name").fill(name);
  await explorer.getByTestId("new-file-content").fill(content);
  await explorer.getByTestId("create-text-file").click();
  await explorer.getByTestId(`file-entry-${name}`).waitFor({ timeout: 10_000 });
}

async function openFileFromExplorer(page, name) {
  await page.getByTestId("open-file-explorer").click();
  const explorer = page.getByTestId("file-explorer-app").last();
  await explorer.waitFor();
  await explorer.getByTestId(`open-file-${name}`).click();
}

async function closeAllWindows(page, appId) {
  const windows = page.locator(`[data-testid="window-${appId}"]`);
  while ((await windows.count()) > 0) {
    await windows.last().getByLabel("Close window").click();
    await page.waitForTimeout(50);
  }
}

async function expectNoHorizontalOverflow(locator, label) {
  const overflow = await locator.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }));
  if (overflow.scrollWidth > overflow.clientWidth + 2) {
    throw new Error(`${label} has horizontal overflow. clientWidth=${overflow.clientWidth}, scrollWidth=${overflow.scrollWidth}.`);
  }
}

async function expectMenuInsideViewport(page) {
  const box = await page.getByTestId("context-menu").boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error("Could not read context menu bounds.");
  if (box.x < 0 || box.y < 0 || box.x + box.width > viewport.width || box.y + box.height > viewport.height) {
    throw new Error(`Expected context menu to clamp inside viewport. Box ${JSON.stringify(box)}, viewport ${JSON.stringify(viewport)}.`);
  }
}

async function expectMenuItemDisabled(page, testId, label) {
  if (await page.getByTestId(testId).isEnabled()) {
    throw new Error(`Expected ${label} to be disabled.`);
  }
}

function rootUriFromTestId(rootTestId) {
  if (rootTestId === "vfs-root-Desktop--") return "Desktop:/";
  if (rootTestId === "vfs-root-AppData--system") return "AppData:/system";
  return "Documents:/";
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

function latestNotepadFrame(page) {
  return page.locator('[data-testid="iframe-com.winnow.notepad"]').last().contentFrame();
}

function notepadFrameAt(page, index) {
  return page.locator('[data-testid="iframe-com.winnow.notepad"]').nth(index).contentFrame();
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

async function expectTaskbarRunningIndicator(page, testId, expected) {
  await page.waitForFunction(
    ({ testId, expected }) => document.querySelector(`[data-testid="${testId}"]`)?.classList.contains("has-indicator") === expected,
    { testId, expected }
  );
}

async function expectBootScreenIfVisible(page) {
  const result = await page.locator('[data-testid="boot-screen"], .preboot-shell').evaluateAll((elements) => {
    const visible = elements.find((element) => {
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
    });
    if (!visible) return { visible: false, hasText: false, hasImage: false };
    return {
      visible: true,
      hasText: visible.textContent?.includes("Booting WinNow OS") ?? false,
      hasImage: Boolean(visible.querySelector("img"))
    };
  });
  if (!result.visible) return;
  if (!result.hasText) throw new Error("Expected visible boot screen to include Booting WinNow OS.");
  if (!result.hasImage) throw new Error("Expected visible boot screen to include the WinNow logo image.");
}

async function waitForLoadedDesktop(page) {
  await page.locator('[data-testid="desktop"][data-loaded="true"]').waitFor();
}

async function isReady(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch {
    return false;
  }
}

process.on("exit", () => {
  for (const server of servers) stop(server);
  for (const server of staticServers) server.close();
});

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const server of servers) stop(server);
    for (const server of staticServers) server.close();
  });

function stop(child) {
  if (!child.pid || child.killed) return;
  stopping.add(child);
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

function commandInvocation(command, args) {
  if (process.platform === "win32" && command === "pnpm") {
    return { command: process.env.ComSpec ?? "cmd.exe", args: ["/d", "/s", "/c", command, ...args] };
  }
  return { command, args };
}
