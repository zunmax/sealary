import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Fold } from "@/components/docs/Fold";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import connectWallet from "@/components/docs/shots/connect-wallet.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/wallet");

export default function WalletPage() {
  return (
    <DocPage
      href="/docs/wallet"
      intro={
        <p>
          Sealary has no password and no sign-up. Your Stellar wallet is your login, and only you
          control it.
        </p>
      }
      sections={{
        choose: (
          <>
            <p>
              You need a browser wallet that can sign messages, such as <b>Varial</b>, <b>xBull</b>{" "}
              or <b>Hana</b>. Ledger and Trezor do not work, because Sealary cannot ask them to sign
              a message.
            </p>
            <ul>
              <li>Install the wallet from its official website and create an account in it.</li>
              <li>
                Write down the recovery phrase and keep it safe. It is the only way back to your
                money.
              </li>
              <li>
                Open the wallet&apos;s settings and switch its network to <b>Testnet</b>.
              </li>
            </ul>
          </>
        ),
        connect: (
          <Steps>
            <Step title="Open your side of Sealary">
              <p>
                Go to <Link href="/employer">Company</Link> if you pay people, or to{" "}
                <Link href="/employee">Employee</Link> if you get paid.
              </p>
            </Step>
            <Step title="Choose your wallet">
              <p>
                Select <b>Connect wallet</b>, choose your wallet in the list and approve the
                connection in it.
              </p>
              <Shot image={connectWallet} alt="The list of wallets to connect" of="dialog" />
            </Step>
          </Steps>
        ),
        signIn: (
          <>
            <p>
              Select <b>Sign in</b>, and Sealary asks your wallet to sign one message. The signature
              creates your private keys in this browser, and they are gone when the tab closes.
              After a reload or in a new tab, sign in again with the same message.
            </p>
            <p>
              The message costs nothing and moves no money. Your wallet asks twice the first time,
              to make sure that it always signs in the same way.
            </p>
            <p>
              If you get paid, your wallet also signs your payment code once, which lets you read
              and take the salaries paid to this wallet. If you pay others, it then asks you to send
              XLM for your company&apos;s network fees.
            </p>
            <Callout tone="warning">
              Sign both messages only in Sealary. Whoever has the signature of the first can use
              your private balance. If you sign a payment code that somebody else made, they can
              take all salaries of this wallet, and nobody can change the code again.
            </Callout>
          </>
        ),
        trouble: (
          <>
            <Fold title="A wallet has no green dot">
              <p>
                The green dot marks the wallets that are ready to connect. Install the browser
                extension of a wallet without one, then reload the page. Extensions that are turned
                off or not allowed in private windows do not show up either.
              </p>
            </Fold>
            <Fold title="Sealary asks for Testnet">
              <p>
                Open the wallet&apos;s settings, switch its network to Testnet and connect again.
              </p>
            </Fold>
            <Fold title="The wallet has too little XLM">
              <p>
                An employee needs none in the connected wallet to get and use a salary. A company
                needs about 11 XLM: 10 go to its gas balance, and Stellar keeps about 1 in the
                wallet.
              </p>
              <p>
                Sealary gets free test XLM for a wallet that has less when you set up the company.
                If that does not work, send some from another testnet account, or connect a new
                account.
              </p>
            </Fold>
          </>
        ),
      }}
    />
  );
}
