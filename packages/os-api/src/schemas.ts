import { z } from "zod";
import { API_VERSION, PROTOCOL, PROTOCOL_VERSION } from "./protocol";
import { permissions } from "./permissions";

export const permissionSchema = z.enum(permissions);

export const themeTokensSchema = z.object({
  mode: z.enum(["light", "dark"]),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  colors: z.object({
    bg: z.string(),
    surface: z.string(),
    text: z.string(),
    subtext: z.string(),
    border: z.string(),
    accent: z.string(),
    danger: z.string()
  }),
  radius: z.object({ sm: z.number(), md: z.number(), lg: z.number() }),
  density: z.enum(["comfortable", "compact"]),
  motion: z.enum(["full", "reduced"]),
  fontFamily: z.string()
});

export const launchContextSchema = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("user-launch") }),
  z.object({ reason: z.literal("file-open"), uri: z.string(), mimeType: z.string().optional() }),
  z.object({ reason: z.literal("command"), commandId: z.string(), args: z.record(z.unknown()).optional() }),
  z.object({ reason: z.literal("reopen-session"), previousWindowId: z.string() })
]);

export const appReadyMessageSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("app.ready"),
  appId: z.string(),
  manifestVersion: z.number().int(),
  requestedApiVersion: z.string(),
  nonce: z.string()
});

export const osInitMessageSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("os.init"),
  appId: z.string(),
  sessionId: z.string(),
  sessionSecret: z.string(),
  apiVersion: z.literal(API_VERSION),
  grantedPermissions: z.array(permissionSchema),
  launchContext: launchContextSchema,
  theme: themeTokensSchema,
  locale: z.string()
});

export const appAckMessageSchema = z.object({
  type: z.literal("app.ack"),
  sessionSecret: z.string()
});

const canvasInfoSchema = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  dpr: z.number().positive()
});

export const wasmWorkerReadyMessageSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("wasm.worker.ready"),
  appId: z.string(),
  manifestVersion: z.number().int(),
  requestedApiVersion: z.string(),
  nonce: z.string()
});

export const wasmWorkerInitMessageSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("wasm.worker.init"),
  wasmUrl: z.string().url(),
  canvas: canvasInfoSchema,
  os: osInitMessageSchema
});

export const osRequestSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("request"),
  id: z.string(),
  appId: z.string(),
  sessionId: z.string(),
  sessionSecret: z.string(),
  method: z.string(),
  params: z.unknown()
});

export const osResponseSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  kind: z.literal("response"),
  id: z.string(),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
      details: z.unknown().optional()
    })
    .optional()
});

export const writeOptionsSchema = z
  .object({
    baseVersionId: z.string().optional(),
    createParents: z.boolean().optional(),
    ifAbsent: z.boolean().optional()
  })
  .optional();

export const vfsFileInfoSchema = z.object({
  uri: z.string(),
  name: z.string(),
  kind: z.enum(["file", "directory"]),
  size: z.number().int().min(0),
  updatedAt: z.string(),
  versionId: z.string()
});

const cssColorSchema = z.string().min(1).max(80);
const canvasPointSchema = z.object({
  x: z.number(),
  y: z.number()
});

export const canvasCommandSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("clear"),
    color: cssColorSchema
  }),
  z.object({
    op: z.literal("rect"),
    x: z.number(),
    y: z.number(),
    width: z.number().nonnegative(),
    height: z.number().nonnegative(),
    fill: cssColorSchema.optional(),
    stroke: cssColorSchema.optional(),
    lineWidth: z.number().positive().optional(),
    radius: z.number().nonnegative().optional()
  }),
  z.object({
    op: z.literal("line"),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    stroke: cssColorSchema,
    lineWidth: z.number().positive().optional()
  }),
  z.object({
    op: z.literal("polyline"),
    points: z.array(canvasPointSchema).min(2).max(800),
    stroke: cssColorSchema,
    lineWidth: z.number().positive().optional()
  }),
  z.object({
    op: z.literal("text"),
    text: z.string().max(400),
    x: z.number(),
    y: z.number(),
    color: cssColorSchema,
    font: z.string().min(1).max(120),
    align: z.enum(["left", "center", "right"]).optional(),
    baseline: z.enum(["top", "middle", "bottom", "alphabetic"]).optional(),
    maxWidth: z.number().positive().optional()
  })
]);

export const canvasRenderMessageSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("canvas.render"),
  commands: z.array(canvasCommandSchema).max(200)
});

export const canvasPointerEventSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("canvas.pointer"),
  event: z.enum(["pointerdown", "pointermove", "pointerup"]),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive()
});

export const canvasKeyEventSchema = z.object({
  protocol: z.literal(PROTOCOL),
  v: z.literal(PROTOCOL_VERSION),
  type: z.literal("canvas.key"),
  key: z.string().min(1).max(32),
  code: z.string().max(48).optional(),
  ctrlKey: z.boolean().optional(),
  altKey: z.boolean().optional(),
  shiftKey: z.boolean().optional(),
  metaKey: z.boolean().optional()
});

export const rpcMethodDefinitions = {
  "window.setTitle": {
    permission: "window:control:self",
    params: z.object({ title: z.string().min(1).max(120) })
  },
  "fs.writeText": {
    permission: "fs:documents:write",
    params: z.object({ uri: z.string().min(1), content: z.string(), options: writeOptionsSchema })
  },
  "fs.readText": {
    permission: "fs:documents:read",
    params: z.object({ uri: z.string().min(1) })
  },
  "fs.stat": {
    permission: "fs:documents:read",
    params: z.object({ uri: z.string().min(1) })
  },
  "dialogs.openFile": {
    permission: "dialogs:open-file",
    params: z.object({
      startUri: z.string().min(1).optional(),
      extensions: z.array(z.string()).optional()
    })
  },
  "dialogs.saveFile": {
    permission: "dialogs:save-file",
    params: z.object({
      suggestedUri: z.string().min(1),
      extensions: z.array(z.string()).optional()
    })
  },
  "notifications.create": {
    permission: "notifications:create",
    params: z.object({
      title: z.string().min(1).max(160),
      body: z.string().max(400).optional(),
      actions: z.array(z.object({ id: z.string(), label: z.string() })).optional()
    })
  }
} as const;

export type RpcMethod = keyof typeof rpcMethodDefinitions;

export function isRpcMethod(method: string): method is RpcMethod {
  return Object.prototype.hasOwnProperty.call(rpcMethodDefinitions, method);
}
