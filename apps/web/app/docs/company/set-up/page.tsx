import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { PageCards } from "@/components/docs/PageCards";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/set-up");

export default function CompanySetUpPage() {
  return (
    <DocPage
      href="/docs/company/set-up"
      sections={{
        before: (
          <>
            <p>
              You need a Stellar wallet on Testnet.{" "}
              <Link href="/docs/wallet">Connect a wallet</Link> shows how to get one.
            </p>
            <Callout>
              Use a wallet that belongs to the company, because whoever holds it controls the
              payroll.
            </Callout>
          </>
        ),
        account: (
          <>
            <p>
              Open <Link href="/employer">Company</Link>, select <b>Connect wallet</b> and choose
              your wallet. Then select <b>Sign in</b> and sign the message in your wallet, two
              times.
            </p>
            <p>
              The signature makes your private keys in this browser. Your wallet then asks you to
              send about 10 XLM to your company&apos;s gas balance, and Sealary creates your company
              account with it, which takes about half a minute.
            </p>
            <Callout tone="tip">
              Creating the account costs about 0.12 XLM. The rest of the XLM stays yours. Later
              network fees are paid from it, so your wallet does not have to ask you for each
              payment.
            </Callout>
          </>
        ),
        next: <PageCards pages={["/docs/company/money", "/docs/company/employees"]} />,
      }}
    />
  );
}
