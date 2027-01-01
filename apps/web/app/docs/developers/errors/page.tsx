import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/errors");

const PROBLEM = `{
  "type": "about:blank",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "Too many requests. Try again in a minute.",
  "instance": "urn:uuid:0f8fad5b-d9cb-469f-a165-70867728950e"
}`;

const CONTRACT = `import { PAYROLL_ERRORS, SimulationError } from "@sealary/sdk";
import { parseContractErrorCode } from "@sealary/sdk/token";

/** What the payroll contract says about \`error\`, or null when it did not raise it. */
function payrollProblem(error: unknown, payrollId: string): string | null {
  if (!(error instanceof SimulationError)) return null;
  if (error.contract !== payrollId) return null;
  const code = parseContractErrorCode(error.message);
  return code === null ? null : (PAYROLL_ERRORS[code] ?? null);
}`;

export default function ErrorsPage() {
  return (
    <DocPage
      href="/docs/developers/errors"
      intro={
        <p>
          The SDK throws an error when a call fails, and its message says why. Errors that a program
          can react to have a class of their own, so you can tell them apart with{" "}
          <code>instanceof</code> or by their <code>name</code>.
        </p>
      }
      sections={{
        shapes: (
          <>
            <Facts
              head={["Error", "When it happens"]}
              rows={[
                {
                  key: "Refusal",
                  cells: [
                    <code key="c">Refusal</code>,
                    "The rules of a budget do not allow a payment. The message is safe to show to an agent. Earlier payments of the same call may have gone out, and arePaid tells which.",
                  ],
                },
                {
                  key: "SimulationError",
                  cells: [
                    <code key="c">SimulationError</code>,
                    "A contract would refuse the transaction, so it was not sent. The contract field holds the address of that contract.",
                  ],
                },
                {
                  key: "TransactionError",
                  cells: [
                    <code key="c">TransactionError</code>,
                    "A transaction was sent and did not succeed. The status field is refused when the network did not take it, failed when it only cost its network fee, and unknown when it may have gone through. The hash field finds it on Stellar.",
                  ],
                },
                {
                  key: "VaultConflict",
                  cells: [
                    <code key="c">VaultConflict</code>,
                    "Another device or tab changed the encrypted notes of the account in the meantime, so nothing was applied. Read them again and repeat the change.",
                  ],
                },
                {
                  key: "SignatureMismatch",
                  cells: [
                    <code key="c">SignatureMismatch</code>,
                    "The signature does not fit the payment code that you passed to unlockAccount. Ask the wallet that joined with that code to sign.",
                  ],
                },
                {
                  key: "NotATransfer",
                  cells: [
                    <code key="c">NotATransfer</code>,
                    "The transaction that you passed to transferStatus sends no USDC to Sealary's bridge.",
                  ],
                },
                {
                  key: "TooManyBurns",
                  cells: [
                    <code key="c">TooManyBurns</code>,
                    "That transaction holds more transfers than the limit that you passed to transferStatus as most.",
                  ],
                },
                {
                  key: "DisclosureVerifyError",
                  cells: [
                    <code key="c">DisclosureVerifyError</code>,
                    "verifyReceived could not confirm a proof. The stage field says which check failed. After resolve-event, check once more, because a server may not have answered. From @sealary/sdk/token.",
                  ],
                },
              ]}
            />
            <p>
              Treat every other failure as a plain <code>Error</code>. Where another error led to
              it, that one is in <code>cause</code>.
            </p>
          </>
        ),
        contract: (
          <>
            <p>
              The message of a <code>SimulationError</code> holds the number that the contract
              failed with, and the SDK has a table with a sentence for each number. The same number
              means something else in another contract, so check <code>error.contract</code> first.
            </p>
            <CodeBlock title="errors.ts" language="ts">
              {CONTRACT}
            </CodeBlock>
            <Facts
              head={["Table", "Contract that it is for"]}
              rows={[
                {
                  key: "PAYROLL_ERRORS",
                  cells: [
                    <code key="c">PAYROLL_ERRORS</code>,
                    "The payroll contract of a company.",
                  ],
                },
                {
                  key: "TOKEN_ERRORS",
                  cells: [
                    <code key="c">TOKEN_ERRORS</code>,
                    "deployment.token, for joining and salaries.",
                  ],
                },
                {
                  key: "CONTRACT_ERRORS",
                  cells: [
                    <code key="c">CONTRACT_ERRORS</code>,
                    "deployment.token, for private balances and payments. From @sealary/sdk/token.",
                  ],
                },
                {
                  key: "BRIDGE_ERRORS",
                  cells: [
                    <code key="c">BRIDGE_ERRORS</code>,
                    "deployment.bridge.contract, which receives USDC from other networks.",
                  ],
                },
                {
                  key: "USDC_ERRORS",
                  cells: [
                    <code key="c">USDC_ERRORS</code>,
                    "deployment.underlying, the public USDC contract.",
                  ],
                },
                {
                  key: "XLM_ERRORS",
                  cells: [
                    <code key="c">XLM_ERRORS</code>,
                    "xlmContract(networkPassphrase), the public XLM contract.",
                  ],
                },
              ]}
            />
            <p>
              Errors of a budget contract already arrive as a <code>Refusal</code> with a sentence.
            </p>
          </>
        ),
        services: (
          <>
            <p>
              The indexer, keeper, relayer and MCP service answer a failed request with{" "}
              <code>application/problem+json</code> (RFC 9457). <code>detail</code> is a sentence
              that you can show, and <code>instance</code> is the id of this answer.
            </p>
            <CodeBlock title="Response body" language="json">
              {PROBLEM}
            </CodeBlock>
            <p>
              For an unexpected failure (HTTP 502), the indexer, keeper and relayer also write this
              id to their log. They do not log requests that they refuse.
            </p>
            <p>
              When the service knows how long to wait, a <code>Retry-After</code> header says after
              how many seconds you can send the same request again.
            </p>
          </>
        ),
        retry: (
          <>
            <p>
              A call that only reads is safe to repeat. The SDK already repeats a read from Stellar
              up to three times when the connection breaks or the server is busy.
            </p>
            <p>
              A call that sends a transaction waits until Stellar has applied it or no longer can,
              which can take about three minutes. Meanwhile it may send the same signed transaction
              again, which never applies twice.
            </p>
            <Callout tone="warning">
              Calling the function again makes a new transaction, which can pay a second time. When
              the <code>status</code> of a <code>TransactionError</code> is <code>unknown</code>,
              look up its <code>hash</code> first.
            </Callout>
          </>
        ),
      }}
    />
  );
}
