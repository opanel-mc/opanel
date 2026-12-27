import { fileURLToPath } from "node:url";
import nocpiun from "oxlint-plugin-nocpiun/config";

export default nocpiun({
  nextjs: true,
  tailwind: true,
  tailwindEntrypoint: fileURLToPath(new URL("./style/globals.css", import.meta.url)),
  settings: {
    react: {
      version: "19.3.1"
    }
  },
  ignorePatterns: [
    "scripts/**",
    "build/**",
    "dist/**",
    ".next/**",
    ".vinext/**",
    "components/ui/**",
    "wasm-lib/pkg/**",
    "wasm-lib/target/**"
  ],
  rules: {
    // Keep checking require() in JavaScript files as well.
    "typescript/no-require-imports": "error",
    "@stylistic/no-trailing-spaces": "off"
  }
});
