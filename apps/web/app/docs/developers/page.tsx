import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Fold } from "@/components/docs/Fold";
import { PageCards } from "@/components/docs/PageCards";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers");

const FILE = "payroll.ts";

export default function QuickstartPage() {
  return (
    <DocPage
      href="/docs/developers"
      intro={
        <>
          <p>
            <code>@sealary/sdk</code> does everything that the web app does on Stellar. This page
            builds one program that creates a company and an employee, funds the company and pays a
            salary of 150 USDC.
          </p>
          <Callout tone="tip">
            You need no keys and no wallet. The program makes two new wallets and gets free test
            money for them.
          </Callout>
        </>
      }
      sections={{
        steps: (
          <Steps>
            <Step title="Install the SDK">
              <p>
                Follow <Link href="/docs/developers/install">Install the SDK</Link>. Then create the
                file <code>{FILE}</code> and add the parts below in this order.
              </p>
            </Step>
            <Step title="Sign both of them in">
              <p>
                Every key comes from one signature of the wallet, so the same wallet always returns
                the same keys. The company needs a private account to pay from; the employee needs
                only a wallet and gives the company its address.
              </p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.account}
              </CodeBlock>
            </Step>
            <Step title="Put money in the company account">
              <p>
                The company buys test USDC and shields it, of which Sealary keeps 0.25%. What
                arrives has to be merged before it can be spent.
              </p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.fund}
              </CodeBlock>
            </Step>
            <Step title="Read the private balance">
              <p>
                Stellar stores only an encrypted balance, so the engine works out the amounts with
                the account&apos;s keys. The next parts use it too.
              </p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.balance}
              </CodeBlock>
            </Step>
            <Step title="Create the payroll">
              <p>
                A company does this once, and saves its people in an encrypted list. Call{" "}
                <code>payrollAddress</code> later to get the address of the same contract again.
              </p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.payroll}
              </CodeBlock>
            </Step>
            <Step title="Pay the salary">
              <p>
                Each payment needs a proof, made on your computer. The last payment closes the run.
                If one fails, <code>payroll.pay</code> pays the rest and{" "}
                <code>payroll.cancelRun</code> returns the money. The salary then waits for the
                employee.
              </p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.run}
              </CodeBlock>
            </Step>
            <Step title="Run the program">
              <p>End the file with this line, and put the code of the next guides above it.</p>
              <CodeBlock title={FILE} language="ts">
                {SDK_SAMPLES.end}
              </CodeBlock>
              <p>
                Node.js 22.18 and later run a TypeScript file directly, so there is no build step.
              </p>
              <CodeBlock title="Terminal" language="sh">{`node ${FILE}`}</CodeBlock>
              <Fold title="What it prints">
                <CodeBlock title="Output" language="text">
                  {
                    "Pay the employee at GAF7GLQOBUWHPXKVKCWWQD5JZFS4EI7MJDIMFBVHIWB6KPCXRZKDLAXV\nSpendable: 498.7500000 USDC\nIncoming: 0.0000000 USDC"
                  }
                </CodeBlock>
              </Fold>
            </Step>
          </Steps>
        ),
        next: (
          <>
            <p>The guides continue this program.</p>
            <PageCards
              pages={[
                "/docs/developers/spend",
                "/docs/developers/ledger",
                "/docs/developers/proof",
                "/docs/developers/payday",
                "/docs/developers/browser",
              ]}
            />
          </>
        ),
      }}
    />
  );
}
