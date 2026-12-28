import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const port = z.coerce.number().int().min(1).max(65_535);

/** Where a service keeps the database of `token`: in the folder that systemd gives it, or else in `ownFolder`. */
export const databasePath = (token: string, ownFolder: URL): string =>
  join(process.env.STATE_DIRECTORY ?? fileURLToPath(ownFolder), `${token}.sqlite`);

/** Reads a service's settings from the environment, where an empty one counts as not set. A wrong one stops the service
and says which it is. */
export function readSettings<Settings>(schema: z.ZodType<Settings>): Settings {
  const given = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value));
  const settings = schema.safeParse(given);
  if (settings.success) return settings.data;
  console.error(`The settings are wrong.\n${z.prettifyError(settings.error)}`);
  process.exit(1);
}
