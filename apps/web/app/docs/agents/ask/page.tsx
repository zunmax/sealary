import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Shot } from "@/components/docs/Shot";
import agentApprove from "@/components/docs/shots/agent-approve.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/agents/ask");

const COMPANY = `Pay all salaries with Sealary.
Schedule the salaries for the last Friday of this month at 09:00.
Add the people in employees.csv to the payroll.
Convert enough USDC for the next payroll.
How much did we pay in salaries last month?`;

const EMPLOYEE = `Did my salary arrive in Sealary?
Add my salary and unshield 50.
Prove my last salary for this request: ...`;

export default function AskPage() {
  return (
    <DocPage
      href="/docs/agents/ask"
      sections={{
        ask: (
          <>
            <p>
              Stay signed in to Sealary in one tab, start a new chat and write what you want. A
              company can ask, for example:
            </p>
            <CodeBlock title="For a company" language="text">
              {COMPANY}
            </CodeBlock>
            <p>And an employee:</p>
            <CodeBlock title="For an employee" language="text">
              {EMPLOYEE}
            </CodeBlock>
            <p>
              <Link href="/docs/agents/tools">All tools</Link> lists everything that is possible.
            </p>
          </>
        ),
        approve: (
          <>
            <p>
              Go to the Sealary tab. Check the names, the amounts, Sealary&apos;s fee and the total,
              then approve or decline. The fees are the same as when you do it yourself.
            </p>
            <Shot
              image={agentApprove}
              alt="The approval of three salaries that Claude asked for"
              of="dialog"
            />
            <p>
              The approval always shows the real names and amounts, even when they are hidden from
              the agent. It closes by itself after 15 minutes without an answer, and nothing
              happens.
            </p>
            <p>
              Later, a robot icon in <b>History</b> marks each payment that an agent made. For the
              payments you approved, the browser you approved them in remembers this, so other
              browsers show them without the icon.
            </p>
            <Callout tone="warning">
              Decline what you did not ask for. An agent reading emails, files or a shared ledger
              can be tricked by what they contain. When the approval says <b>New address</b>,
              confirm it with the person another way than the message it came in.
            </Callout>
            <Callout tone="warning">
              Open Sealary in a browser that no agent controls. An agent that can click in the page
              could press the approving button itself.
            </Callout>
            <Callout>
              Some requests also need your wallet, such as converting USDC to cUSDC. Approve them in
              Sealary first and then in the wallet.
            </Callout>
          </>
        ),
      }}
    />
  );
}
