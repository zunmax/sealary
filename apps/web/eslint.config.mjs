import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { settings: { next: { rootDir: import.meta.dirname } } },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  /** `public/bbjs` is the proving library, copied there by scripts/copy-bbjs.mjs. */
  globalIgnores([".next/**", "next-env.d.ts", "public/bbjs/**"]),
]);
