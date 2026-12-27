import Link from "next/link";
import { BookOpen, Buildings, SealCheck, UsersThree } from "@phosphor-icons/react/ssr";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Card } from "@/components/docs/Card";
import { Cards } from "@/components/docs/Cards";
import { Facts } from "@/components/docs/Facts";
import { Shot } from "@/components/docs/Shot";
import dashboard from "@/components/docs/shots/dashboard.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/what-is-sealary");

export default function WhatIsSealaryPage() {
  return (
    <DocPage
      href="/docs/what-is-sealary"
      intro={
        <>
          <p>
            On a public network, everyone can read every payment. That is a problem for salaries.
            Sealary pays people in USDC on Stellar and encrypts the amounts, so others can see{" "}
            <b>that</b> a payment happened but not <b>how much</b> it was.
          </p>
          <Shot
            image={dashboard}
            alt="The dashboard of a company in Sealary, with its private balance, the salaries it paid and its history"
            of="form"
          />
          <Callout tone="tip">
            Sealary runs on Stellar testnet. The XLM and USDC there are free and have no value, so
            you can try everything without risk.
          </Callout>
        </>
      }
      sections={{
        how: (
          <>
            <p>
              A company turns its USDC into <b>cUSDC</b>, the private form that Sealary pays with.
              Then each payroll takes two steps:
            </p>
            <ul>
              <li>
                <b>Plan it.</b> The company checks who gets paid and how much.
              </li>
              <li>
                <b>Pay it.</b> One click sends the total to the company&apos;s own payroll contract,
                which pays each person in the run, once.
              </li>
            </ul>
            <p>
              The employee only gives the company their wallet&apos;s normal address. Every salary
              goes into one list that all companies share, locked to that address.
            </p>
            <p>
              To take a salary, the employee proves that one in the list is theirs without showing
              which. So nobody can see which salary reached whom.{" "}
              <Link href="/docs/how-it-works">How Sealary works</Link> shows this in a picture.
            </p>
            <p>
              They turn the cUSDC back into normal USDC whenever they like. Each cUSDC is backed by
              one USDC.
            </p>
          </>
        ),
        roles: (
          <Cards>
            <Card href="/docs/company/set-up" icon={Buildings} title="Companies">
              They pay up to 200 people in a run, and see every name and amount.
            </Card>
            <Card href="/docs/employee/set-up" icon={UsersThree} title="Employees">
              They see their own payments, and nobody else&apos;s.
            </Card>
            <Card href="/docs/company/ledger" icon={BookOpen} title="Accountants">
              They read the ledgers that were shared with them, and can never move money.
            </Card>
            <Card href="/docs/employee/proof" icon={SealCheck} title="Landlords and banks">
              They can check one payment that an employee proves to them.
            </Card>
          </Cards>
        ),
        words: (
          <Facts
            head={["Word", "What it means"]}
            rows={[
              {
                key: "usdc",
                cells: [
                  "USDC",
                  "A digital dollar made by Circle. On Stellar, everyone can see who holds it and how much.",
                ],
              },
              {
                key: "cusdc",
                cells: ["cUSDC", "The private form of USDC in Sealary. Its amounts are encrypted."],
              },
              {
                key: "shield",
                cells: ["Shield, unshield", "To convert USDC to cUSDC, and back."],
              },
              { key: "xlm", cells: ["XLM", "The currency that pays the network fees on Stellar."] },
              {
                key: "run",
                cells: ["Run", "One round of salaries, paid together."],
              },
              { key: "gas", cells: ["Gas", "Another word for network fees."] },
              {
                key: "list",
                cells: [
                  "Shared list, pool",
                  "Where the salaries of all companies wait until the employees take them out.",
                ],
              },
              {
                key: "relayer",
                cells: [
                  "Relayer",
                  "A server of Sealary that sends employees' transactions and pays the network fee, so their wallets stay out of it.",
                ],
              },
              {
                key: "code",
                cells: [
                  "Payment code",
                  "What an employee's wallet signs once. It lets them read and take the salaries that were paid to that wallet.",
                ],
              },
            ]}
          />
        ),
      }}
    />
  );
}
