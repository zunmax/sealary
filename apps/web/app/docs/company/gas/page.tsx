import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Shot } from "@/components/docs/Shot";
import gasDeposit from "@/components/docs/shots/gas-deposit.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/gas");

export default function GasPage() {
  return (
    <DocPage
      href="/docs/company/gas"
      sections={{
        why: (
          <>
            <p>
              Every transaction on Stellar costs a small fee in XLM. Your company pays its own fees
              from a gas balance. Without one, your wallet would have to ask you to approve every
              single transaction of a run.
            </p>
            <p>
              Your employees do not need XLM. Sealary&apos;s relayer pays the network fees when they
              sign in for the first time and when they add a salary.
            </p>
          </>
        ),
        deposit: (
          <>
            <p>
              Open <b>Gas</b>, enter an amount and select <b>Add gas</b>. Approve it in your wallet.
              If you skip this, your wallet is asked for what is missing when you pay a run.
            </p>
            <Shot image={gasDeposit} alt="The form that adds 25 XLM to the gas" />
          </>
        ),
        withdraw: (
          <Callout>
            The gas belongs to your company. Once your payroll is created, select <b>Withdraw</b> on
            the same page to take XLM out at any time. Nobody else can. 2 XLM always stay.
          </Callout>
        ),
      }}
    />
  );
}
