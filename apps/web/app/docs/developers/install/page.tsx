import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { Fold } from "@/components/docs/Fold";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/install");

const PROJECT = `npm init -y
npm pkg set type=module`;

const INSTALL = `npm install @sealary/sdk @stellar/stellar-sdk@17
npm install --save-dev typescript @types/node`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "strict": true,
    "noEmit": true
  }
}`;

const OVERRIDES = `{
  "overrides": { "axios": "^1.22.0" }
}`;

export default function InstallPage() {
  return (
    <DocPage
      href="/docs/developers/install"
      intro={
        <p>The SDK is written in TypeScript and works in Node.js 22.12 or later and in browsers.</p>
      }
      sections={{
        steps: (
          <Steps>
            <Step title="Create a project">
              <p>
                Run this in a new folder. In a project that you already have, make sure that{" "}
                <code>package.json</code> says <code>&quot;type&quot;: &quot;module&quot;</code>.
              </p>
              <CodeBlock title="Terminal" language="sh">
                {PROJECT}
              </CodeBlock>
            </Step>
            <Step title="Install the packages">
              <p>
                <code>@stellar/stellar-sdk</code> is a peer dependency, so you install it yourself.
                The SDK needs version 17.5.0 or a later 17.x release, which this command installs.
              </p>
              <CodeBlock title="Terminal" language="sh">
                {INSTALL}
              </CodeBlock>
            </Step>
            <Step title="Set up TypeScript">
              <p>
                The examples in these docs use <code>await</code> outside of a function, which needs
                these settings.
              </p>
              <CodeBlock title="tsconfig.json" language="json">
                {TSCONFIG}
              </CodeBlock>
            </Step>
          </Steps>
        ),
        imports: (
          <Facts
            head={["Import", "What it has"]}
            rows={[
              {
                key: "sdk",
                cells: [
                  <code key="c">@sealary/sdk</code>,
                  "Everything that belongs to Sealary: accounts, payroll, gas, ledgers, proofs of payment and the bridge.",
                ],
              },
              {
                key: "token",
                cells: [
                  <code key="c">@sealary/sdk/token</code>,
                  "The confidential token it is built on: CircuitProver, the signers, the state stores and the disclosure functions.",
                ],
              },
              {
                key: "circuits",
                cells: [
                  <code key="c">@sealary/sdk/circuits</code>,
                  "The circuits that CircuitProver needs. Import only the ones you use, because they are large.",
                ],
              },
            ]}
          />
        ),
        know: (
          <>
            <ul>
              <li>
                Amounts are <code>bigint</code> in units of 0.0000001, for USDC and for XLM. One
                USDC is <code>10_000_000n</code>.
              </li>
              <li>
                <code>MemoryStore</code> forgets the balance when the program ends, and reads it
                from Stellar again the next time. Use <code>SealedStateStore</code> to keep it
                encrypted.
              </li>
              <li>
                <code>SealaryClient</code> uses the testnet contracts of this site. Pass your own{" "}
                <code>Deployment</code> and <code>Network</code> to use others.
              </li>
            </ul>
            <Callout tone="warning">
              Do not install the npm package named <code>stellar-confidential-token-sdk</code>. It
              belongs to another author. Sealary&apos;s SDK already contains the right library.
            </Callout>
            <Fold title="npm audit reports the axios package">
              <p>
                It is inside the Stellar SDK, and Sealary never uses it. To remove the report, add
                this to your <code>package.json</code> and install again.
              </p>
              <CodeBlock title="package.json" language="json">
                {OVERRIDES}
              </CodeBlock>
            </Fold>
          </>
        ),
      }}
    />
  );
}
