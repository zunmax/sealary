import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { DocPage } from "@/components/docs/DocPage";
import { Facts } from "@/components/docs/Facts";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/run");

const command = (name: string, text: string) => ({
  key: name,
  cells: [<code key="c">{name}</code>, text],
});

export default function RunPage() {
  return (
    <DocPage
      href="/docs/developers/run"
      intro={
        <p>
          You need Node.js 24 or later, or 22.22.1 or a later version of 22. The commands that start
          with <code>pnpm</code> also need pnpm 12. The contracts are already on Stellar testnet, so
          there is nothing to deploy.
        </p>
      }
      sections={{
        start: (
          <Steps>
            <Step title="Start everything">
              <p>
                Run this in the folder of the Sealary repository. The first run installs the
                packages, then starts the app and its four services. Press Ctrl+C to stop all of
                them.
              </p>
              <CodeBlock title="Terminal" language="sh">
                npm start
              </CodeBlock>
            </Step>
            <Step title="Open the app">
              <p>
                Go to <code>http://localhost:3000</code>.
              </p>
            </Step>
          </Steps>
        ),
        services: (
          <>
            <Facts
              head={["Service", "Port", "What it does"]}
              rows={[
                {
                  key: "web",
                  cells: ["Web app", "3000", "The pages. All keys and proofs stay in the browser."],
                },
                {
                  key: "indexer",
                  cells: [
                    "Indexer",
                    "8787",
                    "Keeps the history of the contracts, because Stellar's public servers drop it after about 7 days.",
                  ],
                },
                {
                  key: "keeper",
                  cells: [
                    "Keeper",
                    "8788",
                    "Sends scheduled salaries on the payday, and delivers USDC from other networks. It holds no company keys.",
                  ],
                },
                {
                  key: "mcp",
                  cells: [
                    "MCP service",
                    "8789",
                    "Passes messages between an AI agent and the open Sealary tab. It writes nothing to disk.",
                  ],
                },
                {
                  key: "relayer",
                  cells: [
                    "Relayer",
                    "8790",
                    "Pays employees' network fees: free at sign-in and with each salary, then a USDC fee. It keeps the keys new employees need, cannot move money or alter signed calls, and needs the indexer.",
                  ],
                },
              ]}
            />
            <Callout>
              The keeper has to be running on the payday. If it was off, it pays as soon as it
              starts again, as long as the run is still open.
            </Callout>
          </>
        ),
        commands: (
          <Facts
            head={["Command", "What it does"]}
            rows={[
              command(
                "npm run demo",
                "Shows a whole payroll on Stellar testnet in the terminal, with a link to each transaction. It needs no wallet.",
              ),
              command(
                "npm run verify",
                "Checks the format, lint, types, unused code and tests, and the contracts if Rust is installed.",
              ),
              command(
                "pnpm example",
                "Runs one payroll through the SDK on testnet, with two new wallets.",
              ),
              command(
                "pnpm test",
                "Tests the SDK, the services, the app's rules and the connection to AI agents. It needs no network.",
              ),
              command("pnpm test:contracts", "Tests the contracts. It needs rustup."),
              command(
                "pnpm test:agents",
                "Tries to trick Claude into sending money while it uses Sealary's tools. Nothing is sent. It needs Claude Code and uses your plan.",
              ),
              command(
                "pnpm e2e",
                "Checks accounts, payroll, a run on a payday, accounting and the relayer on testnet, with its own services. It takes about 20 minutes.",
              ),
              command(
                "pnpm e2e:budget",
                "Lets the agent program pay from a budget on testnet, and checks what it has to refuse. It takes several minutes.",
              ),
              command(
                "pnpm keep-alive",
                "Extends the storage rent of the shared contracts to about 150 days. Run it at least every 120 days.",
              ),
            ]}
          />
        ),
      }}
    />
  );
}
