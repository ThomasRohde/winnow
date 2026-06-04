import { permissions, rpcMethodDefinitions, type Permission, type RpcMethod } from "@winnow/os-api";

export type DocumentationBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "code"; language: string; code: string }
  | { kind: "table"; columns: string[]; rows: string[][] };

export interface DocumentationSection {
  id: string;
  title: string;
  summary: string;
  blocks: DocumentationBlock[];
}

const rpcDescriptions: Record<RpcMethod, string> = {
  "window.setTitle": "Update the current window title owned by the launching app.",
  "fs.writeText": "Write text through the OS VFS with optional version checking.",
  "fs.readText": "Read a text file from the Documents VFS surface.",
  "fs.stat": "Read file metadata without downloading the file body.",
  "dialogs.openFile": "Ask the shell to show an open-file dialog and return a selected VFS file.",
  "dialogs.saveFile": "Ask the shell to show a save-file dialog and return the selected VFS target.",
  "notifications.create": "Create a shell notification with escaped title and body text."
};

export const documentedManifestKinds = ["system-module", "iframe-app", "wasm-worker"] as const;

export const documentedRpcMethods = Object.entries(rpcMethodDefinitions).map(([method, definition]) => ({
  method: method as RpcMethod,
  permission: definition.permission,
  description: rpcDescriptions[method as RpcMethod]
}));

const manifestKindRows = documentedManifestKinds.map((kind) => {
  if (kind === "system-module") return [kind, "First-party shell UI bundled with WinNow.", "Settings, App Store, Files, Tasks, Documentation"];
  if (kind === "iframe-app") return [kind, "HTML app isolated in the iframe host.", "Notepad"];
  return [kind, "Worker adapter that renders through shell-owned canvas commands.", "Calculator"];
});

const hostRows = [
  ["system-module", "React in the shell bundle", "Trusted shell UI only", "Settings, Files, Tasks, Docs"],
  ["iframe-app", "Sandboxed iframe with allow-scripts", "MessageChannel RPC", "Notepad"],
  ["wasm-worker", "Classic Worker plus shell-owned canvas", "MessageChannel RPC and canvas protocol", "Calculator"]
];

const lifecycleRows = [
  ["Register", "Manifest is fetched, parsed, reviewed, and persisted in the registry."],
  ["Launch", "The shell verifies trust and creates a window from manifest defaults."],
  ["Handshake", "The app announces readiness; the shell transfers a port and os.init data."],
  ["Active", "All OS calls use RPC envelopes with sessionSecret checks."],
  ["Persist", "Shell services save settings, registry, sessions, and files through drivers."],
  ["Restore", "Sessions reload restorable windows and drop missing or unsafe app entries."]
];

const manifestFieldRows = [
  ["manifestVersion", "Must be 1 for the current schema."],
  ["id", "Stable reverse-DNS style app id. It must match the app's SDK connection appId."],
  ["kind", "system-module, iframe-app, or wasm-worker."],
  ["entry.url", "The independently served entry point for iframe and worker apps."],
  ["window", "Default title, default size, minimum size, and resizable policy."],
  ["permissions", "The only RPC capabilities the shell may grant."],
  ["capabilities", "App-level declarations such as network intent and background behavior."],
  ["icons", "Optional colorful domain/app identifiers. Commands remain shell-owned monochrome Fluent glyphs."]
];

const iconLayerRows = [
  ["Command icons", "Actions, controls, navigation, menus, status", "Monochrome; inherit theme color; 20px or 24px"],
  ["Domain icons", "Objects, resources, apps, workspaces, business concepts", "Colorful; preserve original colors; 48px, 64px, or 96px"]
];

const domainIconRows = [
  ["Workspace", "Window"],
  ["Source", "Database"],
  ["Collection", "Folder"],
  ["Document", "Document"],
  ["Knowledge Base", "Books"],
  ["Agent", "Robot"],
  ["Workflow", "Flow Chart"],
  ["Pipeline", "Connected Nodes"],
  ["Insight", "Lightbulb"],
  ["Evidence", "Microscope"],
  ["Report", "Report Document"],
  ["Dashboard", "Analytics"],
  ["Project", "Briefcase"],
  ["Archive", "Storage Box"],
  ["Notebook", "Notebook"]
];

