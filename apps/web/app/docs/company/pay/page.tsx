import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Fold } from "@/components/docs/Fold";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import runPaid from "@/components/docs/shots/run-paid.webp";
import runPlan from "@/components/docs/shots/run-plan.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/pay");

export default function PayPage() {
  return (
    <DocPage
      href="/docs/company/pay"
      sections={{
        how: (
          <>
            <p>
              A run pays up to 200 people with one click. You plan it and select <b>Pay</b>, and
              Sealary does the rest: the total goes to your payroll contract, the contract pays each
              salary into the list where{" "}
              <Link href="/docs/company/employees#salaries">employees find theirs</Link>, and the
              run closes with the last one.
            </p>
            <p>
              The contract stands in between so that nothing can go wrong with the money. It pays
              only the people in the run, and only once each, even if you select Pay again. That is
              also what lets a run <Link href="/docs/company/payday">pay itself on a payday</Link>.
            </p>
            <p>
              Sealary takes 0.20 USDC from your company for each salary that is paid. The employee
              gets the full salary. What you pay this way comes off the 0.25% fee the next time you{" "}
              <Link href="/docs/company/money#cost">convert USDC</Link>, so you never pay both.
            </p>
          </>
        ),
        steps: (
          <>
            <Steps>
              <Step title="Plan the run">
                <p>
                  Open <b>Payroll runs</b>. Everyone on your payroll is already in the run with
                  their salary, even those who have not signed in yet.
                </p>
                <ul>
                  <li>
                    To change an amount for this run only, select the eye to show the amounts first.
                  </li>
                  <li>To leave someone out, select the cross beside them.</li>
                </ul>
                <Shot image={runPlan} alt="The plan of the next run, with two employees in it" />
              </Step>
              <Step title="Pay everyone">
                <p>
                  Select <b>Pay</b>, with the total on the button. Your browser makes one proof for
                  every 25 people, so keep the page open until everyone has moved to <b>Paid</b>.
                  Your wallet asks you only when the gas balance is too low for the run.
                </p>
                <Shot image={runPaid} alt="A run in which everyone is paid" />
                <p>
                  Later, <b>History</b> on the Wallet page shows the run as one line with everything
                  it cost. Select it to see each salary and Sealary&apos;s fee.
                </p>
              </Step>
            </Steps>
            <Callout tone="tip">
              If something stops halfway, for example your internet, sign in again and open{" "}
              <b>Payroll runs</b>. The run is still there. Select <b>Pay</b> to pay the others, or{" "}
              <b>Cancel run</b> to get the rest of the money back.
            </Callout>
          </>
        ),
        trouble: (
          <>
            <Fold title="The run needs more cUSDC than you have">
              <p>
                Convert more USDC to cUSDC on the Wallet page. If <b>Your money</b> there says that
                some cUSDC just arrived, select <b>Add it</b> first.
              </p>
            </Fold>
            <Fold title="There is not enough XLM for gas">
              <p>
                Add XLM to your wallet. <Link href="/docs/company/gas">Gas for network fees</Link>{" "}
                explains what it is for.
              </p>
            </Fold>
          </>
        ),
      }}
    />
  );
}
