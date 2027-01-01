import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Fold } from "@/components/docs/Fold";
import { docMetadata } from "@/lib/docs/pages";
import { MCP_HOSTED } from "@/lib/stellar/config";

export const metadata = docMetadata("/docs/faq");

export default function FaqPage() {
  return (
    <DocPage
      href="/docs/faq"
      sections={{
        money: (
          <>
            <Fold title="Is this real money?">
              <p>
                No. Sealary runs on Stellar testnet, where XLM and USDC have no value. You get both
                for free in the app.
              </p>
            </Fold>
            <Fold title="Why are there USDC, cUSDC and XLM?">
              <p>
                USDC is the public dollar, cUSDC is its private form that salaries are paid in, and
                XLM pays the network fees.
              </p>
            </Fold>
            <Fold title="What does Sealary cost?">
              <p>
                A company pays 0.25% of the USDC it converts and 0.20 USDC for each salary, which
                comes off its next 0.25%. <Link href="/docs/company/money#cost">What it costs</Link>{" "}
                has an example. An employee gets the full salary and pays only for{" "}
                <Link href="/docs/employee/salary#cost">some later transactions</Link>.
              </p>
            </Fold>
            <Fold title="Why can a payment that arrived not be spent yet?">
              <p>
                New private money has to be added to your balance first. A company selects{" "}
                <b>Add it</b> on the Wallet page.
              </p>
              <p>
                For an employee, the relayer adds it together with their next payment, so they can
                send it right away.
              </p>
            </Fold>
            <Fold title="Can the money go to a bank?">
              <p>
                Not from Sealary. You can turn cUSDC into USDC and send it to any Stellar address.
              </p>
            </Fold>
          </>
        ),
        privacy: (
          <>
            <Fold title="Who can see how much someone is paid?">
              <p>
                The company, the employee and the accountants that they choose. Everyone else sees
                only that a company paid some salaries, and not to whom.
              </p>
              <p>
                Whoever controls Sealary&apos;s relayer could also find it out for a new employee.{" "}
                <Link href="/docs/privacy#limits">Before you rely on it</Link> says until when.
              </p>
            </Fold>
            <Fold title="Can others see that two salaries went to the same person?">
              <p>
                No. All salaries wait in one list that every company shares. When an employee adds
                one, others see that some salary of the list was added, but not which.{" "}
                <Link href="/docs/how-it-works">How Sealary works</Link> shows this in a picture.
              </p>
            </Fold>
            <Fold title="What does the relayer do, and can it take money?">
              <p>
                It sends what employees signed and pays the network fee, so that their wallets do
                not show up. It cannot take or change anything.{" "}
                <Link href="/docs/how-it-works#relayer">Why there is a relayer</Link> says what it
                sees.
              </p>
            </Fold>
            <Fold title="Can an employee hide where their salary goes?">
              <p>
                Yes, it is hidden from the start. Nothing on Stellar connects a salary or their
                wallet with the account that the money goes to.{" "}
                <Link href="/docs/employee/salary#link">Keep your wallet separate</Link> lists what
                would connect them.
              </p>
            </Fold>
            <Fold title="Can others see which wallet is behind a Sealary account?">
              <p>
                Not from creating it, because your wallet only signs messages. They can once you
                move money between the two. A company&apos;s wallet pays for its gas, so that link
                is public.
              </p>
            </Fold>
            <Fold title="Can Sealary read the salaries?">
              <p>
                Not the names, and not what people with their company&apos;s own key are paid. Until
                someone gets that key after signing in, Sealary&apos;s relayer holds a locked one.{" "}
                <Link href="/docs/privacy#limits">Before you rely on it</Link> says what that means.
              </p>
            </Fold>
            <Fold title="What happens if you lose your wallet?">
              <p>
                Restore it from its recovery phrase and sign in to Sealary again. Without the
                phrase, nobody can get the private balance back.
              </p>
            </Fold>
            <Fold title="Can a landlord check your salary?">
              <p>
                Yes, if you want. <Link href="/docs/employee/proof">Prove a payment</Link> shows
                them one payment: its amount, its time, who paid it and the address that got it.
                They see no other payment.
              </p>
            </Fold>
          </>
        ),
        payroll: (
          <>
            <Fold title="How many people can you pay at once?">
              <p>
                Up to 200 in one run. Only one run can be open at a time, so pay the others in the
                next one, after the first is paid. You cannot schedule two runs for the same payday.
              </p>
            </Fold>
            <Fold title="Can someone be paid twice by mistake?">
              <p>
                Not within a run. The contract pays each person in it once, even if you select Pay
                again.
              </p>
            </Fold>
            <Fold title="Does your computer have to be on at the payday?">
              <p>
                No. <Link href="/docs/company/payday">Pay on a payday</Link> prepares the payments
                now. Once the page says that they go out by themselves, you can close it.
              </p>
            </Fold>
            <Fold title="Do your employees have to sign up before you pay them?">
              <p>
                No. They <Link href="/docs/employee/set-up">give you the address</Link> of their
                wallet once. Every salary waits for them until they sign in with that wallet, and
                they need nothing more from you. If they never do, you can{" "}
                <Link href="/docs/company/employees#unclaimed">take a salary back</Link> after a
                year.
              </p>
            </Fold>
            <Fold title="What if Sealary is down?">
              <p>
                The money stays on Stellar, and only the employee&apos;s wallet can take it. You can
                give an employee their <Link href="/docs/company/employees#links">salary link</Link>
                , and <Link href="/docs/employee/salary#help">If Sealary does not work</Link> says
                what they do with it and what it needs.
              </p>
            </Fold>
            <Fold title="What if Sealary's servers are hacked?">
              <p>
                The services hold no key that moves money, so nobody can take any with them. A
                hacker could only stop them, or learn whom you paid and how much for people who do
                not have their company&apos;s own key yet.
              </p>
              <p>
                The website is different: it holds your keys while you are signed in. On
                sealary.xyz, the pages and the services run on one server, so whoever controls all
                of it could change the pages too.{" "}
                <Link href="/docs/privacy#limits">Before you rely on it</Link> explains this.
              </p>
            </Fold>
            <Fold title="Do your employees have to buy XLM?">
              <p>
                Not to get and use their salary. Sealary&apos;s relayer pays those network fees.
                Adding a salary is free, and so are 5 transactions after each one that the relayer
                adds. Later ones cost a small fee in USDC.
              </p>
              <p>
                They need a little XLM only to give or end an accountant&apos;s access, to switch
                the post-quantum protection, to shield USDC from their own wallet, and to let that
                wallet hold USDC for the first time.
              </p>
            </Fold>
            <Fold title="Can you revoke an accountant while salaries are scheduled?">
              <p>
                Yes. The salaries still go out on their payday.{" "}
                <Link href="/docs/company/ledger#revoke">Take access back</Link> explains what the
                accountant can still read.
              </p>
            </Fold>
          </>
        ),
        agents: (
          <>
            <Fold title="Can an agent pay without asking you?">
              <p>
                Only if your company <Link href="/docs/agents/budget">gives it a budget</Link>, and
                then only the people you chose, up to your amount. Otherwise every change waits for
                your approval in Sealary.
              </p>
            </Fold>
            <Fold title="Does Sealary have to be open for an agent?">
              <p>
                Not for paying from a budget. For everything else, stay signed in to Sealary in one
                tab.
              </p>
            </Fold>
            <Fold title="Do agents see names and salaries?">
              <p>
                An agent with a budget sees them for the people it can pay. Any other agent sees
                them only if you turn on <b>Show names and amounts</b>.
              </p>
            </Fold>
            <Fold title="Which agents work?">
              <p>
                Claude Code and Codex, and Claude on the web
                {MCP_HOSTED ? "" : " when Sealary is hosted on the internet"}.{" "}
                <Link href="/docs/agents/connect">Connect an agent</Link> shows how.
              </p>
            </Fold>
          </>
        ),
      }}
    />
  );
}
