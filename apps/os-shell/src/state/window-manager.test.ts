import { describe, expect, it } from "vitest";
import { createCalculatorManifest } from "../services/calculator-manifest";
import { createNotepadManifest } from "../services/notepad-manifest";
import { systemWindowDefaults, windowManagerReducer, type WindowAction } from "./window-manager";

describe("window manager acceptance", () => {
  it("opens, moves, resizes, and closes Settings", () => {
    const opened = windowManagerReducer([], { type: "open-settings" });
    expect(opened).toHaveLength(1);
    expect(opened[0].title).toBe("Settings");

    const moved = windowManagerReducer(opened, { type: "move", id: opened[0].id, x: 220, y: 140 });
    expect(moved[0].rect).toMatchObject({ x: 220, y: 140 });

    const resized = windowManagerReducer(moved, { type: "resize", id: opened[0].id, width: 840, height: 620 });
    expect(resized[0].rect).toMatchObject({ width: 840, height: 620 });

    const maximized = windowManagerReducer(resized, {
      type: "maximize",
      id: opened[0].id,
      rect: { x: 8, y: 8, width: 1200, height: 760 }
    });
    expect(maximized[0].rect).toEqual({ x: 8, y: 8, width: 1200, height: 760 });
    expect(maximized[0].restoreRect).toEqual(resized[0].rect);

    const restored = windowManagerReducer(maximized, { type: "restore", id: opened[0].id });
    expect(restored[0].rect).toEqual(resized[0].rect);
    expect(restored[0].restoreRect).toBeUndefined();

    expect(windowManagerReducer(resized, { type: "close", id: opened[0].id })).toEqual([]);
  });

  it("opens Notepad from a registered manifest", () => {
    const manifest = createNotepadManifest("http://127.0.0.1:5174/");
    const opened = windowManagerReducer([], { type: "open-app", manifest });
    expect(opened[0]).toMatchObject({ appId: "com.winnow.notepad", title: "Notepad", kind: "iframe-app" });
  });

  it("opens App Store as a system window", () => {
    const opened = windowManagerReducer([], { type: "open-app-store" });
    expect(opened[0]).toMatchObject({ appId: "system.app-store", title: "App Store", kind: "system-module" });
  });

  it("opens File Explorer as a system window", () => {
    const opened = windowManagerReducer([], { type: "open-file-explorer" });
    expect(opened[0]).toMatchObject({ appId: "system.file-explorer", title: "File Explorer", kind: "system-module" });
  });

  it("opens Task Manager and records app lifecycle state", () => {
    const manifest = createNotepadManifest("http://127.0.0.1:5174/");
    const withApp = windowManagerReducer([], { type: "open-app", manifest });
    const withTaskManager = windowManagerReducer(withApp, { type: "open-task-manager" });

    expect(withTaskManager).toHaveLength(2);
    expect(withTaskManager[1]).toMatchObject({ appId: "system.task-manager", title: "Task Manager", kind: "system-module" });

    const withLifecycle = windowManagerReducer(withTaskManager, {
      type: "set-lifecycle",
      id: withApp[0].id,
      lifecycle: "crashed",
      statusMessage: "Handshake timed out"
    });
    expect(withLifecycle[0]).toMatchObject({ lifecycle: "crashed", statusMessage: "Handshake timed out" });

    const killed = windowManagerReducer(withLifecycle, { type: "close", id: withApp[0].id });
    expect(killed).toHaveLength(1);
    expect(killed[0].appId).toBe("system.task-manager");
  });

  it("opens Documentation as a system window", () => {
    const opened = windowManagerReducer([], { type: "open-documentation" });
    expect(opened[0]).toMatchObject({ appId: "system.documentation", title: "Documentation", kind: "system-module" });
  });

  it("opens system apps with content-friendly default bounds", () => {
    const compactDesktop = { width: 1280, height: 720 };
    const taskbarReserve = 64;
    const cases: Array<{ action: WindowAction; appId: keyof typeof systemWindowDefaults }> = [
      { action: { type: "open-settings" }, appId: "system.settings" },
      { action: { type: "open-app-store" }, appId: "system.app-store" },
      { action: { type: "open-file-explorer" }, appId: "system.file-explorer" },
      { action: { type: "open-task-manager" }, appId: "system.task-manager" },
      { action: { type: "open-documentation" }, appId: "system.documentation" }
    ];

    for (const { action, appId } of cases) {
      const [opened] = windowManagerReducer([], action);
      expect(opened).toMatchObject({
        appId,
        title: systemWindowDefaults[appId].title,
        rect: systemWindowDefaults[appId].rect
      });
      expect(opened.rect.width).toBeGreaterThanOrEqual(900);
      expect(opened.rect.x + opened.rect.width).toBeLessThanOrEqual(compactDesktop.width);
      expect(opened.rect.y + opened.rect.height).toBeLessThanOrEqual(compactDesktop.height - taskbarReserve);
    }
  });

  it("snaps a focused window left and restores its previous bounds", () => {
    const opened = windowManagerReducer([], { type: "open-settings" });
    const resized = windowManagerReducer(opened, { type: "resize", id: opened[0].id, width: 780, height: 520 });

    const snapped = windowManagerReducer(resized, {
      type: "snap",
      id: opened[0].id,
      snap: "left",
      rect: { x: 8, y: 8, width: 592, height: 688 }
    });

    expect(snapped[0]).toMatchObject({
      snap: "left",
      rect: { x: 8, y: 8, width: 592, height: 688 },
      restoreRect: resized[0].rect
    });

    const restored = windowManagerReducer(snapped, { type: "restore", id: opened[0].id });
    expect(restored[0]).toMatchObject({ rect: resized[0].rect, snap: undefined, restoreRect: undefined });
  });

  it("keeps wasm-worker canvas windows fixed-size", () => {
    const baseManifest = createCalculatorManifest("http://127.0.0.1:5276/adapter.js");
    const manifest = { ...baseManifest, window: { ...baseManifest.window, resizable: true } };
    const opened = windowManagerReducer([], { type: "open-app", manifest });
    const originalRect = opened[0].rect;

    const resized = windowManagerReducer(opened, { type: "resize", id: opened[0].id, width: 900, height: 720 });
    expect(resized[0].rect).toEqual(originalRect);

    const snapped = windowManagerReducer(resized, {
      type: "snap",
      id: opened[0].id,
      snap: "left",
      rect: { x: 8, y: 8, width: 640, height: 700 }
    });
    expect(snapped[0].rect).toEqual(originalRect);
    expect(snapped[0].snap).toBeUndefined();
    expect(snapped[0].restoreRect).toBeUndefined();

    const maximized = windowManagerReducer(snapped, {
      type: "maximize",
      id: opened[0].id,
      rect: { x: 8, y: 8, width: 1200, height: 760 }
    });
    expect(maximized[0].rect).toEqual(originalRect);
    expect(maximized[0].snap).toBeUndefined();
    expect(maximized[0].restoreRect).toBeUndefined();
  });

  it("repairs restored wasm-worker sessions to their manifest canvas size", () => {
    const manifest = createCalculatorManifest("http://127.0.0.1:5276/adapter.js");
    const opened = windowManagerReducer([], { type: "open-app", manifest });
    const saved = {
      ...opened[0],
      rect: { x: 8, y: 8, width: 920, height: 740 },
      snap: "left" as const,
      restoreRect: opened[0].rect
    };

    const hydrated = windowManagerReducer([], { type: "hydrate", windows: [saved] });

    expect(hydrated[0].rect).toEqual({ x: 8, y: 8, width: manifest.window.defaultWidth, height: manifest.window.defaultHeight });
    expect(hydrated[0].snap).toBeUndefined();
    expect(hydrated[0].restoreRect).toBeUndefined();
  });
});
