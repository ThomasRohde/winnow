import { MessageChannel } from "node:worker_threads";
import { describe, expect, it, vi } from "vitest";
import { API_VERSION, PROTOCOL, PROTOCOL_VERSION, type OsResponse } from "@winnow/os-api";
import { connectToOS, createCanvasHost, createWasmHost } from "./rpc-client";

describe("@winnow/app-sdk-wasm", () => {
  it("connects to the OS from a worker and can request a title change", async () => {
    const scope = new FakeWorkerScope();
    const pending = connectToOS({
      appId: "com.winnow.calculator",
      manifestVersion: 1,
      requestedApiVersion: API_VERSION,
      scope,
      timeoutMs: 500
    });
    const ready = scope.sent[0];
    expect(ready).toMatchObject({ type: "wasm.worker.ready", appId: "com.winnow.calculator" });

    const channel = new MessageChannel();
    scope.dispatch({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "wasm.worker.init",
      wasmUrl: "http://127.0.0.1:5276/calculator.wasm",
      canvas: { width: 360, height: 520, dpr: 1 },
      os: {
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "os.init",
        appId: "com.winnow.calculator",
        sessionId: "session",
        sessionSecret: "secret",
        apiVersion: API_VERSION,
        grantedPermissions: ["window:control:self"],
        launchContext: { reason: "user-launch" },
        theme: theme(),
        locale: "en-US"
      }
    }, [channel.port1 as unknown as MessagePort]);

    const client = await pending;
    const firstMessage = new Promise<any>((resolve) => {
      channel.port2.on("message", resolve);
    });
    await expect(firstMessage).resolves.toMatchObject({ type: "app.ack", sessionSecret: "secret" });

    const request = new Promise<any>((resolve) => {
      channel.port2.once("message", resolve);
    });
    const titlePromise = client.window.setTitle("Calculator");
    const payload = await request;
    expect(payload).toMatchObject({ method: "window.setTitle", params: { title: "Calculator" } });
    channel.port2.postMessage(response(payload.id));
    await expect(titlePromise).resolves.toBeUndefined();
  });

  it("times out when the OS init never arrives", async () => {
    await expect(
      connectToOS({
        appId: "com.winnow.calculator",
        manifestVersion: 1,
        requestedApiVersion: API_VERSION,
        scope: new FakeWorkerScope(),
        timeoutMs: 1
      })
    ).rejects.toThrow("timed out");
  });

  it("surfaces WASM instantiation failures", async () => {
    await expect(
      createWasmHost({
        wasmUrl: "http://127.0.0.1:5276/calculator.wasm",
        os: {} as any,
        fetchBytes: async () => new Uint8Array([1, 2, 3]),
        instantiate: vi.fn(async () => {
          throw new Error("bad wasm");
        })
      })
    ).rejects.toThrow("bad wasm");
  });

  it("delivers canvas pointer events over the bridge port", async () => {
    const scope = new FakeWorkerScope();
    const pending = connectToOS({
      appId: "com.winnow.calculator",
      manifestVersion: 1,
      requestedApiVersion: API_VERSION,
      scope,
      timeoutMs: 500
    });
    const channel = new MessageChannel();
    scope.dispatch(initMessage(), [channel.port1 as unknown as MessagePort]);
    await pending;

    const canvas = createCanvasHost(scope);
    const pointer = new Promise<any>((resolve) => {
      canvas.onPointer(resolve);
    });
    channel.port2.postMessage({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "canvas.pointer",
      event: "pointerdown",
      x: 10,
      y: 20,
      width: 360,
      height: 520
    });

    await expect(pointer).resolves.toMatchObject({ event: "pointerdown", x: 10, y: 20 });
  });

  it("delivers canvas key events over the bridge port", async () => {
    const scope = new FakeWorkerScope();
    const pending = connectToOS({
      appId: "com.winnow.calculator",
      manifestVersion: 1,
      requestedApiVersion: API_VERSION,
      scope,
      timeoutMs: 500
    });
    const channel = new MessageChannel();
    scope.dispatch(initMessage(), [channel.port1 as unknown as MessagePort]);
    await pending;

    const canvas = createCanvasHost(scope);
    const key = new Promise<any>((resolve) => {
      canvas.onKey(resolve);
    });
    channel.port2.postMessage({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "canvas.key",
      key: "Enter",
      code: "Enter"
    });

    await expect(key).resolves.toMatchObject({ key: "Enter", code: "Enter" });
  });
});

class FakeWorkerScope extends EventTarget {
  readonly sent: unknown[] = [];

  postMessage(message: unknown): void {
    this.sent.push(message);
  }

  dispatch(data: unknown, ports: MessagePort[] = []): void {
    this.dispatchEvent(new MessageEvent("message", { data, ports }));
  }
}

function theme() {
  return {
    mode: "light",
    accent: "#2563eb",
    colors: {
      bg: "#ffffff",
      surface: "#f8fafc",
      text: "#0f172a",
      subtext: "#475569",
      border: "#cbd5e1",
      accent: "#2563eb",
      danger: "#dc2626"
    },
    radius: { sm: 4, md: 6, lg: 8 },
    density: "comfortable",
    motion: "full",
    fontFamily: "Arial, sans-serif"
  };
}

function initMessage() {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    type: "wasm.worker.init",
    wasmUrl: "http://127.0.0.1:5276/calculator.wasm",
    canvas: { width: 360, height: 520, dpr: 1 },
    os: {
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "os.init",
      appId: "com.winnow.calculator",
      sessionId: "session",
      sessionSecret: "secret",
      apiVersion: API_VERSION,
      grantedPermissions: ["window:control:self"],
      launchContext: { reason: "user-launch" },
      theme: theme(),
      locale: "en-US"
    }
  };
}

function response(id: string): OsResponse {
  return {
    protocol: PROTOCOL,
    v: PROTOCOL_VERSION,
    kind: "response",
    id,
    ok: true
  };
}
