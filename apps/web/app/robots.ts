import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

/** They look pages up to answer a question, and link to them. */
const AI_SEARCH = ["OAI-SearchBot", "Claude-SearchBot"];
/** They collect pages to train models. Refusing them does not take the site out of any search. */
const AI_TRAINING = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "meta-externalagent",
  "Bytespider",
];

/** The app's own pages are not blocked here: a crawler has to read them to see that they say `noindex`. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      { userAgent: AI_SEARCH, allow: "/" },
      { userAgent: AI_TRAINING, disallow: "/" },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
