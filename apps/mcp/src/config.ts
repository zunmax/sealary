import { port, readSettings } from "service-kit/settings";
import { z } from "zod";

const publicUrl = z
  .url({ protocol: /^https?$/ })
  .transform((url) => new URL(url))
  .optional();

const settings = readSettings(
  z
    .object({
      MCP_PORT: port.default(8789),
      /** Only this computer can connect, so on a server every visitor comes through the reverse proxy. */
      MCP_HOST: z.string().default("127.0.0.1"),
      SITE_URL: publicUrl,
      MCP_PUBLIC_URL: publicUrl,
    })
    .refine(({ SITE_URL, MCP_PUBLIC_URL }) => !SITE_URL === !MCP_PUBLIC_URL, {
      error: "Set both SITE_URL and MCP_PUBLIC_URL, or neither.",
    }),
);

export const PORT = settings.MCP_PORT;
export const HOST = settings.MCP_HOST;

/** The public addresses of the website and of this service. */
export type Hosting = { site: URL; service: URL };

/** `null` when people use Sealary on this computer. */
export const HOSTING: Hosting | null =
  settings.SITE_URL && settings.MCP_PUBLIC_URL
    ? { site: settings.SITE_URL, service: settings.MCP_PUBLIC_URL }
    : null;
