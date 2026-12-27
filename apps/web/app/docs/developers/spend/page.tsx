import { ContinuesQuickstart } from "@/components/docs/ContinuesQuickstart";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers/spend");

export default function SpendPage() {
  return (
    <DocPage
      href="/docs/developers/spend"
      intro={<ContinuesQuickstart />}
      sections={{
        code: (
          <>
            <p>
              The employee signs in, and the company passes them the key that opens their salaries.
              They add each salary to a private account with a proof that does not show which one it
              is.
            </p>
            <p>
              Then they send some of the money privately, unshield some and send that on to their
              wallet.
            </p>
            <CodeBlock title="payroll.ts" language="ts">
              {SDK_SAMPLES.spend}
            </CodeBlock>
            <Callout>
              Here, the employee&apos;s wallet pays for the account and the company passes the key
              itself, so everyone can see whose account it is and guess who pays them.
            </Callout>
            <p>
              In your app, <code>relayNewAccount</code> and <code>relaySalary</code> have a relayer
              do it for free, so nothing connects them, and <code>relayJoin</code> and{" "}
              <code>relayReadingKeys</code> do the same for the first two steps.
            </p>
            <p>
              If the company also calls <code>leaveWaitingKeys</code> before it pays, the relayer
              passes the key on by itself, and the employee does not have to wait for the company.
            </p>
          </>
        ),
      }}
    />
  );
}
