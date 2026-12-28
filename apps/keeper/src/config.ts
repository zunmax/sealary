import { DEPLOYMENT } from "@sealary/sdk";
import { databasePath, port, readSettings } from "service-kit/settings";
import { z } from "zod";

const settings = readSettings(
  z.object({
    KEEPER_PORT: port.default(8788),
    /** Only this computer can connect, so on a server every visitor comes through the reverse proxy. */
    KEEPER_HOST: z.string().default("127.0.0.1"),
    KEEPER_SALARIES_A_DAY: z.coerce.number().int().min(1).default(5_000),
    KEEPER_DB: z.string().optional(),
  }),
);

export const PORT = settings.KEEPER_PORT;
export const HOST = settings.KEEPER_HOST;
/** Scheduled salaries that all companies together can hand in a day, since the keeper pays their network fees. */
export const SALARIES_A_DAY = settings.KEEPER_SALARIES_A_DAY;
/** Longer than a transaction stays valid, so a retry never competes with the try before it. */
export const RETRY_SECONDS = 300;
/** One file for each token, because each payroll pays in one. */
export const DB_PATH =
  settings.KEEPER_DB ?? databasePath(DEPLOYMENT.token, new URL("../.data", import.meta.url));
