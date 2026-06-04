import { permissions, rpcMethodDefinitions } from "@winnow/os-api";
import { describe, expect, it } from "vitest";
import { documentedManifestKinds, documentedRpcMethods, documentationSections, searchDocumentation } from "./documentation-content";

describe("documentation content", () => {
  it("includes the required developer guide sections", () => {
    expect(documentationSections.map((section) => section.id)).toEqual([
      "overview",
      "iconography",
      "developer-quickstart",
      "architecture",
      "app-lifecycle",
      "manifest-reference",
      "adding-iframe-apps",
      "adding-wasm-apps",
      "api-reference",
      "storage-vfs",
      "runtime-modes",
      "app-store-registration",
      "independent-calculator",
      "system-apps",
      "security-model",
      "publishing",
      "testing",
      "troubleshooting"
    ]);
  });

  it("documents every active manifest kind", () => {
    expect([...documentedManifestKinds]).toEqual(["system-module", "iframe-app", "wasm-worker"]);
  });

  it("keeps the API reference in sync with rpc method definitions", () => {
    const actualMethods = documentedRpcMethods.map((entry) => entry.method).sort();
    const expectedMethods = Object.keys(rpcMethodDefinitions).sort();

    expect(actualMethods).toEqual(expectedMethods);
    for (const entry of documentedRpcMethods) {
      expect(entry.permission).toBe(rpcMethodDefinitions[entry.method].permission);
      expect(entry.description.length).toBeGreaterThan(12);
    }
  });

  it("lists every current permission in the API reference", () => {
    const apiSection = documentationSections.find((section) => section.id === "api-reference");
    const apiText = JSON.stringify(apiSection);

    for (const permission of permissions) {
      expect(apiText).toContain(permission);
    }
  });

  it("finds documentation by app-host and RPC terms", () => {
    expect(searchDocumentation("MessageChannel").map((section) => section.id)).toContain("security-model");
    expect(searchDocumentation("fs.writeText").map((section) => section.id)).toContain("api-reference");
    expect(searchDocumentation("wasm-worker").map((section) => section.id)).toEqual(
      expect.arrayContaining(["adding-wasm-apps", "manifest-reference"])
    );
    expect(searchDocumentation("manifest").map((section) => section.id)).toContain("manifest-reference");
    expect(searchDocumentation("Task Manager").map((section) => section.id)).toContain("system-apps");
    expect(searchDocumentation("permission_denied").map((section) => section.id)).toContain("api-reference");
    expect(searchDocumentation("Commands are monochrome").map((section) => section.id)).toContain("iconography");
  });

  it("has enough guide content to be useful in-app", () => {
    expect(documentationSections.length).toBeGreaterThanOrEqual(16);
    for (const section of documentationSections) {
      expect(section.blocks.length).toBeGreaterThanOrEqual(2);
    }
  });
});
