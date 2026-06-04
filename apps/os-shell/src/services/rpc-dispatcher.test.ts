import { PROTOCOL, PROTOCOL_VERSION, type OsRequest, type Permission } from "@winnow/os-api";
import { InMemoryBlobDriver, InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it } from "vitest";
import { NotificationStore } from "./notifications";
import { RpcDispatcher, type RpcSession } from "./rpc-dispatcher";

const baseSession: RpcSession = {
  appId: "com.winnow.notepad",
  sessionId: "session-1",
  sessionSecret: "correct-secret",
  grantedPermissions: [
    "window:control:self",
    "fs:documents:read",
    "fs:documents:write",
    "dialogs:open-file",
    "dialogs:save-file",
    "notifications:create"
  ],
  windowId: "window-1"
};

function request(method: string, params: unknown, sessionSecret = baseSession.sessionSecret): OsRequest {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    kind: "request",
    id: crypto.randomUUID(),
    appId: baseSession.appId,
    sessionId: baseSession.sessionId,
    sessionSecret,
    method,
    params
  };
}

function dispatcher() {
  const notifications = new NotificationStore();
  const blobs = new InMemoryBlobDriver();
  const titles: string[] = [];
  return {
    blobs,
    notifications,
    titles,
    rpc: new RpcDispatcher({
      metadata: new InMemoryMetadataDriver(),
      blobs,
      notifications,
      openFileDialog: async () => ({
        uri: "Documents:/opened.txt",
        name: "opened.txt",
        kind: "file",
        size: 0,
        updatedAt: "2026-06-01T00:00:00.000Z",
        versionId: "v1"
      }),
      saveFileDialog: async () => ({
        uri: "Documents:/saved.txt",
        name: "saved.txt",
        kind: "file",
        size: 0,
        updatedAt: "2026-06-01T00:00:00.000Z",
        versionId: "v1"
      }),
      setWindowTitle: (_windowId, title) => titles.push(title)
    })
  };
}

describe("RPC contract and security gates", () => {
  it("denies a request with the wrong sessionSecret", async () => {
    const { rpc } = dispatcher();
    const response = await rpc.dispatch(request("window.setTitle", { title: "Forged" }, "wrong-secret"), baseSession);
    expect(response).toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it.each([
    ["window.setTitle", { title: "Denied" }, "window:control:self"],
    ["fs.readText", { uri: "Documents:/safe.txt" }, "fs:documents:read"],
    ["fs.writeText", { uri: "Documents:/safe.txt", content: "x" }, "fs:documents:write"],
    ["fs.stat", { uri: "Documents:/safe.txt" }, "fs:documents:read"],
    ["dialogs.openFile", { startUri: "Documents:/" }, "dialogs:open-file"],
    ["dialogs.saveFile", { suggestedUri: "Documents:/safe.txt" }, "dialogs:save-file"],
    ["notifications.create", { title: "Denied" }, "notifications:create"]
  ])("denies %s without its permission", async (method, params, permission) => {
    const { rpc } = dispatcher();
    const session = {
      ...baseSession,
      grantedPermissions: baseSession.grantedPermissions.filter((grant) => grant !== permission) as Permission[]
    };
    const response = await rpc.dispatch(request(method, params), session);
    expect(response).toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it("rejects traversal before storage drivers receive a path", async () => {
    const { rpc } = dispatcher();
    const response = await rpc.dispatch(request("fs.writeText", { uri: "Documents:/../appdata/other", content: "x" }), baseSession);
    expect(response).toMatchObject({ ok: false, error: { code: "invalid_request" } });
  });

  it("denies a malicious app that attempts to read Documents without a grant", async () => {
    const { rpc, blobs } = dispatcher();
    await blobs.write("/winnow/users/default/Documents/secret.txt", new TextEncoder().encode("classified"));
    const maliciousSession: RpcSession = {
      ...baseSession,
      appId: "com.attacker.app",
      grantedPermissions: ["window:control:self"]
    };
    const maliciousRequest: OsRequest = {
      ...request("fs.readText", { uri: "Documents:/secret.txt" }),
      appId: maliciousSession.appId,
      sessionId: maliciousSession.sessionId,
      sessionSecret: maliciousSession.sessionSecret
    };

    const response = await rpc.dispatch(maliciousRequest, maliciousSession);

    expect(response).toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it("reads text written through the local BlobDriver", async () => {
    const { rpc } = dispatcher();
    const write = await rpc.dispatch(request("fs.writeText", { uri: "Documents:/notepad.txt", content: "persist me" }), baseSession);
    expect(write.ok).toBe(true);

    const read = await rpc.dispatch(request("fs.readText", { uri: "Documents:/notepad.txt" }), baseSession);
    expect(read).toMatchObject({ ok: true, result: "persist me" });

    const stat = await rpc.dispatch(request("fs.stat", { uri: "Documents:/notepad.txt" }), baseSession);
    expect(stat).toMatchObject({ ok: true, result: { uri: "Documents:/notepad.txt", versionId: expect.any(String), size: 10 } });
  });

  it("returns not_found for missing text files", async () => {
    const { rpc } = dispatcher();
    const response = await rpc.dispatch(request("fs.readText", { uri: "Documents:/missing.txt" }), baseSession);
    expect(response).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("opens and saves file dialogs through OS-owned callbacks", async () => {
    const { rpc } = dispatcher();

    await expect(rpc.dispatch(request("dialogs.openFile", { startUri: "Documents:/" }), baseSession)).resolves.toMatchObject({
      ok: true,
      result: { uri: "Documents:/opened.txt" }
    });
    await expect(rpc.dispatch(request("dialogs.saveFile", { suggestedUri: "Documents:/saved.txt" }), baseSession)).resolves.toMatchObject({
      ok: true,
      result: { uri: "Documents:/saved.txt" }
    });
  });

  it("rejects malformed file dialog params", async () => {
    const { rpc } = dispatcher();
    const response = await rpc.dispatch(request("dialogs.saveFile", { suggestedUri: "" }), baseSession);

    expect(response).toMatchObject({ ok: false, error: { code: "invalid_request" } });
  });

  it("stores notification titles as literal text", async () => {
    const { rpc, notifications } = dispatcher();
    const title = "<img src=x onerror=alert(1)>";
    const response = await rpc.dispatch(request("notifications.create", { title }), baseSession);
    expect(response.ok).toBe(true);
    expect(notifications.list()[0].title).toBe(title);
  });

  it("updates the OS-owned title bar for window.setTitle", async () => {
    const { rpc, titles } = dispatcher();
    const response = await rpc.dispatch(request("window.setTitle", { title: "Untitled - Notepad" }), baseSession);
    expect(response.ok).toBe(true);
    expect(titles).toEqual(["Untitled - Notepad"]);
  });
});