const storageRows = [
  ["settings", "Theme, density, motion, runtime display preferences", "MetadataDriver"],
  ["sessions", "Restorable shell window layout", "MetadataDriver"],
  ["registry", "Validated app manifests and registration sources", "MetadataDriver"],
  ["Documents:/", "User document files", "BlobDriver through VFS"],
  ["Desktop:/", "Desktop files", "BlobDriver through VFS"],
  ["AppData:/", "App-private files", "BlobDriver through VFS"],
  ["Apps:/", "Drive package install source files", "BlobDriver through VFS"]
];

const gateRows = [
  ["pnpm typecheck", "Strict TypeScript across packages and apps."],
  ["pnpm test", "Vitest unit and contract tests plus Go calculator tests."],
  ["pnpm lint", "Source hygiene and static policy checks."],
  ["pnpm test:e2e", "Local shell boot, app launch, save, resize, File Explorer, and Calculator smoke."],
  ["pnpm smoke:calculator", "Independent Calculator artifact checks."],
  ["pnpm build:here-now && pnpm smoke:static", "Private artifact composition and static security smoke."],
  ["pnpm smoke:live-private", "Password-protected here.now smoke against Site Data and Drive."]
];

export const documentationSections: DocumentationSection[] = [
  {
    id: "overview",
    title: "WinNow OS overview",
    summary: "The mental model for the desktop, app hosts, storage, and trust boundaries.",
    blocks: [
      {
        kind: "paragraph",
        text: "WinNow OS is a browser desktop shell that runs as a static SPA while loading independently developed apps through a stable OS API. The shell owns windows, task management, app registration, storage drivers, dialogs, notifications, and every security check."
      },
      {
        kind: "paragraph",
        text: "The shell deliberately separates trusted system modules from untrusted applications. System modules are bundled React views. Iframe apps are isolated documents. WASM apps run in Workers and render only by sending validated drawing commands to a canvas owned by the shell."
      },
      {
        kind: "table",
        columns: ["App host", "Execution", "Trust boundary", "Current app"],
        rows: hostRows
      },
      {
        kind: "list",
        items: [
          "Settings persists local or private runtime preferences through storage drivers.",
          "App Store registers and launches manifests without bundling every app into the shell.",
          "File Explorer and Notepad use the same VFS surface and version-aware writes.",
          "Task Manager inspects, focuses, restores, and ends running windows.",
          "Documentation is shell-owned content and is rendered as React text, code blocks, and tables."
        ]
      }
    ]
  },
  {
    id: "iconography",
    title: "Iconography",
    summary: "The dual-layer icon system: monochrome commands, colorful things.",
    blocks: [
      {
        kind: "paragraph",
        text: "WinNow separates command icons from domain icons. Command icons are used for actions a user can perform. Domain icons identify objects, resources, workspaces, apps, and business concepts a user can work with."
      },
      {
        kind: "table",
        columns: ["Layer", "Used for", "Rendering rule"],
        rows: iconLayerRows
      },
      {
        kind: "heading",
        text: "Command icons"
      },
      {
        kind: "paragraph",
        text: "Use Fluent System Icons Regular style for application commands, navigation, menus, toolbars, controls, and status indicators. Keep them monochrome and let them inherit the current theme color. Use Filled style only for active, selected, or emphasized states."
      },
      {
        kind: "list",
        items: [
          "Examples: Search, filter, sort, add, delete, edit, save, settings, refresh.",
          "Examples: expand, collapse, open, close, back, forward, upload, download, copy, share, notifications.",
          "Use the shared CommandIcon component so sizing and color inheritance stay consistent."
        ]
      },
      {
        kind: "heading",
        text: "Domain icons"
      },
      {
        kind: "paragraph",
        text: "Use colorful Fluency-style icons for Winnow domain concepts. Preserve the original colors; do not recolor domain icons or mix in other color icon families for the same concept layer."
      },
      {
        kind: "paragraph",
        text: "Domain icons are bundled as local Icons8 Fluency Color PNG assets under /assets/icons8/fluency/. WinNow does not hotlink the Icons8 CDN at runtime; the local attribution manifest is /assets/icons8/fluency/icons8-fluency-manifest.json."
      },
      {
        kind: "table",
        columns: ["Winnow concept", "Domain icon concept"],
        rows: domainIconRows
      },
      {
        kind: "paragraph",
        text: "The rule is mandatory: commands are monochrome; things are colorful. A user should immediately distinguish actions from objects without reading labels."
      }
    ]
  },
  {
    id: "developer-quickstart",
    title: "Developer quickstart",
    summary: "The shortest path from clone to a locally running shell with apps.",
    blocks: [
      {
        kind: "heading",
        text: "Run the shell"
      },
      {
        kind: "code",
        language: "sh",
        code: `pnpm install
pnpm dev`
      },
      {
        kind: "paragraph",
        text: "Local mode is the default. It uses browser-local metadata and blobs, so the desktop, Settings, registry, sessions, and Notepad files work without here.now credentials or network calls."
      },
      {
        kind: "heading",
        text: "Build and check the full local slice"
      },
      {
        kind: "code",
        language: "sh",
        code: `pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e`
      },
      {
        kind: "list",
        items: [
          "Use App Store to register an HTTP(S) manifest URL.",
          "Use Files to create a Documents:/ text file and open it in Notepad.",
          "Use Task Manager to inspect windows, restore a snapped window, switch focus, or end a task.",
          "Use Docs search for method names such as fs.writeText, permissions such as dialogs:open-file, or host kinds such as wasm-worker."
        ]
      }
    ]
  },
  {
    id: "architecture",
    title: "Architecture",
    summary: "How packages, services, app hosts, and system apps fit together.",
    blocks: [
      {
        kind: "paragraph",
        text: "The OS shell boots storage drivers, service classes, the registry, the window manager, and system modules. The window manager is deliberately simple: windows are state objects, and app hosts are selected by manifest kind at render time."
      },
      {
        kind: "table",
        columns: ["Layer", "Responsibility"],
        rows: [
          ["apps/os-shell", "Desktop, windows, system apps, host selection, here.now artifact composition"],
          ["apps/examples-notepad", "Independent iframe text editor that uses the JS SDK"],
          ["apps/calculator-go", "Independent Go/WASM scientific calculator that uses the WASM SDK"],
          ["packages/os-api", "Protocol constants, RPC schemas, permissions, canvas schemas, shared payload types"],
          ["packages/app-manifest", "Runtime manifest parser and schema"],
          ["packages/app-sdk-js", "Iframe handshake and RPC client"],
          ["packages/app-sdk-wasm", "Worker handshake, WASM instantiation helper, canvas command helper"],
          ["packages/storage", "MetadataDriver and BlobDriver implementations"],
          ["packages/security", "VFS path normalization and security utilities"],
          ["tools", "Compose, publish, smoke, and static test scripts"]
        ]
      },
      {
        kind: "heading",
        text: "Service ownership"
      },
      {
        kind: "list",
        items: [
          "RegistryService owns validated app registrations and launch source metadata.",
          "SettingsService owns theme persistence.",
          "SessionService owns restorable window layout and sanitizes stale session entries.",
          "TrustService owns trusted app origins and package trust policy.",
          "VfsService owns root mapping and normalized file access.",
          "RpcDispatcher owns method schema validation, permission checks, and denied responses."
        ]
      }
    ]
  },
  {
    id: "app-lifecycle",
    title: "App lifecycle",
    summary: "What happens between manifest registration and a running app window.",
    blocks: [
      {
        kind: "table",
        columns: ["Phase", "Behavior"],
        rows: lifecycleRows
      },
      {
        kind: "heading",
        text: "Launch context"
      },
      {
        kind: "paragraph",
        text: "The app receives a launchContext in os.init. Current reasons include user-launch, file-open, command, and reopen-session. Notepad uses file-open to load a selected Documents:/ file."
      },
      {
        kind: "code",
        language: "ts",
        code: `if (os.init.launchContext.reason === "file-open") {
  const file = await os.fs.stat(os.init.launchContext.uri);
  const text = await os.fs.readText(os.init.launchContext.uri);
  await os.window.setTitle(\`\${file?.name ?? "Untitled"} - Example\`);
}`
      }
    ]
  },
  {
    id: "manifest-reference",
    title: "Manifest reference",
    summary: "Required fields, active app kinds, permissions, and launch metadata.",
    blocks: [
      {
        kind: "paragraph",
        text: "Every app manifest is parsed when registered and treated as untrusted input. The App Store fetches JSON, validates it with parseAppManifest, asks for permission approval, then persists the accepted registration."
      },
      {
        kind: "table",
        columns: ["Kind", "Meaning", "Examples"],
        rows: manifestKindRows
      },
      {
        kind: "table",
        columns: ["Field", "Notes"],
        rows: manifestFieldRows
      },
      {
        kind: "code",
        language: "json",
        code: JSON.stringify(
          {
            manifestVersion: 1,
            id: "com.example.notes",
            name: "Example Notes",
            description: "A small WinNow text app.",
            version: "0.1.0",
            publisher: { name: "Example" },
            api: { minVersion: "1.0.0", targetVersion: "1.0.0" },
            kind: "iframe-app",
            entry: { url: "https://example.invalid/notes/" },
            window: { defaultTitle: "Example Notes", defaultWidth: 640, defaultHeight: 480, minWidth: 320, minHeight: 240, resizable: true },
            permissions: ["window:control:self", "dialogs:open-file", "dialogs:save-file", "fs:documents:read", "fs:documents:write"],
            capabilities: { network: "none", background: false }
          },
          null,
          2
        )
      },
      {
        kind: "list",
        items: [
          "Use stable app ids. Changing id creates a different app registration.",
          "Use explicit versions. Versioned entry URLs help avoid stale static assets.",
          "Request only permissions the app actually uses.",
          "For wasm-worker apps, set resizable false unless the app explicitly supports a variable canvas."
        ]
      }
    ]
  },
  {
    id: "adding-iframe-apps",
    title: "Adding iframe apps",
    summary: "Build a JS app, serve a manifest, register it, and call the OS API.",
    blocks: [
      {
        kind: "paragraph",
        text: "An iframe app is independently built and launched through AppFrame. The iframe sandbox is allow-scripts only. The initial readiness message is used to transfer a MessageChannel port; RPC traffic then stays on that port and includes the per-launch sessionSecret."
      },
      {
        kind: "heading",
        text: "Minimal app bootstrap"
      },
      {
        kind: "code",
        language: "ts",
        code: `import { connectWinnowApp } from "@winnow/app-sdk-js";

const os = await connectWinnowApp({
  appId: "com.example.notes",
  manifestVersion: 1,
  requestedApiVersion: "1.0.0"
});

await os.window.setTitle("Example Notes");`
      },
      {
        kind: "heading",
        text: "Open and save a document"
      },
      {
        kind: "code",
        language: "ts",
        code: `const selected = await os.dialogs.openFile({ extensions: ["txt", "md"] });
if (selected) {
  const content = await os.fs.readText(selected.uri);
  const saved = await os.fs.writeText(selected.uri, content + "\\n", {
    baseVersionId: selected.versionId
  });
  console.log(saved.versionId);
}`
      },
      {
        kind: "list",
        items: [
          "Do not read the MessageEvent origin field for identity. Sandboxed iframes report null origins.",
          "Do not assume filesystem paths. Use VFS URIs returned by dialogs.",
          "Render untrusted text with textContent or React text nodes.",
          "Handle permission_denied and conflict errors as normal user-facing states."
        ]
      }
    ]
  },
  {
    id: "adding-wasm-apps",
    title: "Adding WASM worker apps",
    summary: "Use a worker adapter, shell-owned canvas rendering, and existing RPC calls.",
    blocks: [
      {
        kind: "paragraph",
        text: "A wasm-worker app is launched as a Worker from the manifest entry. The shell fetches the adapter, creates a blob Worker, sends wasmUrl and canvas information during init, and validates all worker messages with schemas."
      },
      {
        kind: "paragraph",
        text: "The worker never owns DOM. Rendering uses canvas.render command lists, and input arrives as canvas.pointer and canvas.key events. This keeps browser support simple and keeps the visible canvas under shell control."
      },
      {
        kind: "code",
        language: "ts",
        code: `import { connectToOS, createCanvasHost, createWasmHost } from "@winnow/app-sdk-wasm";

const os = await connectToOS({
  appId: "com.example.calculator",
  manifestVersion: 1,
  requestedApiVersion: "1.0.0"
});

await os.window.setTitle("Calculator");
const canvas = createCanvasHost();
const wasm = await createWasmHost({ wasmUrl: os.worker.wasmUrl, os });

canvas.render([
  { op: "clear", color: os.init.theme.colors.surface },
  { op: "text", text: "Ready", x: 24, y: 24, color: os.init.theme.colors.text, font: "20px sans-serif" }
]);`
      },
      {
        kind: "table",
        columns: ["Canvas command", "Use"],
        rows: [
          ["clear", "Fill the whole canvas with one color."],
          ["rect", "Draw button surfaces, panels, and graph backgrounds."],
          ["line", "Draw axes, separators, and simple strokes."],
          ["polyline", "Draw sampled graph curves with bounded point counts."],
          ["text", "Draw safe text through CanvasRenderingContext2D, not DOM HTML."]
        ]
      },
      {
        kind: "list",
        items: [
          "Calculator is fixed-size in the shell because most canvas apps do not naturally reflow like DOM apps.",
          "Worker ready, init, render, pointer, and key messages are schema-validated.",
          "The app may fetch its own same-origin adapter and WASM files but must not construct Authorization headers or here.now tokens."
        ]
      }
    ]
  },
  {
    id: "api-reference",
    title: "OS API and RPC reference",
    summary: "Current RPC methods, permissions, SDK entry points, and denial behavior.",
    blocks: [
      {
        kind: "paragraph",
        text: "Apps call the OS through SDK methods that create RPC envelopes. The shell validates protocol version, method name, params schema, sessionSecret, and permission before dispatching. Denials are returned as typed errors rather than silent no-ops."
      },
      {
        kind: "table",
        columns: ["Method", "Permission", "Purpose"],
        rows: documentedRpcMethods.map((entry) => [entry.method, entry.permission, entry.description])
      },
      {
        kind: "table",
        columns: ["Permission", "Meaning"],
        rows: permissions.map((permission) => [permission, describePermission(permission)])
      },
      {
        kind: "heading",
        text: "Expected error handling"
      },
      {
        kind: "code",
        language: "ts",
        code: `try {
  await os.notifications.create({ title: "Saved" });
} catch (error) {
  if ((error as { code?: string }).code === "permission_denied") {
    // Keep working without notifications.
  }
}`
      }
    ]
  },
  {
    id: "storage-vfs",
    title: "Storage and VFS",
    summary: "How files and metadata move through drivers.",
    blocks: [
      {
        kind: "paragraph",
        text: "The shell owns metadata and blob drivers. System apps and RPC methods use services on top of those drivers, and all app-visible file access flows through VFS URIs."
      },
      {
        kind: "table",
        columns: ["Surface", "Data", "Driver"],
        rows: storageRows
      },
      {
        kind: "heading",
        text: "Version-aware writes"
      },
      {
        kind: "paragraph",
        text: "Blob writes return versionId. When editing an existing file, apps pass baseVersionId back to fs.writeText. A mismatch returns conflict so the app can show a non-destructive error instead of overwriting newer data."
      },
      {
        kind: "code",
        language: "ts",
        code: `const file = await os.dialogs.saveFile({ suggestedUri: "Documents:/note.txt" });
if (file) {
  await os.fs.writeText(file.uri, editorValue, { baseVersionId: file.versionId });
}`
      },
      {
        kind: "list",
        items: [
          "Path normalization lives in packages/security/vfs-path.ts.",
          "No caller should build driver paths directly from app text input.",
          "File Explorer, file dialogs, and Notepad share the same VFS behavior.",
          "Private runtime maps BlobDriver operations to Drive through the shell-owned proxy."
        ]
      }
    ]
  },
  {
    id: "runtime-modes",
    title: "Runtime modes and drivers",
    summary: "Local development, private deployment, and public demo storage behavior.",
    blocks: [
      {
        kind: "table",
        columns: ["Mode", "Use", "Storage"],
        rows: [
          ["local", "Default development mode.", "IndexedDB metadata and browser-local blob storage"],
          ["private", "Password-protected here.now deployment.", "Site Data metadata plus Drive through shell-owned proxy routes"],
          ["public-demo", "Shareable read-mostly demo.", "Seeded metadata with a local overlay and no private proxy config"]
        ]
      },
      {
        kind: "paragraph",
        text: "Runtime mode is selected before shell boot. Unsupported modes fail closed before driver creation. Private mode requires a configured Drive id and proxy manifest at build time."
      },
      {
        kind: "code",
        language: "sh",
        code: `# local development
pnpm dev

# private here.now artifact
$env:VITE_WINNOW_RUNTIME_MODE="private"
pnpm build:here-now`
      }
    ]
  },
  {
    id: "app-store-registration",
    title: "App Store registration",
    summary: "How users add, update, review, and launch registered apps.",
    blocks: [
      {
        kind: "paragraph",
        text: "The App Store is a local registry and launcher, not a public marketplace. It can fetch a manifest URL, validate JSON, show a permission review, persist the registration, and launch the app through the existing window manager."
      },
      {
        kind: "list",
        items: [
          "HTTP(S) manifest URLs are allowed. Non-HTTP(S) URLs are rejected.",
          "Malformed JSON and invalid schema are shown as errors and do not register.",
          "Registering the same app id updates the existing registry row by normal registry semantics.",
          "Launch uses the persisted registration source, trust policy, and manifest kind.",
          "Drive package registration is separate from public marketplace support."
        ]
      },
      {
        kind: "code",
        language: "sh",
        code: `# Example manifest URL
https://apps.example.invalid/winnow-manifest.json`
      }
    ]
  },
  {
    id: "independent-calculator",
    title: "Independent Calculator app",
    summary: "How the Go/WASM scientific Calculator is built, hosted, and loaded.",
    blocks: [
      {
        kind: "paragraph",
        text: "The Calculator is a separate Go/WASM app. WinNow does not bundle it into the shell artifact. The shell registers its manifest URL and loads the worker adapter from the Calculator site."
      },
      {
        kind: "code",
        language: "sh",
        code: `pnpm --filter @winnow/calculator-go build
pnpm smoke:calculator
pnpm publish:calculator`
      },
      {
        kind: "list",
        items: [
          "Go owns expression parsing, scientific functions, graph sampling, history, memory, and calculator state.",
          "The JavaScript adapter owns WinNow connection, Go WASM bootstrapping, and event forwarding.",
          "The manifest entry is versioned, such as adapter.js?v=0.2.3, to avoid stale static assets.",
          "The shell CSP must allow the exact Calculator origin in connect-src; wildcard origins are not used."
        ]
      }
    ]
  },
  {
    id: "system-apps",
    title: "System apps",
    summary: "What each bundled shell app owns and where to extend it.",
    blocks: [
      {
        kind: "table",
        columns: ["App", "Purpose", "Key behavior"],
        rows: [
          ["Settings", "Personalization and developer entry points", "Theme persistence, runtime display, links to App Store and Docs"],
          ["App Store", "Registration and launch", "Manifest URL loading, permission review, registry persistence"],
          ["Files", "Drive and local VFS surface", "List, create, open in Notepad, delete, show version metadata"],
          ["Task Manager", "Window/process console", "Summaries, details, switch, restore, end task"],
          ["Documentation", "Developer docs", "Searchable architecture, API, app, deployment, and troubleshooting guide"]
        ]
      },
      {
        kind: "paragraph",
        text: "System apps may use React and shell services directly because they are trusted shell UI. Third-party apps must use the OS API and never import shell services."
      }
    ]
  },
  {
    id: "security-model",
    title: "Security model",
    summary: "The boundaries every app and shell change must preserve.",
    blocks: [
      {
        kind: "list",
        items: [
          "Bridge identity is the transferred MessageChannel port plus a fresh sessionSecret for each launch.",
          "Do not trust the MessageEvent origin field for sandboxed iframes. The origin string is null.",
          "Iframe sandbox is allow-scripts only for untrusted apps.",
          "Every RPC method needs a runtime schema, permission check, and denied-without-permission contract test.",
          "All VFS paths pass through the single security package normalizer before reaching a driver.",
          "No here.now API keys, Drive tokens, or deploy secrets may appear in browser bundles.",
          "Untrusted text is rendered as React text or canvas text, never as raw markup."
        ]
      },
      {
        kind: "heading",
        text: "Safe app design checklist"
      },
      {
        kind: "list",
        items: [
          "Keep permissions minimal and test the denied path.",
          "Treat manifest fields, file names, notification bodies, and app text as untrusted.",
          "Handle RPC errors visibly instead of retrying in a tight loop.",
          "Do not add iframe sandbox tokens to fix a broken app.",
          "Use package verification and trust policy instead of origin assumptions."
        ]
      }
    ]
  },
  {
    id: "publishing",
    title: "Publishing",
    summary: "How the local build becomes a password-protected here.now SPA.",
    blocks: [
      {
        kind: "paragraph",
        text: "The here.now build composes the shell, bundled Notepad, Site Data manifest, private proxy manifest, and the configured external Calculator manifest URL into a static artifact."
      },
      {
        kind: "code",
        language: "sh",
        code: `pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
pnpm build:here-now
pnpm smoke:static`
      },
      {
        kind: "list",
        items: [
          "Private runtime builds require a configured Drive id before composition.",
          "Public demo builds omit private proxy configuration.",
          "Static smoke checks catch dev URL leaks, secret markers, missing icons, and unsafe iframe sandbox output.",
          "The Calculator is published independently first when its manifest or app assets change.",
          "Live private smoke verifies Site Data, Drive, Calculator launch, Notepad save, conflict handling, and sandbox policy."
        ]
      }
    ]
  },
  {
    id: "testing",
    title: "Testing gates",
    summary: "What each gate proves before a change is considered done.",
    blocks: [
      {
        kind: "table",
        columns: ["Gate", "What it proves"],
        rows: gateRows
      },
      {
        kind: "heading",
        text: "When adding a new RPC method"
      },
      {
        kind: "list",
        items: [
          "Add the method definition and Zod params schema in packages/os-api.",
          "Add the permission to the method definition and SDK helper only if the method is app-facing.",
          "Add dispatcher behavior in the shell service layer.",
          "Add contract tests for schema failures, missing permission, and wrong sessionSecret.",
          "Update this API reference so documentedRpcMethods stays in sync."
        ]
      }
    ]
  },
  {
    id: "troubleshooting",
    title: "Troubleshooting",
    summary: "Where to look when an app fails to register, launch, or persist data.",
    blocks: [
      {
        kind: "table",
        columns: ["Symptom", "Likely cause", "Next check"],
        rows: [
          ["Manifest will not register", "Bad URL, malformed JSON, invalid schema, or duplicate update issue", "Open App Store status and validate with parseAppManifest."],
          ["Iframe stays disconnected", "Ready/init/ack handshake failed", "Check appId, manifestVersion, SDK connect call, and sandbox policy."],
          ["RPC returns permission_denied", "Manifest did not request the method permission", "Check manifest permissions and denied contract test."],
          ["Save reports conflict", "baseVersionId is stale", "Reload file metadata and ask the user before overwriting."],
          ["Settings or sessions hit 429", "Too many private Site Data requests", "Debounce persistence and avoid saves during pointer-move loops."],
          ["Calculator shows old behavior", "Static adapter or WASM cache", "Bump manifest version and version the entry URL."],
          ["Live smoke sees dev URLs", "Artifact composed with local config", "Run smoke:static and inspect VITE_* environment inputs."]
        ]
      },
      {
        kind: "paragraph",
        text: "When a failure touches security boundaries, stop and fix the boundary-preserving path. Do not add sandbox tokens, bypass sessionSecret checks, or expose proxy tokens to make a test pass."
      }
    ]
  }
];

