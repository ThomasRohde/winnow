# Development Notes

This document captures the repo-level workflow for developing WinNow OS and independent apps.

## Runtime Modes

- `local` is the default and uses browser-local drivers.
- `public-demo` composes a static demo artifact without private Drive access.
- `private` composes a password-protected here.now artifact backed by Site Data and Drive.

Private mode must fail closed when Drive configuration is missing.

## Independent Apps

Iframe apps use `@winnow/app-sdk-js` and are hosted in an iframe with `sandbox="allow-scripts"`.

WASM apps use `@winnow/app-sdk-wasm`. The shell owns the canvas; worker apps send validated drawing commands and receive pointer/key input from the shell host.

## Deployment Hygiene

Keep these files local and ignored:

- `.herenow/private-password.txt`
- `.herenow/drive-id.txt`
- `.herenow/calculator-manifest-url.txt`
- `.herenow/state.json`

Committed here.now files must be adapter manifests only:

- `.herenow/data.json`
- `.herenow/proxy.json`

Run `pnpm smoke:static` before publishing a private artifact and `pnpm smoke:public-demo` before publishing a public demo artifact.
