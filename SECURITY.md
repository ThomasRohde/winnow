# Security Policy

Report security issues privately to Thomas Klok Rohde at `rohde.thomas@gmail.com`.

## Supported Version

WinNow OS is pre-1.0. Only the current `main` branch is supported.

## Project Boundaries

Security-sensitive behavior is enforced in code and tests:

- app identity is the launched frame/worker, transferred port, and per-launch `sessionSecret`;
- untrusted iframe sandbox is `allow-scripts` only;
- every OS RPC requires runtime schema validation and permission checks;
- VFS paths are normalized in `packages/security/src/vfs-path.ts`;
- here.now API keys and Drive tokens must never appear in browser bundles;
- untrusted text is rendered as escaped text.

Please include reproduction steps, affected commit, browser/runtime details, and whether the issue affects local mode, private here.now mode, iframe apps, WASM apps, or the OS shell.
