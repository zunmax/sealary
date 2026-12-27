import { fileURLToPath } from "node:url";
import { DEPLOYMENT } from "@sealary/sdk";
import { port, readSettings } from "service-kit/settings";
import { z } from "zod";

const settings = readSettings(
  z.object({
    RELAYER_PORT: port.default(8790),
    /** Only this computer can connect, so on a server every visitor comes through the reverse proxy. */
    RELAYER_HOST: z.string().default("127.0.0.1"),
    RELAYER_WALLETS: z.coerce.number().int().min(1).max(50).default(3),
    RELAYER_DB: z.string().optional(),
    RELAYER_ROUND_SECONDS: z.coerce.number().int().min(10).default(600),
    INDEXER_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:8787"),
  }),
);

export const PORT = settings.RELAYER_PORT;
export const HOST = settings.RELAYER_HOST;
/** Each wallet sends one transaction at a time, so this is how many can be on their way together. */
export const WALLETS = settings.RELAYER_WALLETS;
/** A round of sealed keys goes out at least this often, and every browser reads all of them. */
export const ROUND_SECONDS = settings.RELAYER_ROUND_SECONDS;
/** Where it reads who joined. */
export const INDEXER_URL = settings.INDEXER_URL;
/** One file for each token, because salaries and accounts belong to one. */
export const DB_PATH =
  settings.RELAYER_DB ??
  fileURLToPath(new URL(`../.data/${DEPLOYMENT.token}.sqlite`, import.meta.url));
