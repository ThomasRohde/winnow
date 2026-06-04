import {
  appAckMessageSchema,
  canvasKeyEventSchema,
  canvasPointerEventSchema,
  canvasRenderMessageSchema,
  osResponseSchema,
  PROTOCOL,
  PROTOCOL_VERSION,
  RPC_TIMEOUT_MS,
  wasmWorkerInitMessageSchema,
  type CanvasCommand,
  type CanvasInfo,
  type CanvasKeyEvent,
  type CanvasPointerEvent,
  type OsInitMessage,
  type OsRequest,
  type OsResponse
} from "@winnow/os-api";

export interface WinnowWasmClient {
  init: OsInitMessage;
  worker: {
    wasmUrl: string;
    canvas: CanvasInfo;
  };
  request<TResult = unknown>(method: string, params: unknown): Promise<TResult>;
  window: {
    setTitle(title: string): Promise<void>;
  };
}

export interface ConnectOptions {
  appId: string;
  manifestVersion: number;
  requestedApiVersion: string;
  timeoutMs?: number;
  scope?: WorkerScopeLike;
}

export interface WorkerScopeLike extends EventTarget {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage?: ((event: MessageEvent) => void) | null;
}

export interface WasmHostOptions<TExports extends WebAssembly.Exports = WebAssembly.Exports> {
  wasmUrl: string;
  os: WinnowWasmClient;
  imports?: WebAssembly.Imports;
  fetchBytes?(url: string): Promise<Uint8Array>;
  instantiate?(
    bytes: Uint8Array,
    imports?: WebAssembly.Imports
  ): Promise<WebAssembly.WebAssemblyInstantiatedSource | WebAssembly.Instance>;
}

export interface WasmHost<TExports extends WebAssembly.Exports = WebAssembly.Exports> {
  instance: WebAssembly.Instance;
  exports: TExports;
}

export interface CanvasHost {
  render(commands: CanvasCommand[]): void;
  onPointer(handler: (event: CanvasPointerEvent) => void): () => void;
  onKey(handler: (event: CanvasKeyEvent) => void): () => void;
}

const canvasPointerHandlers = new Set<(event: CanvasPointerEvent) => void>();
const canvasKeyHandlers = new Set<(event: CanvasKeyEvent) => void>();

export function connectToOS(options: ConnectOptions): Promise<WinnowWasmClient> {
  const scope = options.scope ?? (globalThis as unknown as WorkerScopeLike);
  return new Promise((resolve, reject) => {
    const timeout = globalThis.setTimeout(() => {
      scope.removeEventListener("message", onMessage as EventListener);
      reject(new Error("WinNow OS worker handshake timed out."));
    }, options.timeoutMs ?? RPC_TIMEOUT_MS);

    function onMessage(event: MessageEvent): void {
      const parsed = wasmWorkerInitMessageSchema.safeParse(event.data);
      if (!parsed.success || parsed.data.os.appId !== options.appId || event.ports.length !== 1) {
        return;
      }

      globalThis.clearTimeout(timeout);
      scope.removeEventListener("message", onMessage as EventListener);
      const port = event.ports[0];
      startPort(port);
      postPortMessage(port, appAckMessageSchema.parse({ type: "app.ack", sessionSecret: parsed.data.os.sessionSecret }));
      resolve(createWinnowWasmClient(parsed.data.os, port, parsed.data.wasmUrl, parsed.data.canvas, options.timeoutMs));
    }

    scope.addEventListener("message", onMessage as EventListener);
    scope.postMessage({
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "wasm.worker.ready",
      appId: options.appId,
      manifestVersion: options.manifestVersion,
      requestedApiVersion: options.requestedApiVersion,
      nonce: crypto.randomUUID()
    });
  });
}

