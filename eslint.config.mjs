import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Design canvas sources and render tools (git-ignored; plain Node scripts, not app code).
    ".design-plasma/**",
    ".design-canvas/**",
    // Session worktrees live under .claude/ (their .next builds are not app code).
    ".claude/**",
    // Playwright output (git-ignored): the HTML report ships minified bundles.
    "test-results/**",
  ]),
]);

export default eslintConfig;
