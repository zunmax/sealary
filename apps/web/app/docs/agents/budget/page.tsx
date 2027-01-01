import { DocPage } from "@/components/docs/DocPage";
import { DocTabs } from "@/components/docs/DocTabs";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { Fold } from "@/components/docs/Fold";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import {
  CODEX_PAYS_ALONE,
  DOWNLOAD_PROGRAM,
  claudeProgram,
  codexProgram,
} from "@/lib/agent/setup-text";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/agents/budget");

const ENV = { SEALARY_BUDGET: "budget_..." };
const CODEX = `${codexProgram("sealary-budget", ENV)}\n${CODEX_PAYS_ALONE}`;

export default function BudgetPage() {
  return (
    <DocPage
      href="/docs/agents/budget"
      intro={
        <p>
          With a budget, an agent pays people on its own. You do not approve each payment, and
          Sealary does not have to be open. Only a company can set one.
        </p>
      }
      sections={{
        limits: (
          <>
            <p>
              You set the limits once, and the agent cannot raise them. A contract on Stellar
              enforces the amount, the people and the last day, and the agent program keeps the
              limit for one person. Sealary takes no fee for setting a budget or for the payments
              from it.
            </p>
            <Facts
              head={["Limit", "How it works"]}
              rows={[
                {
                  key: "amount",
                  cells: [
                    "Amount",
                    "The agent cannot pay more than this in total. The money is set aside from your private balance.",
                  ],
                },
                {
                  key: "person",
                  cells: [
                    "Most for one person a month",
                    "The agent program refuses a payment that brings someone over this in a calendar month (UTC). Only the agent's own payments count, not your payroll runs. Sealary suggests the highest salary among the people you choose. Leave it empty for no limit.",
                  ],
                },
                {
                  key: "people",
                  cells: ["People", "The agent can pay only the people you choose, up to 200."],
                },
                {
                  key: "time",
                  cells: [
                    "Last day",
                    "After it, the agent cannot pay. You can choose a day up to 168 days ahead.",
                  ],
                },
                {
                  key: "twice",
                  cells: [
                    "Once per reference",
                    "The agent says what each payment is for. The same person is never paid twice for the same reference, but a tricked agent could pay an invoice again under another one.",
                  ],
                },
              ]}
            />
            <Callout tone="warning">
              Amounts are encrypted, so the contract cannot check the limit for one person. Someone
              who steals the key could pay the whole budget to one of the people on the list. Set
              only as much as you would trust the agent with.
            </Callout>
          </>
        ),
        set: (
          <Steps>
            <Step title="Set the budget">
              <p>
                Open <b>AI agents</b> and stay on <b>With a budget</b>. Enter the amount and the
                last day, and choose the people. Review the most one person can get in a month, then
                select <b>Set budget</b>. It takes about half a minute.
              </p>
              <p>
                An agent pays a person&apos;s private address, which starts with C. It exists once
                they have added their first salary, and they find it on their Wallet page under{" "}
                <b>Receive</b>.
              </p>
              <p>
                Your company does not know it, so ask them for it and add it on the <b>Employees</b>{" "}
                page. Until then they cannot be on the list.
              </p>
            </Step>
            <Step title="Download the agent program">
              <p>
                You need Node.js 22.12 or later. Run this once, so that your agent does not have to
                wait for the download.
              </p>
              <CodeBlock title="Terminal" language="sh">
                {DOWNLOAD_PROGRAM}
              </CodeBlock>
            </Step>
            <Step title="Connect your agent">
              <p>
                Copy the settings from the page, because they contain the key of your budget. They
                look like this:
              </p>
              <DocTabs
                name="Agent"
                labels={["Claude Code", "Codex"]}
                panels={[
                  <CodeBlock key="claude" title=".claude.json, in mcpServers" language="json">
                    {claudeProgram("sealary-budget", ENV)}
                  </CodeBlock>,
                  <CodeBlock key="codex" title=".codex/config.toml" language="toml">
                    {CODEX}
                  </CodeBlock>,
                ]}
              />
              <p>
                Claude on the web cannot use a budget, because it cannot run a program on your
                computer.
              </p>
            </Step>
            <Step title="Ask for a payment">
              <CodeBlock title="For example" language="text">
                Pay Ann 120 USDC for invoice 2041.
              </CodeBlock>
            </Step>
          </Steps>
        ),
        alone: (
          <>
            <p>
              Claude Code and Codex can run a task without a chat. Start one from a scheduled task
              on a computer that is on at that time:
            </p>
            <DocTabs
              name="Agent"
              labels={["Claude Code", "Codex"]}
              panels={[
                <CodeBlock
                  key="claude"
                  title="Terminal"
                  language="sh"
                >{`claude -p "Pay Ann 120 USDC for invoice 2041" --allowedTools "mcp__sealary-budget"`}</CodeBlock>,
                <CodeBlock
                  key="codex"
                  title="Terminal"
                  language="sh"
                >{`codex exec --skip-git-repo-check "Pay Ann 120 USDC for invoice 2041"`}</CodeBlock>,
              ]}
            />
            <Callout tone="warning">
              An agent that reads emails or files can be tricked by what is in them. The budget
              limits still hold, but it could overpay someone on the list. Keep the one-person limit
              near your usual pay, and give the agent clear instructions.
            </Callout>
          </>
        ),
        control: (
          <>
            <ul>
              <li>
                <b>See what it paid.</b> The page lists the payments made with the current key. It
                shows for about 90 days what each was for, so note it elsewhere if you need it
                longer. Your ledger keeps every payment, and your accountant sees them too.
              </li>
              <li>
                <b>Change it.</b> Select <b>Change</b> to set a new amount, last day or list. The
                agent keeps its key.
              </li>
              <li>
                <b>Remove an employee.</b> Take them off the list first. Until then the agent could
                still pay them, so Sealary does not let you remove them.
              </li>
              <li>
                <b>Stop it.</b> Select <b>End budget</b>. The agent cannot pay from that moment, and
                what is left returns to your private balance. Stopping the agent&apos;s answer in
                the chat does not stop payments that it has already started.
              </li>
              <li>
                <b>Fill up its XLM.</b> The agent pays network fees with 5 XLM from your company,
                which last for 15 payments or more. Stellar sets the price, so the number changes. A
                button appears when the XLM runs low.
              </li>
            </ul>
            <p>
              When the last day is over, the rest of the money stays in the budget until you end it.
            </p>
          </>
        ),
        safe: (
          <>
            <Fold title="Who can see what">
              <p>
                Your agent, and the company behind its AI model, see the names, roles and salaries
                of the people on the list.
              </p>
              <p>
                Everyone can see on Stellar which private addresses a budget can pay, and when it
                pays them, but not the budget&apos;s amount or any payment&apos;s amount.
              </p>
              <p>
                A salary from a payroll run does not show who got it, so use a run when that
                matters.
              </p>
            </Fold>
            <Fold title="What the key can do">
              <p>
                Whoever has the key can pay the people on the list until the budget is used up. The
                key cannot pay anyone else, read your other payments or touch the rest of your
                money.
              </p>
              <p>
                The agent signs with this one ordinary key, without the post-quantum signature that
                your own account adds.
              </p>
            </Fold>
            <Fold title="Someone else saw the key">
              <p>
                End the budget at once. When you set the next one, turn on{" "}
                <b>Make a new agent key</b> and connect your agent again.
              </p>
              <p>
                With a new key, monthly limits and references start anew, so the agent could pay an
                old invoice again. Tell it what was paid already.
              </p>
            </Fold>
          </>
        ),
      }}
    />
  );
}
