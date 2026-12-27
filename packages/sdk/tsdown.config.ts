import { defineConfig } from "tsdown";

/** Each entry is one of the imports that `publishConfig` in package.json lists. The build includes
`stellar-confidential-token-sdk`, which is only on GitHub, because it is a development dependency. */
export default defineConfig({
  entry: ["src/index.ts", "src/token.ts", "src/circuits.ts", "src/agents.ts"],
  format: "esm",
  platform: "node",
  dts: true,
});
