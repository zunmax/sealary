import { DOC_TABS, docEntry } from "@/lib/docs/pages";
import { SITE_NAME, absoluteUrl } from "@/lib/site";

const link = (title: string, url: string, about: string) => `- [${title}](${url}): ${about}`;
const section = (title: string, links: string[]) => `## ${title}\n\n${links.join("\n")}`;

const INTRO = `# ${SITE_NAME}

> Private payroll on Stellar testnet: companies pay in USDC, and only the right people see the amounts.

A company pays up to 200 people at once, now or on a payday, and needs only their normal Stellar addresses. All salaries of all companies wait in one shared list. An employee takes theirs out with a zero-knowledge proof, which does not show which salary it is.

- Everyone sees that a payroll paid, when, and how many people. They do not see whom it paid, or how much.
- Sealary runs on Stellar testnet only, where USDC and XLM have no value. Its contracts are not audited, so do not use it with real money.
- cUSDC is the private form of USDC inside Sealary. Each one is backed by one USDC.
- A company pays 0.25% of the USDC it converts to cUSDC and 0.20 USDC for each salary, which comes off its next 0.25%.
- Adding a salary is free for employees, and so are 5 transactions after each one that the relayer adds. They need XLM only to give or end an accountant's access, to switch the post-quantum protection, to shield USDC from their own wallet, and to let that wallet hold USDC for the first time.
- An AI agent pays by itself only from a budget that a company gave it. Everything else waits for a person's approval in Sealary.`;

const APP = section("App", [
  link(
    "Company",
    absoluteUrl("/employer"),
    "Pay a team and give AI agents a budget. Needs a wallet",
  ),
  link("Employee", absoluteUrl("/employee"), "Add, send and take out salaries. Needs a wallet"),
  link("Accountant", absoluteUrl("/accountant"), "Read shared ledgers. Needs a wallet"),
  link("Verify a payment", absoluteUrl("/verify"), "Check a payment proof. Needs no wallet"),
]);

const PACKAGES = section("npm packages", [
  link(
    "@sealary/sdk",
    "https://www.npmjs.com/package/@sealary/sdk",
    "Everything that the app does on Stellar, for Node.js and browsers",
  ),
  link(
    "@sealary/agent",
    "https://www.npmjs.com/package/@sealary/agent",
    "Lets Claude Code or Codex pay from a budget, or encrypts what they ask Sealary",
  ),
]);

/** Tools may leave out the section with this name when they need a shorter text. */
const OPTIONAL = section("Optional", [
  link("Privacy policy", absoluteUrl("/privacy"), "What Sealary stores, and who else gets data"),
  link("Terms", absoluteUrl("/terms"), "The rules for using Sealary"),
]);

/** What AI tools should know about Sealary, in the format of llmstxt.org. It is the same for everyone, so the build makes
it once. Its links are full addresses, because a tool may get the text without knowing where it came from. */
export function GET(): Response {
  const guides = DOC_TABS.map((tab) =>
    section(
      `Guides: ${tab.label}`,
      tab.groups
        .flatMap((group) => group.pages)
        .map((href) => link(docEntry(href).title, absoluteUrl(href), docEntry(href).lede)),
    ),
  );
  const text = `${[INTRO, APP, ...guides, PACKAGES, OPTIONAL].join("\n\n")}\n`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