export function createWinnowWasmClient(
  init: OsInitMessage,
  port: MessagePort,
  wasmUrl: string,
  canvas: CanvasInfo,
  timeoutMs = RPC_TIMEOUT_MS
): WinnowWasmClient {
  let nextId = 0;
  const inflight = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (reason?: unknown) => void; timeout: ReturnType<typeof setTimeout> }
  >();

  setPortMessageHandler(port, (message: unknown) => {
    const pointer = canvasPointerEventSchema.safeParse(message);
    if (pointer.success) {
      dispatchCanvasPointer(pointer.data);
      return;
    }
    const key = canvasKeyEventSchema.safeParse(message);
    if (key.success) {
      dispatchCanvasKey(key.data);
      return;
    }
    const parsed = osResponseSchema.safeParse(message);
    if (!parsed.success) return;
    const pending = inflight.get(parsed.data.id);
    if (!pending) return;
    globalThis.clearTimeout(pending.timeout);
    inflight.delete(parsed.data.id);
    if (parsed.data.ok) {
      pending.resolve(parsed.data.result);
    } else {
      const error = new Error(parsed.data.error?.message ?? "WinNow RPC failed.");
      Object.assign(error, { code: parsed.data.error?.code, details: parsed.data.error?.details });
      pending.reject(error);
    }
  });

  function request<TResult = unknown>(method: string, params: unknown): Promise<TResult> {
    const id = `${Date.now()}-${++nextId}`;
    const payload: OsRequest = {
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      kind: "request",
      id,
      appId: init.appId,
      sessionId: init.sessionId,
      sessionSecret: init.sessionSecret,
      method,
      params
    };
    return new Promise<TResult>((resolve, reject) => {
      const timeout = globalThis.setTimeout(() => {
        inflight.delete(id);
        reject(new Error(`WinNow RPC timed out: ${method}`));
      }, timeoutMs);
      inflight.set(id, { resolve: resolve as (value: unknown) => void, reject, timeout });
      postPortMessage(port, payload);
    });
  }

  return {
    init,
    worker: { wasmUrl, canvas },
    request,
    window: {
      setTitle: (title) => request<void>("window.setTitle", { title })
    }
  };
}

export async function createWasmHost<TExports extends WebAssembly.Exports = WebAssembly.Exports>(
  options: WasmHostOptions<TExports>
): Promise<WasmHost<TExports>> {
  const bytes = options.fetchBytes ? await options.fetchBytes(options.wasmUrl) : await defaultFetchBytes(options.wasmUrl);
  const instantiated = await (options.instantiate ?? WebAssembly.instantiate)(bytes, options.imports ?? {});
  const instance = instantiated instanceof WebAssembly.Instance ? instantiated : instantiated.instance;
  return { instance, exports: instance.exports as TExports };
}

export function createCanvasHost(scope: WorkerScopeLike = globalThis as unknown as WorkerScopeLike): CanvasHost {
  const seenEvents = new WeakSet<MessageEvent>();
  const onMessage = (event: MessageEvent) => {
    if (seenEvents.has(event)) return;
    seenEvents.add(event);
    const parsed = canvasPointerEventSchema.safeParse(event.data);
    if (parsed.success) {
      dispatchCanvasPointer(parsed.data);
      return;
    }
    const key = canvasKeyEventSchema.safeParse(event.data);
    if (key.success) dispatchCanvasKey(key.data);
  };
  scope.addEventListener("message", onMessage as EventListener);
  return {
    render(commands) {
      scope.postMessage(
        canvasRenderMessageSchema.parse({
          protocol: PROTOCOL,
          v: PROTOCOL_VERSION,
          type: "canvas.render",
          commands
        })
      );
    },
    onPointer(handler) {
      canvasPointerHandlers.add(handler);
      return () => {
        canvasPointerHandlers.delete(handler);
        if (canvasPointerHandlers.size === 0 && canvasKeyHandlers.size === 0) {
          scope.removeEventListener("message", onMessage as EventListener);
        }
      };
    },
    onKey(handler) {
      canvasKeyHandlers.add(handler);
      return () => {
        canvasKeyHandlers.delete(handler);
        if (canvasPointerHandlers.size === 0 && canvasKeyHandlers.size === 0) {
          scope.removeEventListener("message", onMessage as EventListener);
        }
      };
    }
  };
}

async function defaultFetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch WASM module: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function startPort(port: MessagePort): void {
  if ("start" in port && typeof port.start === "function") port.start();
}

function postPortMessage(port: MessagePort, message: unknown): void {
  port.postMessage(message);
}

function dispatchCanvasPointer(event: CanvasPointerEvent): void {
  for (const handler of canvasPointerHandlers) handler(event);
}

function dispatchCanvasKey(event: CanvasKeyEvent): void {
  for (const handler of canvasKeyHandlers) handler(event);
}

function setPortMessageHandler(port: MessagePort, handler: (message: unknown) => void): void {
  if ("addEventListener" in port && typeof port.addEventListener === "function") {
    port.addEventListener("message", (event: MessageEvent<unknown>) => handler(event.data));
    startPort(port);
    return;
  }
  const nodePort = port as unknown as { on(event: "message", listener: (message: unknown) => void): void };
  nodePort.on("message", handler);
}
