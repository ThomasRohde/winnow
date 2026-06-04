# WinNow OS

WinNow OS is a browser-based desktop shell for independently developed iframe and WASM apps. It runs locally with IndexedDB/OPFS-backed drivers and can be composed into a password-protected here.now static SPA with Site Data metadata and Drive-backed files.

![WinNow OS desktop interface showing a dark theme with a taskbar at the bottom containing Settings, Apps, Files, Tasks, Notepad, Calculator, and Docs icons. Two windows are open: a Notepad application displaying text Hello! with editing tools, and a File Explorer window showing the Documents folder with multiple files listed including debug-open, hello.txt, live, shape, and status-create entries with file sizes and modification dates. A vertical settings panel appears on the left side. The overall tone is modern and professional with a cool blue and dark color scheme.](./screenshot.png)

The project is intentionally not affiliated with Microsoft and does not ship Microsoft assets.

## What Is In This Repo

- `apps/os-shell` - React/Vite desktop shell, window manager, system apps, app hosts, and here.now SPA entrypoint.
- `apps/examples-notepad` - independently hosted iframe Notepad example that talks to the shell through the JS SDK.
- `apps/calculator-go` - independent Go/WASM scientific calculator app that renders to a shell-owned canvas.
- `packages/os-api` - framework-agnostic protocol, schemas, permissions, RPC envelope, and shared types.
- `packages/app-sdk-js` - SDK for iframe apps.
- `packages/app-sdk-wasm` - SDK helpers for worker/WASM apps.
- `packages/app-manifest` - app manifest parser and runtime validation.
- `packages/storage` - local and here.now metadata/blob drivers.
- `packages/security` - sandbox constants, safe text helpers, and the single VFS path normalizer.
- `tools` - build, smoke, e2e, publish, and asset tooling.

## Local Development

Prerequisites:

- Node.js 22 or newer
- pnpm 10.21.0
- Go 1.26 or newer for the calculator app

```powershell
pnpm install
pnpm dev
```

The development shell runs on `http://127.0.0.1:5173/` and defaults to local browser storage.

## Verification Gate

Run these before publishing changes:

```powershell
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
pnpm build:here-now
pnpm smoke:static
```

`pnpm smoke:live-private` is optional and requires a private here.now site URL/password and Drive configuration.

## here.now Configuration

Public, non-secret deployment manifests are committed:

- `.herenow/data.json`
- `.herenow/proxy.json`

Local secrets and private site state are ignored by Git:

- `.herenow/private-password.txt`
- `.herenow/drive-id.txt`
- `.herenow/calculator-manifest-url.txt`
- `.herenow/state.json`

Use `.env.example` as the public template for environment variables. Browser bundles must never contain here.now API keys or Drive tokens.

## Publishing

Build the private here.now artifact:

```powershell
$env:VITE_WINNOW_DRIVE_ID="<your-drive-id>"
$env:VITE_CALCULATOR_MANIFEST_URL="https://your-calculator-site.here.now/winnow-manifest.json"
pnpm build:here-now
pnpm smoke:static
```

Publish using the local here.now helper:

```powershell
bash /path/to/here-now/scripts/publish.sh .deploy/here-now --slug <site-slug> --client codex --spa
```

For the calculator app:

```powershell
$env:HERENOW_PUBLISH_SCRIPT="/path/to/here-now/scripts/publish.sh"
$env:WINNOW_CALCULATOR_SLUG="<calculator-slug>"
pnpm publish:calculator
```

## Security Boundaries

- Iframe apps use `sandbox="allow-scripts"` only.
- The app bridge uses `MessageChannel` plus a per-launch `sessionSecret`.
- The shell never trusts `event.origin` for sandboxed iframes.
- Every RPC method has a runtime schema, permission check, and denied contract test.
- All file paths pass through `packages/security/src/vfs-path.ts`.
- Untrusted text is rendered as escaped React/text content, not HTML.
- Browser code never receives here.now API keys or Drive tokens.

## Ownership

Owner: Thomas Klok Rohde

GitHub: [ThomasRohde](https://github.com/ThomasRohde)

Contact: [rohde.thomas@gmail.com](mailto:rohde.thomas@gmail.com)

## License

WinNow OS is licensed under the MIT License. See `LICENSE`.

## Third-Party Notices

WinNow bundles Icons8 Fluency color icons. Icons8 requires attribution for free use; see `THIRD_PARTY_NOTICES.md`.
