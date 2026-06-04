import { PROTOCOL, PROTOCOL_VERSION } from "./protocol";
import type { Permission } from "./permissions";
import type { LaunchContext, OsError, ThemeTokens } from "./types";

export interface AppReadyMessage {
  protocol: typeof PROTOCOL;
  v: typeof PROTOCOL_VERSION;
  type: "app.ready";
  appId: string;
  manifestVersion: number;
  requestedApiVersion: string;
  nonce: string;
}

export interface OsInitMessage {
  protocol: typeof PROTOCOL;
  v: typeof PROTOCOL_VERSION;
  type: "os.init";
  appId: string;
  sessionId: string;
  sessionSecret: string;
  apiVersion: string;
  grantedPermissions: Permission[];
  launchContext: LaunchContext;
  theme: ThemeTokens;
  locale: string;
}

export interface OsRequest<TParams = unknown> {
  protocol: typeof PROTOCOL;
  v: typeof PROTOCOL_VERSION;
  kind: "request";
  id: string;
  appId: string;
  sessionId: string;
  sessionSecret: string;
  method: string;
  params: TParams;
}

export interface OsResponse<TResult = unknown> {
  protocol: typeof PROTOCOL;
  v: typeof PROTOCOL_VERSION;
  kind: "response";
  id: string;
  ok: boolean;
  result?: TResult;
  error?: OsError;
}

export interface OsEvent<TPayload = unknown> {
  protocol: typeof PROTOCOL;
  v: typeof PROTOCOL_VERSION;
  kind: "event";
  topic: string;
  payload: TPayload;
}

export function okResponse<TResult>(id: string, result?: TResult): OsResponse<TResult> {
  return { protocol: PROTOCOL, v: PROTOCOL_VERSION, kind: "response", id, ok: true, result };
}

export function errorResponse(id: string, error: OsError): OsResponse {
  return { protocol: PROTOCOL, v: PROTOCOL_VERSION, kind: "response", id, ok: false, error };
}
