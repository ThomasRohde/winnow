import {
  errorResponse,
  hasPermission,
  isRpcMethod,
  okResponse,
  osRequestSchema,
  rpcMethodDefinitions,
  type OsRequest,
  type OsResponse,
  type Permission,
  type VfsFileInfo
} from "@winnow/os-api";
import { normalizeVfsUri, VfsPathError } from "@winnow/security";
import type { BlobDriver, BlobEntry, MetadataDriver } from "@winnow/storage";
import type { NotificationStore } from "./notifications";

export interface RpcSession {
  appId: string;
  sessionId: string;
  sessionSecret: string;
  grantedPermissions: Permission[];
  windowId: string;
}

export interface RpcDispatcherOptions {
  metadata: MetadataDriver;
  blobs: BlobDriver;
  notifications: NotificationStore;
  openFileDialog?(options: { startUri?: string; extensions?: string[] }): Promise<VfsFileInfo | null>;
  saveFileDialog?(options: { suggestedUri: string; extensions?: string[] }): Promise<VfsFileInfo | null>;
  setWindowTitle(windowId: string, title: string): void;
}

export class RpcDispatcher {
  constructor(private readonly options: RpcDispatcherOptions) {}

  async dispatch(input: unknown, session: RpcSession): Promise<OsResponse> {
    const parsed = osRequestSchema.safeParse(input);
    if (!parsed.success) {
      return errorResponse("unknown", { code: "invalid_request", message: "Malformed RPC request." });
    }
    const request = parsed.data as OsRequest;
    if (
      request.appId !== session.appId ||
      request.sessionId !== session.sessionId ||
      request.sessionSecret !== session.sessionSecret
    ) {
      return errorResponse(request.id, { code: "permission_denied", message: "Invalid app session." });
    }
    if (!isRpcMethod(request.method)) {
      return errorResponse(request.id, { code: "invalid_request", message: `Unknown RPC method: ${request.method}.` });
    }

    const definition = rpcMethodDefinitions[request.method];
    const validatedParams = definition.params.safeParse(request.params);
    if (!validatedParams.success) {
      return errorResponse(request.id, {
        code: "invalid_request",
        message: "RPC params failed validation.",
        details: validatedParams.error.flatten()
      });
    }
    if (!hasPermission(session.grantedPermissions, definition.permission)) {
      return errorResponse(request.id, {
        code: "permission_denied",
        message: `Missing permission: ${definition.permission}.`
      });
    }

    try {
      switch (request.method) {
        case "window.setTitle": {
          const params = rpcMethodDefinitions["window.setTitle"].params.parse(request.params);
          this.options.setWindowTitle(session.windowId, params.title);
          return okResponse(request.id);
        }
        case "fs.writeText": {
          const params = rpcMethodDefinitions["fs.writeText"].params.parse(request.params);
          const normalized = normalizeVfsUri(params.uri, { appId: session.appId });
          const bytes = new TextEncoder().encode(params.content);
          const file = await this.options.blobs.write(normalized.drivePath, bytes, params.options);
          return okResponse(request.id, fileInfo(params.uri, normalized.relPath, file));
        }
        case "fs.readText": {
          const params = rpcMethodDefinitions["fs.readText"].params.parse(request.params);
          const normalized = normalizeVfsUri(params.uri, { appId: session.appId });
          const file = await this.options.blobs.read(normalized.drivePath);
          if (!file) {
            return errorResponse(request.id, { code: "not_found", message: `File not found: ${params.uri}.` });
          }
          return okResponse(request.id, new TextDecoder().decode(file.bytes));
        }
        case "fs.stat": {
          const params = rpcMethodDefinitions["fs.stat"].params.parse(request.params);
          const normalized = normalizeVfsUri(params.uri, { appId: session.appId });
          const entries = await this.options.blobs.list(normalized.drivePath);
          const entry = entries.find((candidate) => candidate.path === normalized.drivePath);
          return okResponse(request.id, entry ? fileInfo(params.uri, normalized.relPath, entry) : null);
        }
        case "dialogs.openFile": {
          const params = rpcMethodDefinitions["dialogs.openFile"].params.parse(request.params);
          return okResponse(request.id, this.options.openFileDialog ? await this.options.openFileDialog(params) : null);
        }
        case "dialogs.saveFile": {
          const params = rpcMethodDefinitions["dialogs.saveFile"].params.parse(request.params);
          return okResponse(request.id, this.options.saveFileDialog ? await this.options.saveFileDialog(params) : null);
        }
        case "notifications.create": {
          const params = rpcMethodDefinitions["notifications.create"].params.parse(request.params);
          const id = this.options.notifications.create(params);
          return okResponse(request.id, id);
        }
      }
    } catch (error) {
      if (error instanceof VfsPathError) {
        return errorResponse(request.id, { code: "invalid_request", message: error.message });
      }
      if (isConflict(error)) {
        return errorResponse(request.id, { code: "conflict", message: error.message });
      }
      return errorResponse(request.id, { code: "internal_error", message: error instanceof Error ? error.message : "RPC failed." });
    }
  }
}

function isConflict(error: unknown): error is Error {
  return error instanceof Error && "code" in error && error.code === "conflict";
}

function fileInfo(uri: string, relPath: string, entry: BlobEntry): VfsFileInfo {
  return {
    uri,
    name: relPath.split("/").at(-1) ?? relPath,
    kind: "file",
    size: entry.size,
    updatedAt: entry.updatedAt,
    versionId: entry.versionId
  };
}
