import "server-only";

import { z } from "zod";
import { DOC_HREFS } from "./docs/pages";

export const SITE_NAME = "Sealary";
export const SITE_DESCRIPTION =
  "Pay anyone in USDC on Stellar with just their address. Nobody else can see whom you paid, or how much.";

const siteUrl = z.url({
  protocol: /^https?$/,
  error: "Set SITE_URL to the site's public address, such as https://sealary.example.com.",
});

/** The site's public address, which search engines and link previews need. A build without it fails. */
export const SITE_URL = new URL(
  process.env.NODE_ENV === "production"
    ? siteUrl.parse(process.env.SITE_URL)
    : "http://localhost:3000",
);

/** Every page that search engines may list. The rest of the app needs a wallet and says `noindex` in its layout. */
export const PUBLIC_PAGES = ["/", "/verify", ...DOC_HREFS, "/privacy", "/terms"];

export const absoluteUrl = (path: string): string => new URL(path, SITE_URL).href;
