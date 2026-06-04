# Contributing

WinNow OS is currently a personal project. Contributions are welcome only after discussing scope with Thomas Klok Rohde.

## Local Setup

```powershell
pnpm install
pnpm dev
```

## Required Checks

Before submitting changes, run:

```powershell
pnpm typecheck
pnpm test
pnpm lint
pnpm test:e2e
```

For deployment-sensitive changes, also run:

```powershell
pnpm build:here-now
pnpm smoke:static
```

## Security Rules

- Do not add iframe sandbox tokens for untrusted apps.
- Do not add a `window.postMessage` bridge in place of the MessageChannel/session-secret bridge.
- Do not trust `event.origin` for sandboxed iframes.
- Do not bypass RPC schema validation or permission checks.
- Do not construct here.now Authorization headers in browser app code.
- Do not render untrusted file names, app names, or notification text as HTML.

If a security boundary blocks a feature, stop and document the blocked path instead of weakening the boundary.
