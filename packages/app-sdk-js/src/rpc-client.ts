import {
  appAckMessageSchema,
  osInitMessageSchema,
  PROTOCOL,
  PROTOCOL_VERSION,
  RPC_TIMEOUT_MS,
  type OsInitMessage,
  type OsRequest,
  type OsResponse,
  type VfsFileInfo,
  type WriteOptions
} from "@winnow/os-api";

export interface WinnowClient {
  init: OsInitMessage;
  request<TResult = unknown>(method: string, params: unknown): Promise<TResult>;
  window: {
    setTitle(title: string): Promise<void>;
  };
  fs: {
    readText(uri: string): Promise<string>;
    writeText(uri: string, content: string, options?: WriteOptions): Promise<VfsFileInfo>;
    stat(uri: string): Promise<VfsFileInfo | null>;
  };
  dialogs: {
    openFile(options?: { startUri?: string; extensions?: string[] }): Promise<VfsFileInfo | null>;
    saveFile(options: { suggestedUri: string; extensions?: string[] }): Promise<VfsFileInfo | null>;
  };
  notifications: {
    create(options: { title: string; body?: string }): Promise<string>;
  };
}

export interface ConnectOptions {
  appId: string;
  manifestVersion: number;
  requestedApiVersion: string;
  timeoutMs?: number;
}

export function connectWinnowApp(options: ConnectOptions): Promise<WinnowClient> {
  return new Promise((resolve, reject) => {
    const nonce = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("WinNow OS handshake timed out."));
    }, options.timeoutMs ?? RPC_TIMEOUT_MS);

    function onMessage(event: MessageEvent): void {
      const parsed = osInitMessageSchema.safeParse(event.data);
      if (!parsed.success || parsed.data.appId !== options.appId || event.ports.length !== 1) {
        return;
      }

      window.clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      const init = parsed.data as OsInitMessage;
      const port = event.ports[0];
      port.start();
      port.postMessage(appAckMessageSchema.parse({ type: "app.ack", sessionSecret: init.sessionSecret }));
      resolve(createWinnowClient(init, port, options.timeoutMs));
    }

    window.addEventListener("message", onMessage);
    window.parent.postMessage(
      {
        protocol: PROTOCOL,
        v: PROTOCOL_VERSION,
        type: "app.ready",
        appId: options.appId,
        manifestVersion: options.manifestVersion,
        requestedApiVersion: options.requestedApiVersion,
        nonce
      },
      "*"
    );
  });
}

export function createWinnowClient(init: OsInitMessage, port: MessagePort, timeoutMs = RPC_TIMEOUT_MS): WinnowClient {
  let nextId = 0;
  const inflight = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (reason?: unknown) => void; timeout: ReturnType<typeof setTimeout> }
  >();

  port.onmessage = (event: MessageEvent<OsResponse>) => {
    const response = event.data;
    if (response?.protocol !== PROTOCOL || response.kind !== "response") return;
    const pending = inflight.get(response.id);
    if (!pending) return;
    globalThis.clearTimeout(pending.timeout);
    inflight.delete(response.id);
    if (response.ok) {
      pending.resolve(response.result);
    } else {
      const error = new Error(response.error?.message ?? "WinNow RPC failed.");
      Object.assign(error, { code: response.error?.code, details: response.error?.details });
      pending.reject(error);
    }
  };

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
      port.postMessage(payload);
    });
  }

  return {
    init,
    request,
    window: {
      setTitle: (title) => request<void>("window.setTitle", { title })
    },
    fs: {
      readText: (uri) => request<string>("fs.readText", { uri }),
      writeText: (uri, content, options) => request<VfsFileInfo>("fs.writeText", { uri, content, options }),
      stat: (uri) => request<VfsFileInfo | null>("fs.stat", { uri })
    },
    dialogs: {
      openFile: (options = {}) => request<VfsFileInfo | null>("dialogs.openFile", options),
      saveFile: (options) => request<VfsFileInfo | null>("dialogs.saveFile", options)
    },
    notifications: {
      create: (options) => request<string>("notifications.create", options)
    }
  };
}
