import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import accessCode from "@/components/docs/shots/access-code.webp";
import accountantAccess from "@/components/docs/shots/accountant-access.webp";
import ledger from "@/components/docs/shots/ledger.webp";
import sharedLedger from "@/components/docs/shots/shared-ledger.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/ledger");

export default function LedgerPage() {
  return (
    <DocPage
      href="/docs/company/ledger"
      sections={{
        ledger: (
          <>
            <p>
              Open <b>Accounting</b> to see every private transaction with its real amount. Select{" "}
              <b>Export CSV</b> to save it for your accounting software.
            </p>
            <p>
              In the file, <b>Balance change</b> adds up to your private balance. It is 0 for a
              salary, because the money for everyone left your balance when the run started.
            </p>
            <Shot
              image={ledger}
              alt="The ledger of a company, with salaries and the totals of its payroll runs"
            />
          </>
        ),
        share: (
          <>
            <Steps>
              <Step title="The accountant copies their access code">
                <p>
                  They open <Link href="/accountant">Accountant</Link>, connect their own wallet,
                  select <b>Sign in</b> and then <b>Copy access code</b>. They need no XLM. The code
                  is safe to send by email or chat.
                </p>
                <Shot
                  image={accessCode}
                  alt="The accountant's page with the button Copy access code"
                />
              </Step>
              <Step title="You grant access">
                <p>
                  On your Accounting page, paste the code under <b>Accountant access</b>, enter the
                  accountant&apos;s name and select <b>Grant access</b>.
                </p>
                <p>
                  Call the accountant first and compare the check number that both pages show. If
                  the numbers differ, somebody swapped the code and would read your ledger.
                </p>
                <Shot
                  image={accountantAccess}
                  alt="The card Accountant access, with one accountant who has access"
                />
              </Step>
              <Step title="The accountant opens the ledger">
                <p>
                  Send them the private address of your company, which you find on your Wallet page
                  under <b>Your money</b>. They paste it and select <b>View shared ledger</b>.
                </p>
                <Shot
                  image={sharedLedger}
                  alt="The ledger of Northwind Studio as the accountant sees it"
                />
              </Step>
            </Steps>
            <Callout>
              An accountant sees every amount, name and salary. They can never move money. Stellar
              proves the amounts, but the employee beside a salary is what your company wrote down.
            </Callout>
          </>
        ),
        revoke: (
          <>
            <p>
              Select <b>Revoke</b> beside the accountant&apos;s name. They can no longer read new
              transactions. What they could read before stays readable to them, because the
              encrypted records stay on Stellar.
            </p>
            <Callout>
              Salaries already scheduled still go out on their payday. The accountant can still read
              those amounts on Stellar, because they were prepared while the accountant had access.
              To stop that, cancel the run, revoke access, then schedule it again.
            </Callout>
          </>
        ),
        employees: (
          <p>
            Once an employee has added their first salary, they have the same card on their own
            Accounting page, for example for a tax advisor. It shares only their own payments.
          </p>
        ),
      }}
    />
  );
}
