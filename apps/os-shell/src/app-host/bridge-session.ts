import {
  API_VERSION,
  HANDSHAKE_TIMEOUT_MS,
  PROTOCOL,
  PROTOCOL_VERSION,
  appAckMessageSchema,
  appReadyMessageSchema,
  type LaunchContext,
  type OsInitMessage,
  type Permission,
  type ThemeTokens
} from "@winnow/os-api";
import type { AppManifest } from "@winnow/app-manifest";
import type { RpcDispatcher, RpcSession } from "../services/rpc-dispatcher";

export interface BridgeSessionOptions {
  iframeWindow: WindowProxyLike;
  manifest: AppManifest;
  windowId: string;
  theme: ThemeTokens;
  locale: string;
  launchContext: LaunchContext;
  dispatcher: RpcDispatcher;
  onConnected?: () => void;
  onCrashed?: (reason: string) => void;
  handshakeTimeoutMs?: number;
}

export interface WindowProxyLike {
  postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
}

export class IframeBridgeSession {
  readonly sessionId = crypto.randomUUID();
  readonly sessionSecret = randomSecret();
  private port: MessagePort | null = null;
  private acked = false;
  private crashed = false;
  private readonly handshakeTimer: ReturnType<typeof setTimeout>;
  private readonly rpcSession: RpcSession;

  constructor(private readonly options: BridgeSessionOptions) {
    this.rpcSession = {
      appId: options.manifest.id,
      sessionId: this.sessionId,
      sessionSecret: this.sessionSecret,
      grantedPermissions: options.manifest.permissions as Permission[],
      windowId: options.windowId
    };
    this.handshakeTimer = setTimeout(() => {
      this.crash("App handshake timed out before app.ready.");
    }, options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS);
  }

  handleWindowMessage(event: Pick<MessageEvent, "data" | "source">): boolean {
    if (this.crashed) return false;
    const ready = appReadyMessageSchema.safeParse(event.data);
    if (!ready.success) return false;
    if (event.source !== this.options.iframeWindow) return false;
    if (ready.data.appId !== this.options.manifest.id || ready.data.requestedApiVersion !== API_VERSION) return false;

    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    port1.onmessage = (message) => {
      void this.handlePortMessage(message.data);
    };
    port1.start();

    const init: OsInitMessage = {
      protocol: PROTOCOL,
      v: PROTOCOL_VERSION,
      type: "os.init",
      appId: this.options.manifest.id,
      sessionId: this.sessionId,
      sessionSecret: this.sessionSecret,
      apiVersion: API_VERSION,
      grantedPermissions: this.options.manifest.permissions,
      launchContext: this.options.launchContext,
      theme: this.options.theme,
      locale: this.options.locale
    };
    this.options.iframeWindow.postMessage(init, "*", [port2]);
    return true;
  }

  close(): void {
    clearTimeout(this.handshakeTimer);
    this.port?.close();
    this.port = null;
  }

  private async handlePortMessage(data: unknown): Promise<void> {
    const ack = appAckMessageSchema.safeParse(data);
    if (ack.success) {
      if (ack.data.sessionSecret === this.sessionSecret) {
        this.acked = true;
        clearTimeout(this.handshakeTimer);
        this.options.onConnected?.();
      } else {
        this.port?.postMessage({
          protocol: PROTOCOL,
          v: PROTOCOL_VERSION,
          kind: "response",
          id: "app.ack",
          ok: false,
          error: { code: "permission_denied", message: "Invalid session secret." }
        });
      }
      return;
    }

    if (!this.acked) {
      return;
    }
    const response = await this.options.dispatcher.dispatch(data, this.rpcSession);
    this.port?.postMessage(response);
  }

  private crash(reason: string): void {
    if (this.crashed || this.acked) return;
    this.crashed = true;
    this.port?.close();
    this.port = null;
    this.options.onCrashed?.(reason);
  }
}

function randomSecret(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
