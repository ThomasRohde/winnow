import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

const r = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@winnow/os-api": r("./packages/os-api/src/index.ts"),
      "@winnow/app-sdk-js": r("./packages/app-sdk-js/src/index.ts"),
      "@winnow/app-sdk-wasm": r("./packages/app-sdk-wasm/src/index.ts"),
      "@winnow/app-manifest": r("./packages/app-manifest/src/index.ts"),
      "@winnow/storage": r("./packages/storage/src/index.ts"),
      "@winnow/security": r("./packages/security/src/index.ts"),
      "@winnow/shell-ui": r("./packages/shell-ui/src/index.ts")
    }
  },
  test: {
    environment: "node",
    globals: false,
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/e2e/**"]
  }
});
