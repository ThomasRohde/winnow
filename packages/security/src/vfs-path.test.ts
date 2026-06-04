import { describe, expect, it } from "vitest";
import { normalizeVfsUri } from "./vfs-path";

const appId = "com.winnow.notepad";

describe("normalizeVfsUri", () => {
  it("maps safe document paths into the WinNow Drive prefix", () => {
    expect(normalizeVfsUri("Documents:/notes/today.txt", { appId })).toEqual({
      scheme: "Documents",
      relPath: "notes/today.txt",
      drivePath: "/winnow/users/default/Documents/notes/today.txt"
    });
  });

  it.each([
    "Documents:/../appdata/other",
    "Documents:/%2e%2e/x",
    "Documents:/%252e%252e/x",
    "Documents:/a/../../b",
    "AppData:/com.other.app/secrets",
    "Foo:/x",
    "Documents:/a\\..\\b",
    "Documents:/a%00.txt"
  ])("rejects traversal vector %s", (uri) => {
    expect(() => normalizeVfsUri(uri, { appId })).toThrow();
  });
});
