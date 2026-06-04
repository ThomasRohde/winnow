import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: "src/adapter.ts",
      name: "CalculatorAdapter",
      formats: ["iife"],
      fileName: () => "adapter.js"
    }
  }
});
