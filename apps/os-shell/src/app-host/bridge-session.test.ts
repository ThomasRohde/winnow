import { PROTOCOL, PROTOCOL_VERSION, type OsRequest } from "@winnow/os-api";
import { InMemoryBlobDriver, InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it, vi } from "vitest";
import { NotificationStore } from "../services/notifications";
import { createNotepadManifest } from "../services/notepad-manifest";
import { RpcDispatcher } from "../services/rpc-dispatcher";
import { defaultTheme } from "../services/theme";
import { IframeBridgeSession, type WindowProxyLike } from "./bridge-session";

describe("iframe bridge acceptance and injection security", () => {
  it("handshakes over a MessageChannel and lets Notepad set its OS title", async () => {
    let transferredPort: MessagePort | null = null;
    const fakeWindow: WindowProxyLike = {
      postMessage: (_message, _targetOrigin, transfer) => {
        transferredPort = transfer?.[0] as MessagePort;
      }
    };
    const titles: string[] = [];
    const session = createBridge(fakeWindow, titles);

    expect(session.handleWindowMessage({ source: fakeWindow as MessageEventSource, data: ready() })).toBe(true);
    expect(transferredPort).toBeTruthy();
    transferredPort!.start();
    transferredPort!.postMessage({ type: "app.ack", sessionSecret: session.sessionSecret });
    transferredPort!.postMessage(rpc(session, "window.setTitle", { title: "Untitled - Notepad" }));

    await tick();
    expect(titles).toEqual(["Untitled - Notepad"]);
  });

  it("denies an iframe ack that replies with the wrong sessionSecret", async () => {
    let transferredPort: MessagePort | null = null;
    const fakeWindow: WindowProxyLike = {
      postMessage: (_message, _targetOrigin, transfer) => {
        transferredPort = transfer?.[0] as MessagePort;
      }
    };
    const session = createBridge(fakeWindow, []);
    session.handleWindowMessage({ source: fakeWindow as MessageEventSource, data: ready() });
    transferredPort!.start();

    const response = new Promise<any>((resolve) => {
      transferredPort!.onmessage = (event) => resolve(event.data);
    });
    transferredPort!.postMessage({ type: "app.ack", sessionSecret: "wrong" });

    await expect(response).resolves.toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it("ignores a second hidden iframe posting RPC without the transferred port", () => {
    const trustedWindow: WindowProxyLike = { postMessage: () => undefined };
    const attackerWindow: WindowProxyLike = { postMessage: () => undefined };
    const session = createBridge(trustedWindow, []);
    const accepted = session.handleWindowMessage({
      source: attackerWindow as MessageEventSource,
      data: rpc(session, "window.setTitle", { title: "Injected" })
    });
    expect(accepted).toBe(false);
  });

  it("marks an app crashed when app.ready never arrives", () => {
    vi.useFakeTimers();
    const fakeWindow: WindowProxyLike = { postMessage: () => undefined };
    const crashes: string[] = [];
    const session = createBridge(fakeWindow, [], {
      handshakeTimeoutMs: 50,
      onCrashed: (reason) => crashes.push(reason)
    });

    vi.advanceTimersByTime(49);
    expect(crashes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(crashes[0]).toMatch(/ready/i);

    session.close();
    vi.useRealTimers();
  });
});

function createBridge(
  fakeWindow: WindowProxyLike,
  titles: string[],
  overrides: Partial<ConstructorParameters<typeof IframeBridgeSession>[0]> = {}
): IframeBridgeSession {
  const manifest = createNotepadManifest("http://127.0.0.1:5174/");
  return new IframeBridgeSession({
    iframeWindow: fakeWindow,
    manifest,
    windowId: "window-1",
    theme: defaultTheme,
    locale: "en-US",
    launchContext: { reason: "user-launch" },
    dispatcher: new RpcDispatcher({
      metadata: new InMemoryMetadataDriver(),
      blobs: new InMemoryBlobDriver(),
      notifications: new NotificationStore(),
      setWindowTitle: (_windowId, title) => titles.push(title)
    }),
    ...overrides
  });
}

function ready() {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    type: "app.ready",
    appId: "com.winnow.notepad",
    manifestVersion: 1,
    requestedApiVersion: "1.0.0",
    nonce: "nonce"
  };
}

function rpc(session: IframeBridgeSession, method: string, params: unknown): OsRequest {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    kind: "request",
    id: crypto.randomUUID(),
    appId: "com.winnow.notepad",
    sessionId: session.sessionId,
    sessionSecret: session.sessionSecret,
    method,
    params
  };
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}
