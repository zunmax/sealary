import type { KnipConfig } from "knip";

export default {
  /** The Stellar CLI, which each developer installs. */
  ignoreBinaries: ["stellar"],
  workspaces: {
    "packages/sdk": {
      /** Used by the confidential-token SDK, which the build bundles, so whoever installs this one needs it. */
      ignoreDependencies: ["@zkpassport/poseidon2"],
    },
    scripts: {
      /** Started by Claude, from the settings that run.ts writes for it. */
      entry: ["agent-attacks/server.ts"],
    },
  },
} satisfies KnipConfig;
