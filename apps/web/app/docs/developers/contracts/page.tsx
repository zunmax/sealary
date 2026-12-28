import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { Fold } from "@/components/docs/Fold";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/contracts");

export default function ContractsPage() {
  return (
    <DocPage
      href="/docs/developers/contracts"
      sections={{
        what: (
          <Facts
            head={["Contract", "What it does"]}
            rows={[
              {
                key: "token",
                cells: [
                  "Confidential token",
                  "Holds USDC, the cUSDC balances and the shared salary list. It pays each salary once to its proven owner, lets a company reclaim an unclaimed one after a year, and takes the fees. Built on OpenZeppelin's library.",
                ],
              },
              {
                key: "verifier",
                cells: [
                  "Verifier",
                  "Checks the proof of every private payment and of every added salary, and accepts only zero-knowledge ones. One payment proof covers up to 25 salaries.",
                ],
              },
              {
                key: "account",
                cells: [
                  "Account",
                  "One for each person or company. It checks both signatures and keeps encrypted notes.",
                ],
              },
              {
                key: "factory",
                cells: [
                  "Account factory",
                  "Creates the accounts. An address depends only on the keys of the account, not on who pays for it.",
                ],
              },
              {
                key: "payroll",
                cells: [
                  "Payroll",
                  "One for each company. It holds the money of a run, and pays only the people in it, once each.",
                ],
              },
              {
                key: "budget",
                cells: [
                  "Agent budget",
                  "One for each agent key. It decides whom an AI agent can pay, until when, and only once per reference.",
                ],
              },
              {
                key: "registry",
                cells: ["Auditor registry", "Keeps the keys that let an accountant read amounts."],
              },
              {
                key: "bridge",
                cells: [
                  "Bridge",
                  "Receives USDC from other networks, pays it out on Stellar and keeps a fee.",
                ],
              },
            ]}
          />
        ),
        steps: (
          <>
            <Steps>
              <Step title="Build them">
                <p>
                  You need the Stellar CLI and <code>rustup</code>, which installs the right Rust
                  version by itself.
                </p>
                <CodeBlock title="Terminal" language="sh">
                  pnpm build:contracts
                </CodeBlock>
              </Step>
              <Step title="Deploy them">
                <p>
                  This deploys a new set of contracts to testnet and writes their addresses to{" "}
                  <code>packages/sdk/src/deployments/testnet.json</code>, which the app and the SDK
                  read.
                </p>
                <p>
                  <code>TREASURY</code> is the Stellar address that gets the fees. It needs a USDC
                  trustline, and nobody can change it later. The bridge stays as it is, unless you
                  run <code>pnpm run deploy:bridge</code>.
                </p>
                <CodeBlock title="Terminal" language="sh">
                  TREASURY=G... pnpm run deploy
                </CodeBlock>
              </Step>
              <Step title="Start the app again">
                <p>
                  Run <code>npm start</code> once more, so that every service uses the new
                  addresses.
                </p>
              </Step>
            </Steps>
            <Callout tone="warning">
              Accounts and payrolls belong to one set of contracts, so everyone starts from zero
              with the new ones. Let scheduled runs be paid or cancelled first, because the keeper
              forgets them.
            </Callout>
            <Fold title="After a reset of testnet">
              <ol>
                <li>
                  Give the treasury XLM again and add its USDC trustline, because the reset deletes
                  every account.
                </li>
                <li>
                  Run <code>pnpm build:contracts</code>, then{" "}
                  <code>TREASURY=G... pnpm run deploy</code>, then{" "}
                  <code>pnpm run deploy:bridge</code>. The bridge takes the treasury from the first
                  deployment.
                </li>
                <li>
                  Set <code>ARCHIVE_URL</code> for the indexer to the new folder of Stellar&apos;s
                  archive, which is named after the date of the reset.
                </li>
                <li>
                  Build the app again and restart the services. Each new token starts with empty
                  databases by itself.
                </li>
                <li>
                  Publish new versions of <code>@sealary/sdk</code> and <code>@sealary/agent</code>,
                  because the published ones hold the old addresses.
                </li>
              </ol>
            </Fold>
          </>
        ),
      }}
    />
  );
}
