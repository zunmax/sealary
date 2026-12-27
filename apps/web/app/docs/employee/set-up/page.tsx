import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/employee/set-up");

export default function EmployeeSetUpPage() {
  return (
    <DocPage
      href="/docs/employee/set-up"
      sections={{
        address: (
          <>
            <p>
              You need a Stellar wallet on Testnet. It can be empty.{" "}
              <Link href="/docs/wallet">Connect a wallet</Link> shows how to get one.
            </p>
            <p>
              Send your employer the normal address of your wallet, which starts with G. That is all
              they need, and you send it only once. They can pay you right away, even if you have
              never opened Sealary.
            </p>
          </>
        ),
        signIn: (
          <>
            <Steps>
              <Step title="Connect your wallet">
                <p>
                  Open <Link href="/employee">Employee</Link>, select <b>Connect wallet</b> and
                  choose the wallet whose address you gave your employer.
                </p>
              </Step>
              <Step title="Sign in">
                <p>
                  Select <b>Sign in</b> and sign each message in your wallet, up to three the first
                  time. They make your private keys and your <b>payment code</b>, which says that
                  this wallet uses Sealary.
                </p>
                <p>
                  Sign these messages only in Sealary. If you sign a payment code that someone else
                  made, they can take your salaries.
                </p>
              </Step>
              <Step title="See your salary">
                <p>
                  Every salary that was paid to your wallet shows up, even those from before you
                  signed in. The first time, this can take about a minute. Your employer does not
                  have to do anything for it.
                </p>
              </Step>
            </Steps>
            <Callout tone="tip">
              Your wallet only signs messages and pays nothing. Sealary&apos;s relayer writes your
              payment code to Stellar and pays the network fee.
            </Callout>
          </>
        ),
        after: (
          <>
            <ul>
              <li>
                Your employer&apos;s payroll contract adds your salary to one long list with the
                salaries of everyone who is paid with Sealary. A lock makes sure that only your
                wallet can take it.
              </li>
              <li>
                Everyone can see that a salary was added to the list, but not how much it is, and
                not whose it is. <Link href="/docs/how-it-works">How Sealary works</Link> shows this
                in a picture.
              </li>
              <li>
                Your salary waits until you <Link href="/docs/employee/salary">add it</Link>. If you
                never sign in, your employer can take it back after a year. Once you have signed in,
                nobody can.
              </li>
            </ul>
            <Callout>
              The payment codes on Stellar are public, so others can tell that your wallet uses
              Sealary. They cannot see who pays you, or whether anyone does.
            </Callout>
          </>
        ),
      }}
    />
  );
}
