import { fileURLToPath } from "node:url";
import deployment from "@sealary/sdk/deployments/testnet.json" with { type: "json" };
import { port, readSettings } from "service-kit/settings";
import { z } from "zod";

const settings = readSettings(
  z.object({
    INDEXER_PORT: port.default(8787),
    /** Only this computer can connect, so on a server every visitor comes through the reverse proxy. */
    INDEXER_HOST: z.string().default("127.0.0.1"),
    INDEXER_DB: z.string().optional(),
    RPC_URL: z.url({ protocol: /^https?$/ }).default("https://soroban-testnet.stellar.org"),
    /** The folder is named after the testnet reset it starts from, so the next reset gives it another name. */
    ARCHIVE_URL: z
      .url({ protocol: /^https?$/ })
      .default(
        "https://aws-public-blockchain.s3.us-east-2.amazonaws.com/v1.1/stellar/ledgers/testnet/2025-12-18",
      ),
    EXPLORER_URL: z
      .url({ protocol: /^https?$/ })
      .default("https://api.stellar.expert/explorer/testnet"),
    HORIZON_URL: z.url({ protocol: /^https?$/ }).default("https://horizon-testnet.stellar.org"),
  }),
);

export const PORT = settings.INDEXER_PORT;
export const HOST = settings.INDEXER_HOST;
export const RPC_URL = settings.RPC_URL;
export const ARCHIVE_URL = settings.ARCHIVE_URL;
export const EXPLORER_URL = settings.EXPLORER_URL;
export const HORIZON_URL = settings.HORIZON_URL;
/** One database per token: a new deployment starts its own history instead of resuming another token's cursor. */
export const DB_PATH =
  settings.INDEXER_DB ??
  fileURLToPath(new URL(`../.data/${deployment.token}.sqlite`, import.meta.url));
