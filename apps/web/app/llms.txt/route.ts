import { DOC_TABS, docEntry } from "@/lib/docs/pages";

/** The list of docs pages for AI tools, in the format of llmstxt.org. It is the same for everyone, so the build makes it once. */
export function GET(): Response {
  const parts = DOC_TABS.map((tab) => {
    const links = tab.groups
      .flatMap((group) => group.pages)
      .map((href) => `- [${docEntry(href).title}](${href}): ${docEntry(href).lede}`);
    return `## ${tab.label}\n\n${links.join("\n")}`;
  });
  const text = `# Sealary\n\n> Private payroll on Stellar testnet: companies pay in USDC, and only the right people see the amounts.\n\n${parts.join("\n\n")}\n`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
