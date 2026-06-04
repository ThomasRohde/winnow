# AGENTS.md - WinNow OS

Instructions for coding agents working in this repository.

## Project Goal

Build WinNow OS: a browser-based desktop shell deployed as a static SPA, with independently developed iframe and WASM apps loaded dynamically through a stable, versioned OS API.

## Current Status

The repo contains a pnpm monorepo with the OS shell, JS iframe Notepad, Go/WASM Calculator, shared SDK/API packages, storage drivers, and security helpers.

## Non-Negotiable Security Boundaries

- App-to-OS communication uses `MessageChannel` plus a per-launch `sessionSecret`.
- Never trust `event.origin` for sandboxed iframes.
- Untrusted iframe sandbox is `allow-scripts` only.
- VFS normalization lives in `packages/security/src/vfs-path.ts`.
- Every RPC has a runtime schema, permission check, and denied contract test.
- Browser bundles must not contain here.now API keys or Drive tokens.
- Render untrusted text as escaped text/React text content, never HTML.

## Architecture Rules

- Storage goes through `MetadataDriver` and `BlobDriver`.
- Keep `packages/os-api` and app SDK contracts framework-agnostic.
- React belongs in shell/system app UI, not shared protocol packages.
- Validate app manifests and RPC payloads at runtime.
- Preserve local mode as the default development path.

## Commands

```powershell
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
pnpm build:here-now
pnpm smoke:static
```

## here.now

Commit only adapter manifests under `.herenow/data.json` and `.herenow/proxy.json`.

Do not commit local deployment state, Drive ids, passwords, or generated manifest URLs.
