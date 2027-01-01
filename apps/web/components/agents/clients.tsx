import {
  CODEX_PAYS_ALONE,
  DOWNLOAD_PROGRAM,
  claudeProgram,
  claudeService,
  codexProgram,
  codexService,
} from "@/lib/agent/setup-text";
import { MCP_HOSTED, MCP_URL } from "@/lib/stellar/config";

type SetupStep = { text: React.ReactNode; copy: string; value(key: string): string };

/** An AI agent and how it is connected to Sealary. */
type Client = { name: string; steps: SetupStep[] };

/** At least one agent; the first is chosen until the reader picks another. */
type Clients = [Client, ...Client[]];

const claudeFile = (name: string) => (
  <>
    Close Claude Code. Open the file <code>.claude.json</code> in your home folder and add this
    inside <code>mcpServers</code>. If it already has <code>{name}</code>, replace it.
  </>
);
const codexFile = (name: string) => (
  <>
    Add this to the file <code>.codex/config.toml</code> in your home folder. If it already has a{" "}
    {name} section, replace it.
  </>
);
const download: SetupStep = {
  text: (
    <>
      Install Node.js 22.12 or later, then run this in a terminal. It downloads the agent program,
      which can take a minute.
    </>
  ),
  copy: "Copy download command",
  value: () => DOWNLOAD_PROGRAM,
};

const claude: Client = {
  name: "Claude",
  steps: [
    {
      text: (
        <>
          On claude.ai, open <b>Customize</b>, then <b>Connectors</b>. Select <b>Add</b>, then{" "}
          <b>Add custom connector</b>. Enter this address and select <b>Continue</b>.
        </>
      ),
      copy: "Copy address",
      value: () => `${MCP_URL}/mcp`,
    },
    {
      text: (
        <>
          Choose <b>API key</b> as the sign-in method and paste this key. Under <b>Send as</b>,
          choose <b>Authorization: Bearer</b>, then select <b>Add</b>.
        </>
      ),
      copy: "Copy key",
      value: (key) => key,
    },
  ],
};

const claudeCode: Client = {
  name: "Claude Code",
  steps: [
    {
      text: claudeFile("sealary"),
      copy: "Copy settings",
      value: (key) => claudeService(`${MCP_URL}/mcp`, key),
    },
  ],
};

const codex: Client = {
  name: "Codex",
  steps: [
    {
      text: codexFile("sealary"),
      copy: "Copy settings",
      value: (key) => codexService(`${MCP_URL}/mcp`, key),
    },
  ],
};

const encryptedEnv = (key: string) => ({ SEALARY_URL: `${MCP_URL}`, SEALARY_KEY: key });

const claudeCodeEncrypted: Client = {
  name: "Claude Code",
  steps: [
    download,
    {
      text: claudeFile("sealary"),
      copy: "Copy settings",
      value: (key) => claudeProgram("sealary", encryptedEnv(key)),
    },
  ],
};

const codexEncrypted: Client = {
  name: "Codex",
  steps: [
    download,
    {
      text: codexFile("sealary"),
      copy: "Copy settings",
      value: (key) => codexProgram("sealary", encryptedEnv(key)),
    },
  ],
};

/** The agents that can connect. Claude on the web opens connectors from Anthropic's servers, so it needs a service that is
on the internet, and it cannot run the program that encrypts. */
export function clientsFor(isEncrypted: boolean): Clients {
  if (isEncrypted) return [claudeCodeEncrypted, codexEncrypted];
  return MCP_HOSTED ? [claude, claudeCode, codex] : [claudeCode, codex];
}

/** The agents that can pay from a budget, which they do with a program on the owner's computer. */
export const BUDGET_CLIENTS: Clients = [
  {
    name: "Claude Code",
    steps: [
      download,
      {
        text: claudeFile("sealary-budget"),
        copy: "Copy settings",
        value: (key) => claudeProgram("sealary-budget", { SEALARY_BUDGET: key }),
      },
      {
        text: (
          <>
            Ask Claude Code to pay someone and what for. To let it pay with nobody at the computer,
            start it like this, for example from a scheduled task.
          </>
        ),
        copy: "Copy example",
        value: () =>
          `claude -p "Pay Ann 120 USDC for invoice 2041" --allowedTools "mcp__sealary-budget"`,
      },
    ],
  },
  {
    name: "Codex",
    steps: [
      download,
      {
        text: (
          <>
            {codexFile("sealary-budget")} The last line lets Codex pay without asking you each time.
          </>
        ),
        copy: "Copy settings",
        value: (key) =>
          `${codexProgram("sealary-budget", { SEALARY_BUDGET: key })}\n${CODEX_PAYS_ALONE}`,
      },
      {
        text: (
          <>
            Ask Codex to pay someone and what for. To let it pay with nobody at the computer, start
            it like this, for example from a scheduled task.
          </>
        ),
        copy: "Copy example",
        value: () => `codex exec --skip-git-repo-check "Pay Ann 120 USDC for invoice 2041"`,
      },
    ],
  },
];
