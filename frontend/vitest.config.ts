import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { texturesPlugin } from "./vite-plugins/textures-plugin.js";
import { resolveTextureVersions } from "./scripts/texture-config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Tests that can run in Node without a DOM (jsdom).
 */
const nodeTests = [
  "app/panel/ext/extension-utils.test.ts",
  "app/panel/logs/log-utils.test.ts",
  "app/panel/monitor/{activity-data,history-data}.test.ts",
  "app/panel/players/inventory/inventory-interaction.test.ts",
  "lib/tests/{container-nbt,nbt-resolver,snbt,snbt-format,task-command-syntax,utils}.test.ts",
  "vite-plugins/**/*.test.ts",
];

export default defineConfig({
  resolve: {
    alias: {
      "@/style/item-effect.css": path.resolve(__dirname, "test/style-stub.ts"),
      "@": path.resolve(__dirname, "."),
      "next/dynamic": "vinext/shims/dynamic",
      "next/font/local": "vinext/shims/font-local",
      "next/link": "vinext/shims/link",
      "next/navigation": "vinext/shims/navigation",
    }
  },
  test: {
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    env: {
      VITE_OPANEL_VERSION: "0.1.0",
      VITE_OPANEL_TARGET: "paper-26.1",
    },
    setupFiles: ["./test/setup.tsx"],
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          // The texture plugin tests call Vite's native bundler, which needs to run outside a VM.
          pool: "forks",
          include: nodeTests,
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          pool: "vmThreads",
          exclude: [...configDefaults.exclude, ...nodeTests],
        },
      },
    ],
  },
  plugins: [react(), texturesPlugin(resolveTextureVersions({ TEXTURE_VERSIONS: "all" }))]
});
