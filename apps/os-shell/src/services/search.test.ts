import { describe, expect, it } from "vitest";
import { createCalculatorManifest } from "./calculator-manifest";
import { createNotepadManifest } from "./notepad-manifest";
import { searchShell } from "./search";

describe("shell search", () => {
  it("finds registered apps and system commands by name", () => {
    const results = searchShell("note", [createNotepadManifest("https://apps.example.test/notepad/"), createCalculatorManifest()]);

    expect(results[0]).toMatchObject({ kind: "app", id: "com.winnow.notepad", title: "Notepad" });
  });

  it("returns system destinations for settings and tasks", () => {
    expect(searchShell("settings", [])).toContainEqual(
      expect.objectContaining({ kind: "system", id: "system.settings", title: "Settings" })
    );
    expect(searchShell("task", [])).toContainEqual(
      expect.objectContaining({ kind: "system", id: "system.task-manager", title: "Task Manager" })
    );
    expect(searchShell("docs", [])).toContainEqual(
      expect.objectContaining({ kind: "system", id: "system.documentation", title: "Documentation" })
    );
  });

  it("returns pinned defaults for an empty query", () => {
    expect(searchShell("", [createNotepadManifest("https://apps.example.test/notepad/")]).map((result) => result.id)).toEqual([
      "system.settings",
      "system.app-store",
      "system.file-explorer",
      "system.task-manager",
      "system.documentation",
      "com.winnow.notepad"
    ]);
  });
});
