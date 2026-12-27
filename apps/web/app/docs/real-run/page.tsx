import { Callout } from "@/components/docs/Callout";
import { DocPage } from "@/components/docs/DocPage";
import { Facts } from "@/components/docs/Facts";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";
import { accountUrl, recordedRun, shortId, transactionUrl } from "@/lib/docs/recorded-run";

export const metadata = docMetadata("/docs/real-run");

const recordedOn = new Date(recordedRun.recordedAt).toLocaleDateString("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

export default function RealRunPage() {
  return (
    <DocPage
      href="/docs/real-run"
      intro={
        <>
          <p>
            This page shows one real payroll on Stellar testnet, which a script ran and recorded on{" "}
            {recordedOn}. Each link opens a transaction on Stellar Expert, a public website that
            shows what is on Stellar. To make your own run, use <code>npm run demo</code> in the
            folder of the Sealary repository.
          </p>
          <Callout>
            Stellar resets testnet from time to time. The links on this page stop working then.
          </Callout>
        </>
      }
      sections={{
        accounts: (
          <>
            <p>
              The script made these wallets and accounts for the run, and used each of them only
              here.
            </p>
            <Facts
              head={["Account", "What it is", "Address"]}
              rows={recordedRun.accounts.map((account) => ({
                key: account.address,
                cells: [
                  account.name,
                  account.about,
                  <a key="link" href={accountUrl(account.address)} target="_blank" rel="noreferrer">
                    {shortId(account.address)}
                  </a>,
                ],
              }))}
            />
          </>
        ),
        steps: (
          <Steps>
            {recordedRun.steps.map((step) => (
              <Step key={step.title} title={step.title}>
                <p>{step.text}</p>
                {step.everyoneSees && (
                  <p>
                    <b>Everyone can see:</b> {step.everyoneSees}
                  </p>
                )}
                {step.staysHidden && (
                  <p>
                    <b>Stays private:</b> {step.staysHidden}
                  </p>
                )}
                {step.transactions.length > 0 && (
                  <ul>
                    {step.transactions.map((hash) => (
                      <li key={hash}>
                        <a href={transactionUrl(hash)} target="_blank" rel="noreferrer">
                          Transaction {shortId(hash)}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </Step>
            ))}
          </Steps>
        ),
        refused: (
          <>
            <p>The script also tried what must not work. The contracts refused each attempt.</p>
            <Facts
              head={["What was tried", "Why it failed"]}
              rows={recordedRun.refused.map((attempt) => ({
                key: attempt.title,
                cells: [attempt.title, attempt.reason],
              }))}
            />
          </>
        ),
        checks: (
          <>
            <p>During the run, the script read Stellar again and confirmed each of these:</p>
            <ul>
              {recordedRun.checks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </>
        ),
      }}
    />
  );
}
