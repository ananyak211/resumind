import type { NextConfig } from "next";

// Routes that read or render documents (lib/doc): uploads, exports, and the Inngest jobs.
// These keys are globs, so dynamic segments are written as `*` (a literal `[id]` would be read
// as a character class and match nothing).
const DOCUMENT_ROUTES = ["/api/inngest", "/api/versions/*/export", "/api/cover-letters/*/export", "/api/resumes"];

const nextConfig: NextConfig = {
  // Loaded from node_modules at runtime instead of bundled: Chromium ships as a binary, and
  // pdfjs loads its worker file by path.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core", "pdfjs-dist"],
  outputFileTracingIncludes: Object.fromEntries(
    DOCUMENT_ROUTES.map((route) => [
      route,
      ["./lib/doc/assets/**/*", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", "./node_modules/@sparticuz/chromium/bin/**/*"],
    ]),
  ),
};

export default nextConfig;
