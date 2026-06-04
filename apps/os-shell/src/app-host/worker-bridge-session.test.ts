import { PROTOCOL, PROTOCOL_VERSION, type OsRequest, type Permission } from "@winnow/os-api";
import { InMemoryBlobDriver, InMemoryMetadataDriver } from "@winnow/storage";
import { describe, expect, it, vi } from "vitest";
import { NotificationStore } from "../services/notifications";
import { createCalculatorManifest } from "../services/calculator-manifest";
import { RpcDispatcher } from "../services/rpc-dispatcher";
import { defaultTheme } from "../services/theme";
import { WorkerBridgeSession, type WorkerLike } from "./worker-bridge-session";

describe("worker bridge acceptance and injection security", () => {
  it("handshakes over a MessageChannel and lets Calculator set its OS title", async () => {
    let transferredPort: MessagePort | null = null;
    const worker: WorkerLike = {
      postMessage: (_message, transfer) => {
        transferredPort = transfer?.[0] as MessagePort;
      },
      terminate: () => undefined
    };
    const titles: string[] = [];
    const session = createBridge(worker, titles);

    expect(session.handleWorkerMessage({ data: ready() })).toBe(true);
    expect(transferredPort).toBeTruthy();
    transferredPort!.start();
    transferredPort!.postMessage({ type: "app.ack", sessionSecret: session.sessionSecret });
    transferredPort!.postMessage(rpc(session, "window.setTitle", { title: "Calculator" }));

    await tick();
    expect(titles).toEqual(["Calculator"]);
  });

  it("denies a worker ack that replies with the wrong sessionSecret", async () => {
    let transferredPort: MessagePort | null = null;
    const worker: WorkerLike = {
      postMessage: (_message, transfer) => {
        transferredPort = transfer?.[0] as MessagePort;
      },
      terminate: () => undefined
    };
    const session = createBridge(worker, []);
    session.handleWorkerMessage({ data: ready() });
    transferredPort!.start();

    const response = new Promise<any>((resolve) => {
      transferredPort!.onmessage = (event) => resolve(event.data);
    });
    transferredPort!.postMessage({ type: "app.ack", sessionSecret: "wrong" });

    await expect(response).resolves.toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it("ignores RPC before ack and denies missing permissions after ack", async () => {
    let transferredPort: MessagePort | null = null;
    const worker: WorkerLike = {
      postMessage: (_message, transfer) => {
        transferredPort = transfer?.[0] as MessagePort;
      },
      terminate: () => undefined
    };
    const session = createBridge(worker, [], []);
    session.handleWorkerMessage({ data: ready() });
    transferredPort!.start();
    transferredPort!.postMessage(rpc(session, "window.setTitle", { title: "Before ack" }));
    await tick();

    const response = new Promise<any>((resolve) => {
      transferredPort!.onmessage = (event) => resolve(event.data);
    });
    transferredPort!.postMessage({ type: "app.ack", sessionSecret: session.sessionSecret });
    transferredPort!.postMessage(rpc(session, "window.setTitle", { title: "Denied" }));

    await expect(response).resolves.toMatchObject({ ok: false, error: { code: "permission_denied" } });
  });

  it("marks a worker crashed when wasm.worker.ready never arrives", () => {
    vi.useFakeTimers();
    const worker: WorkerLike = {
      postMessage: () => undefined,
      terminate: () => undefined
    };
    const crashes: string[] = [];
    const session = createBridge(worker, [], ["window:control:self"], {
      handshakeTimeoutMs: 50,
      onCrashed: (reason) => crashes.push(reason)
    });

    vi.advanceTimersByTime(50);
    expect(crashes[0]).toMatch(/ready/i);

    session.close();
    vi.useRealTimers();
  });
});

function createBridge(
  worker: WorkerLike,
  titles: string[],
  permissions: Permission[] = ["window:control:self"],
  overrides: Partial<ConstructorParameters<typeof WorkerBridgeSession>[0]> = {}
): WorkerBridgeSession {
  const manifest = { ...createCalculatorManifest("http://127.0.0.1:5276/adapter.js"), permissions: [...permissions] };
  return new WorkerBridgeSession({
    worker,
    manifest,
    windowId: "window-1",
    theme: defaultTheme,
    locale: "en-US",
    launchContext: { reason: "user-launch" },
    wasmUrl: "http://127.0.0.1:5276/calculator.wasm",
    canvas: { width: 360, height: 520, dpr: 1 },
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
    type: "wasm.worker.ready",
    appId: "com.winnow.calculator",
    manifestVersion: 1,
    requestedApiVersion: "1.0.0",
    nonce: "nonce"
  };
}

function rpc(session: WorkerBridgeSession, method: string, params: unknown): OsRequest {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    kind: "request",
    id: crypto.randomUUID(),
    appId: "com.winnow.calculator",
    sessionId: session.sessionId,
    sessionSecret: session.sessionSecret,
    method,
    params
  };
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}
