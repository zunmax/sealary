import { ChatCircleDots, Eye, HandPalm, Key } from "@phosphor-icons/react/ssr";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Facts } from "@/components/docs/Facts";
import { PageCards } from "@/components/docs/PageCards";
import { Shot } from "@/components/docs/Shot";
import agentAccess from "@/components/docs/shots/agent-access.webp";
import { Icon } from "@/components/ui/Icon";
import { docMetadata } from "@/lib/docs/pages";
import { MCP_HOSTED } from "@/lib/stellar/config";

export const metadata = docMetadata("/docs/agents");

const named = (icon: typeof Key, text: string) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
    <Icon icon={icon} size={18} />
    {text}
  </span>
);

export default function AgentsPage() {
  return (
    <DocPage
      href="/docs/agents"
      intro={
        <p>
          You can use Sealary by talking to <b>Claude</b> or <b>Codex</b>: add employees, pay them,
          schedule a payday, convert USDC or ask what you paid last month.
        </p>
      }
      sections={{
        ways: (
          <Facts
            head={["", "With a budget", "With your approval"]}
            rows={[
              {
                key: "can",
                cells: [
                  "What it can do",
                  "Pay the people you chose, up to your amount and your last day",
                  "Most of what you can do in Sealary. Agent budgets, salary links and taking back unclaimed salaries stay in the page.",
                ],
              },
              {
                key: "approve",
                cells: ["Who approves", "You, once, when you set the budget", "You, every change"],
              },
              {
                key: "open",
                cells: ["Sealary has to be open", "No", "Yes, in one tab where you are signed in"],
              },
              {
                key: "who",
                cells: ["Who can use it", "Companies", "Companies, employees and accountants"],
              },
              {
                key: "agents",
                cells: [
                  "Works with",
                  "Claude Code, Codex",
                  `Claude Code, Codex, and Claude on the web${MCP_HOSTED ? "" : " when Sealary is hosted"}`,
                ],
              },
            ]}
          />
        ),
        how: (
          <>
            <p>
              The agent sends its requests to your open Sealary tab. The tab holds your keys and
              does the work.
            </p>
            <Facts
              head={["What", "Who does it"]}
              rows={[
                {
                  key: "ask",
                  cells: [
                    named(ChatCircleDots, "Understand what you want"),
                    "The agent. It picks one of Sealary's tools for it.",
                  ],
                },
                {
                  key: "approve",
                  cells: [
                    named(HandPalm, "Approve a change"),
                    "You, in Sealary. Nothing is paid or changed before that.",
                  ],
                },
                {
                  key: "sign",
                  cells: [
                    named(Key, "Sign and send it"),
                    "Your Sealary tab. The agent never gets your keys.",
                  ],
                },
                {
                  key: "read",
                  cells: [
                    named(Eye, "Read the account"),
                    "The agent can do this at any time while the tab is open and you are signed in.",
                  ],
                },
              ]}
            />
            <p>
              The agent can do only what the person who connected it can do in Sealary. Turn on{" "}
              <b>Read only</b> if it should answer questions and never ask for a change. This does
              not stop an agent with a budget, which pays without the tab.
            </p>
          </>
        ),
        see: (
          <>
            <p>
              An agent that works with your approval gets references such as <code>@p-3fa92b</code>{" "}
              instead of names and addresses, and private amounts stay hidden. It does see
              Sealary&apos;s fee for what it did.
            </p>
            <p>
              Turn on <b>Show names and amounts</b> if you want to ask questions about them, or let
              the agent check a payment proof. An agent with a budget always sees the names, roles
              and salaries of the people it can pay.
            </p>
            <Shot
              image={agentAccess}
              alt="The card What agents can do, with the switches Read only, Show names and amounts and Encrypt agent messages"
            />
            <Callout>
              When <b>Show names and amounts</b> is on, the company behind the AI model gets them
              too. What you type to the agent yourself is never hidden from it.
            </Callout>
          </>
        ),
        next: <PageCards pages={["/docs/agents/budget", "/docs/agents/connect"]} />,
      }}
    />
  );
}
