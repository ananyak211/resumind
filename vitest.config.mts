import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // This project's Vite is the rolldown/oxc build (bundled with Next.js's Turbopack-era
  // toolchain) - oxc's own `jsx` option, not esbuild's, decides whether .tsx test files get
  // the automatic JSX runtime.
  oxc: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // Next.js's bundler specially no-ops this in server code and only keeps the throw for
      // client bundles; outside Next's bundler (i.e. here) it always throws on import.
      "server-only": fileURLToPath(new URL("./lib/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    exclude: ["**/node_modules/**", "**/.next/**", "frontend/**", "backend/**", "services/**", "tests/e2e/**"],
  },
});