export const defaultDocumentationSectionId = documentationSections[0].id;

export function searchDocumentation(query: string): DocumentationSection[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return documentationSections;
  return documentationSections.filter((section) => normalize(sectionText(section)).includes(normalizedQuery));
}

function sectionText(section: DocumentationSection): string {
  return [
    section.title,
    section.summary,
    ...section.blocks.flatMap((block) => {
      if (block.kind === "heading") return [block.text];
      if (block.kind === "paragraph") return [block.text];
      if (block.kind === "list") return block.items;
      if (block.kind === "code") return [block.code];
      return [block.columns.join(" "), ...block.rows.map((row) => row.join(" "))];
    })
  ].join(" ");
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function describePermission(permission: Permission): string {
  switch (permission) {
    case "window:control:self":
      return "Control the app's own window title and related window-owned state.";
    case "storage:app:read":
      return "Read app-scoped metadata storage.";
    case "storage:app:write":
      return "Write app-scoped metadata storage.";
    case "fs:documents:read":
      return "Read user-selected document files.";
    case "fs:documents:write":
      return "Write user-selected document files.";
    case "dialogs:open-file":
      return "Open the shell file picker.";
    case "dialogs:save-file":
      return "Open the shell save picker.";
    case "clipboard:write":
      return "Write text to the clipboard when implemented.";
    case "notifications:create":
      return "Create shell notifications.";
    case "shell:launch":
      return "Launch another shell app when implemented.";
  }
}
