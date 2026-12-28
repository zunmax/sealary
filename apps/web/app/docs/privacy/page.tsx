import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Facts } from "@/components/docs/Facts";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/privacy");

export default function PrivacyPage() {
  return (
    <DocPage
      href="/docs/privacy"
      intro={
        <p>
          This page is the full list. <Link href="/docs/how-it-works">How Sealary works</Link>{" "}
          explains with an example how a salary stays private.
        </p>
      }
      sections={{
        see: (
          <Facts
            head={["About", "Everyone can see", "Only you and those you choose"]}
            rows={[
              {
                key: "payments",
                cells: [
                  "Payments",
                  "That one happened, when, and between which addresses",
                  "The amount",
                ],
              },
              {
                key: "runs",
                cells: [
                  "Payroll runs",
                  "When a payroll contract paid, and how many people",
                  "Whom it paid, their wallets, names, roles and salaries, and the company's name",
                ],
              },
              {
                key: "claims",
                cells: [
                  "Adding a salary",
                  "That an account added a salary, and how many still wait in the shared list",
                  "Which salary it was, which company paid it, how much it is, and whose account it is",
                ],
              },
              {
                key: "returned",
                cells: [
                  "A salary that a company took back",
                  "Which salary it was, and the wallet it was meant for",
                  "The amount",
                ],
              },
              {
                key: "budget",
                cells: [
                  "Agent budgets",
                  "Which addresses an agent can pay, until when, and whom it paid",
                  "The budget's amount, names and what each payment was for",
                ],
              },
              {
                key: "accounts",
                cells: [
                  "Sealary accounts",
                  "That an account exists, its address, and how many salaries were added to it",
                  "Which wallet it belongs to, until money moves between the account and that wallet. A company's gas links its wallet for everyone.",
                ],
              },
              { key: "balance", cells: ["Balances", "Public USDC and XLM", "Private cUSDC"] },
              {
                key: "convert",
                cells: [
                  "Converting USDC to cUSDC, and back",
                  "The amount and both addresses",
                  "Nothing more",
                ],
              },
              {
                key: "gas",
                cells: ["Gas", "Its amount, and which wallet added it", "Nothing more"],
              },
              {
                key: "fees",
                cells: [
                  "Sealary's fees",
                  "Each fee, and how many salaries it was for",
                  "The salaries themselves",
                ],
              },
              {
                key: "code",
                cells: [
                  "Payment codes",
                  "That a wallet signed in to Sealary as an employee, and when",
                  "Which companies pay it, when and how much",
                ],
              },
            ]}
          />
        ),
        keys: (
          <ul>
            <li>
              Every key comes from one signature of your wallet, made in your browser. Sealary never
              stores it, and it is gone when the tab closes.
            </li>
            <li>
              If you lose your wallet&apos;s recovery phrase, you lose the private balance too.
            </li>
            <li>
              Whoever gets the signed sign-in message controls the private balance. Sign it only in
              Sealary.
            </li>
          </ul>
        ),
        limits: (
          <>
            <ul>
              <li>
                <b>Testnet only.</b> Nothing here has a real value yet.
              </li>
              <li>
                <b>The contracts are not audited.</b> Do not use them with real money.
              </li>
              <li>
                <b>Sealary checks its proofs with its own code.</b> The proofs reveal nothing about
                an amount, but nobody outside has reviewed the contract that checks them. A mistake
                there could let someone take money.
              </li>
              <li>
                <b>A salary hides among the others that wait.</b> If only two wait and someone adds
                one, others can guess which with even odds. It hides better when more companies pay,
                when you wait some days, and when you take out amounts unlike your salary.
              </li>
              <li>
                <b>You have to trust the website.</b> While you are signed in, the page holds your
                keys, so a hacked website could move your money. The services behind it never get
                such a key, but on sealary.xyz they run on the same server as the pages.
              </li>
              <li>
                <b>Sealary&apos;s relayer could read some salaries.</b> For each employee who has
                not signed in, a company leaves a key there, locked with their address.
              </li>
              <li>
                Whoever controls the relayer could try an address and read what that person was paid
                before they had the company&apos;s own key, but not after.
              </li>
              <li>
                <b>Circle can freeze its USDC</b>, as on any network. Nobody can freeze or take back
                the cUSDC in your account. A company can take back a salary only after a year, and
                only when the person never signed in.
              </li>
              <li>
                <b>The servers that you read Stellar through</b> can see which addresses your
                browser asks about. Sealary&apos;s relayer sees the internet address of whoever
                signs in for the first time or adds a salary, so it could connect the two. A VPN
                hides that.
              </li>
            </ul>
            <Callout tone="warning">
              Never send cUSDC to the address of a payroll or agent budget contract. Sealary refuses
              to, but other software may not, and that money would be lost.
            </Callout>
          </>
        ),
        not: (
          <ul>
            <li>It does not send USDC from Stellar to other networks or to a bank account.</li>
            <li>
              It does not let an AI agent pay outside the budget that a company gave it, or pay
              anything without your approval when it has none.
            </li>
            <li>It does not let two people approve a run together.</li>
          </ul>
        ),
      }}
    />
  );
}
