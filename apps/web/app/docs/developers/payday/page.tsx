import { ContinuesQuickstart } from "@/components/docs/ContinuesQuickstart";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers/payday");

export default function SdkPaydayPage() {
  return (
    <DocPage
      href="/docs/developers/payday"
      intro={<ContinuesQuickstart />}
      sections={{
        code: (
          <>
            <p>
              Schedule a run, and hand the prepared payments to this site&apos;s keeper. It is the
              service that sends them on the payday, so your program does not have to run then.
            </p>
            <CodeBlock title="payroll.ts" language="ts">
              {SDK_SAMPLES.scheduled}
            </CodeBlock>
            <Callout>
              The prepared payments stay valid when the company or an employee calls{" "}
              <code>revokeAccess</code> before the payday. Whoever was revoked can still decrypt
              these payments, but none that are prepared later.
            </Callout>
          </>
        ),
        keeper: (
          <>
            <p>
              The keeper holds no keys of the company and cannot change a payment, because the
              contract knows the hash of each one. It pays the network fees, so it accepts a run
              only when:
            </p>
            <ul>
              <li>
                the payroll has Sealary&apos;s code and uses this deployment&apos;s contracts,
              </li>
              <li>the run is open, scheduled and pays 1 to 200 people,</li>
              <li>the payments are exactly the ones the run was opened with, in the same order,</li>
              <li>their proofs are valid, and the money for them is in the payroll contract,</li>
              <li>
                the company has handed in no more than 400 salaries that day, and the keeper has XLM
                left for them.
              </li>
            </ul>
            <p>
              Ask <code>GET /runs/room?payroll=C...&amp;salaries=12</code> before you schedule a
              run, to know that the keeper will take it. Ask{" "}
              <code>GET /runs?payroll=C...&amp;runId=3</code> afterwards, and it answers{" "}
              <code>{'{ "isHeld": true }'}</code> while it holds the run.
            </p>
            <p>
              You can also send the payments yourself with <code>payroll.payScheduled</code> from
              any account, once the payday has come.
            </p>
          </>
        ),
      }}
    />
  );
}
