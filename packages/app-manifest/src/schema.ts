import { permissionSchema } from "@winnow/os-api";
import { z } from "zod";

export const appManifestSchema = z.object({
  $schema: z.string().optional(),
  manifestVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9.-]*\.[a-z0-9.-]+$/),
  name: z.string().min(1).max(80),
  description: z.string().max(300),
  version: z.string().min(1),
  publisher: z.object({
    name: z.string().min(1),
    url: z.string().url().optional()
  }),
  api: z.object({
    minVersion: z.string(),
    targetVersion: z.string()
  }),
  kind: z.enum(["system-module", "iframe-app", "wasm-worker"]),
  entry: z.object({
    url: z.string().min(1),
    integrity: z.string().optional()
  }),
  icons: z.record(z.string()).optional(),
  window: z.object({
    defaultTitle: z.string().min(1).max(120),
    defaultWidth: z.number().int().min(240),
    defaultHeight: z.number().int().min(180),
    minWidth: z.number().int().min(120),
    minHeight: z.number().int().min(120),
    resizable: z.boolean()
  }),
  permissions: z.array(permissionSchema),
  commands: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        shortcut: z.string().optional()
      })
    )
    .optional(),
  fileAssociations: z
    .array(
      z.object({
        extensions: z.array(z.string()),
        mimeTypes: z.array(z.string())
      })
    )
    .optional(),
  capabilities: z.object({
    network: z.enum(["none", "limited", "full"]),
    background: z.boolean()
  })
});

export type AppManifest = z.infer<typeof appManifestSchema>;

export function parseAppManifest(input: unknown): AppManifest {
  return appManifestSchema.parse(input);
}
