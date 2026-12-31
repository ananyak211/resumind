import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      // Pre-existing sibling projects (see CLAUDE.md) - not part of this app's lint scope.
      "frontend/**",
      "backend/**",
      "services/**",
      "evals/**",
      "samples/**",
    ],
  },
];

export default eslintConfig;
