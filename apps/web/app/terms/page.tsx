import type { Metadata } from "next";
import Link from "next/link";
import { Callout } from "@/components/docs/Callout";
import { LegalPage } from "@/components/docs/LegalPage";

const LEDE = "The rules for using Sealary, and what it does not promise";

export const metadata: Metadata = { title: "Terms of use", description: LEDE };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      lede={LEDE}
      updated="2026-12-29"
      sections={{
        "Who runs Sealary": (
          <p>
            Sealary is an experimental project, built for a hackathon on Stellar. In these terms,
            &quot;Sealary&quot; means the app, its servers and the team behind them.
          </p>
        ),
        "Agreeing to these terms": (
          <p>
            By using Sealary you agree to these terms. If you use it for a company, you confirm that
            you may agree for that company. If you do not agree, do not use Sealary.
          </p>
        ),
        "A test version": (
          <>
            <p>
              Sealary runs on the Stellar test network. Its USDC, cUSDC and XLM are test money with
              no value. Nothing you do here pays a real salary or settles a real debt.
            </p>
            <Callout tone="warning">
              The contracts are not audited, and the test network can be reset at any time, which
              deletes every account and payment on it. Do not rely on Sealary for real payroll.
            </Callout>
          </>
        ),
        "Your wallet and keys": (
          <ul>
            <li>
              You alone control your wallet and what it signs. Sealary never holds your money, or a
              key that can move it.
            </li>
            <li>
              Keep your recovery phrase safe. Without it, nobody can bring your private balance
              back.
            </li>
            <li>
              Sign the sign-in message only in Sealary. Whoever has that signature controls your
              private balance.
            </li>
            <li>
              A payment on Stellar cannot be undone. Check the address and the amount first. The one
              exception is a salary for a wallet that never signed in to Sealary: the company that
              paid it can take it back after a year.
            </li>
            <li>
              If you are an employee, sign in within a year of your first salary. Once you have, no
              company can take a salary back from you.
            </li>
          </ul>
        ),
        "What you are responsible for": (
          <ul>
            <li>
              Taxes, payslips, employment law and records. Sealary moves money. It does not
              calculate taxes or give legal, tax or financial advice.
            </li>
            <li>
              The people whose details you enter. Tell them, and make sure that you may store their
              name, role and salary in encrypted form on a public network.
            </li>
            <li>
              What your AI agent does with the access or the budget you give it, and who can read
              your ledger.
            </li>
          </ul>
        ),
        "What you must not do": (
          <ul>
            <li>Break the law, or help someone hide a crime.</li>
            <li>Use someone else&apos;s wallet, keys or details without their permission.</li>
            <li>Attack Sealary, overload its services or get around their limits.</li>
          </ul>
        ),
        Fees: (
          <ul>
            <li>
              Stellar charges a small network fee in XLM for each transaction. The Gas page of a
              company and the Wallet page of an employee show the XLM you have for fees.
            </li>
            <li>
              When you convert USDC to cUSDC, which is also called shielding, Sealary keeps 0.25% of
              it. The form shows the fee before you do it.
            </li>
            <li>
              A company pays Sealary 0.20 USDC for each salary that it pays. This comes off the
              0.25% that it pays next. The employee gets the full salary.
            </li>
            <li>
              Sealary pays the network fee when an employee signs in for the first time, when the
              relayer or their employer&apos;s app passes them their keys, when their account is
              created for a salary, and when a salary is added to it. It limits how many people it
              signs in and how many keys it passes on in a day.
            </li>
            <li>It also pays the network fee for 5 transactions after each salary that it adds.</li>
            <li>
              After those, Sealary pays the network fee and takes USDC for it: 0.20 USDC when you
              send, and 0.25% of the amount but at least 0.20 USDC when you unshield. If you choose
              your own gas, you pay only the network fee.
            </li>
            <li>
              When you bring USDC from another network, Sealary keeps 0.1% of what arrives, and at
              least 0.20 USDC. Circle and the other network can take their own fees. The form shows
              the fees before you send.
            </li>
            <li>Sealary takes no other fee.</li>
          </ul>
        ),
        "Services of others": (
          <p>
            Sealary works with wallets, the Stellar network, Circle, other networks and AI agents
            that others run. Their terms apply to them, and Sealary is not responsible for what they
            do.
          </p>
        ),
        "No guarantee": (
          <p>
            Sealary is provided as it is, without a guarantee that it works without errors, stays
            available or keeps an amount private in every case.{" "}
            <Link href="/docs/privacy">Privacy and limits</Link> says what is known. As far as the
            law allows, Sealary is not liable for losses from using it.
          </p>
        ),
        "Changes and ending": (
          <p>
            You can stop using Sealary at any time. It can change, limit or close the app, and it
            can change these terms. The new text then appears here with the day it changed, and
            applies from that day.
          </p>
        ),
      }}
    />
  );
}
