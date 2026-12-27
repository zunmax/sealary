import { z } from "zod";

const webUrl = z.url({ protocol: /^https?$/ });
const withoutLastSlash = (url: string) => url.replace(/\/+$/, "");

/** A service that Sealary also works without; an empty setting counts as none. */
const optionalService = z
  .union([z.literal(""), webUrl])
  .optional()
  .transform((url) => (url ? withoutLastSlash(url) : undefined));

/** Each variable is spelled out, because the build replaces only its full name with its value in the browser's code. */
const settings = z
  .object({
    NEXT_PUBLIC_INDEXER_URL: optionalService,
    NEXT_PUBLIC_KEEPER_URL: optionalService,
    NEXT_PUBLIC_MCP_URL: optionalService,
    NEXT_PUBLIC_RELAYER_URL: webUrl.transform(withoutLastSlash),
  })
  .parse({
    NEXT_PUBLIC_INDEXER_URL: process.env.NEXT_PUBLIC_INDEXER_URL,
    NEXT_PUBLIC_KEEPER_URL: process.env.NEXT_PUBLIC_KEEPER_URL,
    NEXT_PUBLIC_MCP_URL: process.env.NEXT_PUBLIC_MCP_URL,
    NEXT_PUBLIC_RELAYER_URL: process.env.NEXT_PUBLIC_RELAYER_URL,
  });

/** The Sealary indexer; without it, history older than the RPC's ~7-day window cannot be read. */
export const INDEXER_URL = settings.NEXT_PUBLIC_INDEXER_URL;

/** The Sealary keeper, which submits scheduled payments on payday and delivers USDC from other chains. Without it a run
cannot be scheduled, and people deliver their own transfers. */
export const KEEPER_URL = settings.NEXT_PUBLIC_KEEPER_URL;

/** The Sealary relayer, which pays the network fees of employees and passes them the keys to their salaries, so that Stellar
does not show their wallet or their company as the sender. */
export const RELAYER_URL = settings.NEXT_PUBLIC_RELAYER_URL;

/** The Sealary MCP service, which Claude and Codex connect to; without it they cannot use Sealary. */
export const MCP_URL = settings.NEXT_PUBLIC_MCP_URL;

/** Whether the MCP service is on the internet, where claude.ai can reach it, rather than on this computer. */
export const MCP_HOSTED = MCP_URL?.startsWith("https:") ?? false;
