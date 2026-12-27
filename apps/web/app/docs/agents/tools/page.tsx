import { AGENT_TOOLS, BUDGET_TOOLS } from "@sealary/sdk/agents";
import { DocPage } from "@/components/docs/DocPage";
import { Facts } from "@/components/docs/Facts";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/agents/tools");

/** The first sentence of a description says what the tool does. The rest tells the agent how to use it. */
const firstSentence = (description: string) =>
  /^.*?\.(?= |$)/.exec(description)?.[0] ?? description;

const toolTable = (tools: [name: string, tool: { description: string }][]) => (
  <Facts
    head={["Tool", "What it does"]}
    rows={tools.map(([name, tool]) => ({
      key: name,
      cells: [<code key="name">{name}</code>, firstSentence(tool.description)],
    }))}
  />
);

const accountTools = (canChange: boolean) =>
  toolTable(Object.entries(AGENT_TOOLS).filter(([, tool]) => tool.canChange === canChange));

export default function AgentToolsPage() {
  return (
    <DocPage
      href="/docs/agents/tools"
      intro={
        <p>
          You do not have to know these. Ask in your own words, and the agent picks the right tool.
        </p>
      }
      sections={{
        changes: (
          <>
            <p>
              Each of these shows you in Sealary what will happen, and does nothing until you
              approve it. While <b>Read only</b> is on, Sealary refuses them all without asking you.
            </p>
            <p>
              After you refuse three changes in a row, no new one opens for 10 minutes, so an agent
              cannot ask you again and again until you give in.
            </p>
            {accountTools(true)}
          </>
        ),
        reads: (
          <>
            <p>
              These only read. Names, addresses and private amounts stay hidden unless you turned on{" "}
              <b>Show names and amounts</b>.
            </p>
            {accountTools(false)}
            <p>
              One more tool, <code>wait_for_action</code>, lets the agent wait for something that
              takes longer, such as a large payroll run.
            </p>
          </>
        ),
        budget: (
          <>
            <p>
              An agent with a budget has only these, and <code>wait_for_action</code>.
            </p>
            {toolTable(Object.entries(BUDGET_TOOLS))}
          </>
        ),
      }}
    />
  );
}
