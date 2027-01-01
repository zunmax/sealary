import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/docs/LegalPage";

const LEDE = "What Sealary stores, who else sees something about you, and what you can delete";

export const metadata: Metadata = { title: "Privacy policy", description: LEDE };

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      lede={LEDE}
      updated="2027-01-01"
      sections={{
        "Who runs Sealary": (
          <p>
            Sealary is an open-source project, built for a hackathon on Stellar. In this policy,
            &quot;Sealary&quot; means the app, its servers and the team behind them.
          </p>
        ),
        "In short": (
          <ul>
            <li>You need no account, email address or password to use Sealary.</li>
            <li>Sealary has no cookies, no ads and no analytics, and it sells no data.</li>
            <li>
              Your keys, amounts and names are opened only in your browser. Sealary&apos;s servers
              cannot read them, with two exceptions: what an AI agent sends without encryption, and
              the salaries of someone who does not have their company&apos;s own key yet, because a
              server holds a locked key to them.
            </li>
            <li>What is written to Stellar is public and stays there. Nobody can delete it.</li>
          </ul>
        ),
        "What your browser keeps": (
          <>
            <p>This stays on your device, until you clear the data of this site:</p>
            <ul>
              <li>Your choice of light or dark theme.</li>
              <li>Which wallets you connected.</li>
              <li>That you agreed to pay for your Sealary account with your wallet.</li>
              <li>
                A copy of your private balance, your salaries with the keys that open them, your
                history, and the keys of your AI agents, all encrypted with a key from your wallet.
              </li>
              <li>Your settings for AI agents, and which payments they made with your approval.</li>
              <li>The numbers and times of your agent&apos;s latest encrypted requests.</li>
              <li>
                Your last transfers from other networks, and an open request for a payment proof.
              </li>
              <li>
                For a company, the employees whose key waits at the relayer and since when,
                encrypted in the same way.
              </li>
              <li>A copy of the public list of payment codes.</li>
            </ul>
            <p>
              The key that opens your private balance comes from your wallet&apos;s signature. It is
              never stored, and it is gone when you close the tab.
            </p>
          </>
        ),
        "What goes on Stellar": (
          <>
            <p>
              Stellar is a public network. Everyone can see that a payment happened, when, and
              between which addresses. The amounts of private payments are encrypted, and so are the
              names, roles and salaries that a company saves.{" "}
              <Link href="/docs/privacy">Privacy and limits</Link> lists who can see what.
            </p>
            <p>
              When you sign in as an employee, your wallet address and payment code are written to
              Stellar for good. Everyone can see that this wallet uses Sealary, but not who pays it.
            </p>
            <p>
              Sealary&apos;s relayer and your employer&apos;s app then write the keys that open your
              salaries, sealed so only you can read them and without saying whom they are for.
            </p>
            <p>
              Your employer can take back a salary after a year if you never signed in. That shows
              everyone that this salary was meant for your wallet, but not how much it was.
            </p>
            <p>
              Encrypted data stays on the network for good, even after you remove an employee or
              stop using Sealary.
            </p>
          </>
        ),
        "What Sealary's servers keep": (
          <ul>
            <li>
              <b>The indexer</b> copies public events from Stellar, so that your history loads
              quickly. It learns which addresses your browser asks about.
            </li>
            <li>
              <b>The keeper</b> sends scheduled payments and delivers USDC from other networks. It
              keeps the prepared payments, with addresses and proofs but no readable amounts, until
              they are sent or expire.
            </li>
            <li>
              For its daily limit the keeper notes for about a day how many salaries a company
              scheduled. It keeps a transfer&apos;s hash for about a day at most.
            </li>
            <li>
              <b>The relayer</b> writes your payment code to Stellar, creates your Sealary account,
              adds salaries to it and sends payments for you. It keeps the account address with the
              number of free transactions, until none are left.
            </li>
            <li>
              The relayer also keeps a number from the proof you made the account with, which does
              not tell which salary it was. Once you add that salary, it no longer keeps for which
              account the number was used.
            </li>
            <li>
              <b>The relayer also holds keys for people who have not signed in yet.</b> A company
              leaves one for each such employee before it pays them. It is stored without a name,
              address, company or amount, and locked with the employee&apos;s address.
            </li>
            <li>
              The relayer opens that key when the wallet signs in, passes it on sealed for the
              employee, and deletes it. A key that nobody asks for is deleted about 400 days after
              the company last left it.
            </li>
            <li>
              It keeps a sealed key, which only the employee can open, until about a day after it
              wrote that key to Stellar.
            </li>
            <li>
              That key cannot move money. Until it is passed on, whoever controls the relayer could
              try an address and read what that person was paid so far. The relayer also keeps a
              copy of the public list of wallets that signed in.
            </li>
            <li>
              Apart from those salaries, the relayer never sees the amount of a private payment, and
              does not note which wallet an account belongs to. It gets both from the same IP
              address, though, so it could connect the two while you use it.
            </li>
            <li>
              <b>The agent service</b> passes messages between your AI agent and your open tab. It
              holds them in memory for about an hour and writes nothing to disk. It can read them
              unless you turn on <Link href="/docs/agents/encrypt">Encrypt agent messages</Link>.
            </li>
            <li>
              <b>Your IP address</b> is held in memory to limit how many requests one visitor can
              send. The web server in front of these services keeps no log of who visits.
            </li>
          </ul>
        ),
        "Who else your browser talks to": (
          <>
            <p>
              These services receive your IP address and what you ask them for. Their own privacy
              policies apply.
            </p>
            <ul>
              <li>
                Stellar&apos;s public servers, to read and send transactions, and to get free test
                XLM for a new wallet. Your browser asks them about your wallet and your Sealary
                account, so they could connect the two.
              </li>
              <li>
                Circle, for its fee when you open the Wallet page, and for your transfers when you
                bridge USDC.
              </li>
              <li>
                The public servers of Base, Ethereum, Arbitrum and Arc, once you connected an
                Ethereum wallet, to read the USDC that it holds there.
              </li>
              <li>Aztec, for the public files that the proofs are made with.</li>
              <li>The wallet that you connect.</li>
              <li>
                Stellar Expert, or the explorer of the network that your USDC came from, when you
                open a transaction from your history. For an account that nobody knows is yours,
                Sealary only copies the hash.
              </li>
              <li>
                The company behind your AI agent, if you use one. It gets what the agent reads. By
                default the names, addresses and private amounts are hidden from an agent that works
                with your approval, and shown for the people whom an agent with a budget can pay.
              </li>
            </ul>
          </>
        ),
        "If your employer uses Sealary": (
          <>
            <p>
              Your employer decides what to save about you, such as your name, role and salary, and
              who may read it. Ask your employer to see, correct or remove it. Sealary cannot open
              what they save.
            </p>
            <p>
              Your employer can also copy a salary link for you. Whoever has it can see what this
              employer pays you, but cannot take the money. The part with the key is never sent to
              Sealary&apos;s servers.
            </p>
          </>
        ),
        "What you can do": (
          <ul>
            <li>Clear the data of this site in your browser to delete everything kept there.</li>
            <li>
              Take an accountant&apos;s access back. They keep what they could already read, and
              cannot read new entries, except salaries that are already scheduled.
            </li>
            <li>Turn off AI agents, or make a new key to end every earlier connection.</li>
            <li>
              <Link href="/docs/employee/salary#link">Keep your wallet separate</Link> from your
              Sealary account, so that nobody can connect your payments to you.
            </li>
          </ul>
        ),
        "Changes to this policy": (
          <p>When this policy changes, the new text appears here with the day it changed.</p>
        ),
      }}
    />
  );
}
