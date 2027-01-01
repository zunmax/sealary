"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Browsers, CheckCircle, Plugs, PlugsConnected, Warning } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { CodeBox } from "@/components/ui/CodeBox";
import { Icon } from "@/components/ui/Icon";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { Tabs } from "@/components/ui/Tabs";
import type { LinkState } from "@/lib/agent/connection";
import { sideOf, type Side } from "@/lib/nav";
import { MCP_HOSTED, MCP_URL } from "@/lib/stellar/config";
import { useAction } from "@/lib/stellar/use-action";
import { useAgent } from "./AgentProvider";
import { clientsFor } from "./clients";
import styles from "./ConnectCard.module.css";

/** What the chip and the status line say. */
type Status = { chip: string; tone: "good" | "bad" | "plain"; icon: PhosphorIcon; text: string };

const STATES: Record<LinkState, Status> = {
  connecting: {
    chip: "Connecting",
    tone: "plain",
    icon: Plugs,
    text: "Connecting to the agent service",
  },
  ready: {
    chip: "Connected",
    tone: "good",
    icon: CheckCircle,
    text: "Agent service is running. Ready for your agent.",
  },
  elsewhere: {
    chip: "Open in another tab",
    tone: "plain",
    icon: Browsers,
    text: "Open in another tab. That tab answers your agent.",
  },
  unreachable: {
    chip: "Not connected",
    tone: "bad",
    icon: Warning,
    text: MCP_HOSTED
      ? "Agent service does not answer. Check your internet."
      : "Agent service is not running. Run npm start.",
  },
};

/** A first thing to ask an agent for, which works with the settings that a new connection has. */
const EXAMPLES: Record<Side, string> = {
  employer: "Pay all salaries with Sealary",
  employee: "Add my salary with Sealary",
  accountant: "What is my access code in Sealary?",
};

/** Connects Claude and Codex to this tab: the key they need, where to put it, and whether the tab can be reached. */
export function ConnectCard() {
  const side = sideOf(usePathname());
  const { settings, link } = useAgent();
  const { isOn, connection, isEncrypted } = settings;
  const clients = clientsFor(isEncrypted);
  const [chosen, setChosen] = useState<string | null>(null);
  const client = clients.find(({ name }) => name === chosen) ?? clients[0];
  const action = useAction();
  const state = STATES[link];

  const connect = () =>
    void action.run(async (progress) => {
      progress("Making a key");
      await settings.connect();
    });

  return (
    <div className="card">
      <div className="card-strip">
        <span>Connect Claude or Codex</span>
        {isOn && (
          <span className={state.tone === "good" ? "chip chip-good" : "chip chip-plain"}>
            {state.chip}
          </span>
        )}
      </div>
      <div className={`card-well ${styles.well}`}>
        {action.error && <ProblemBanner text={action.error} />}
        {!MCP_URL || !isOn ? (
          <div className={`empty ${styles.off}`}>
            <Icon icon={PlugsConnected} size={28} />
            <span>
              {MCP_URL ? "No agent connected yet" : "This copy of Sealary has no agent service"}
            </span>
            {MCP_URL && (
              <ActionButton className="btn btn-primary" step={action.step} onClick={connect}>
                Connect an agent
              </ActionButton>
            )}
          </div>
        ) : (
          <>
            <div className={styles.top}>
              <div className={styles.status} data-tone={state.tone} role="status">
                <Icon icon={state.icon} size={18} />
                <span key={link} className="swap">
                  {state.text}
                </span>
              </div>
              <button type="button" className="btn" onClick={settings.turnOff}>
                Turn off
              </button>
              <ActionButton className="btn" step={action.step} onClick={connect}>
                New key
              </ActionButton>
            </div>
            <Tabs
              label="Agent"
              options={clients.map(({ name }) => name)}
              value={client.name}
              onChange={setChosen}
            />
            <ol className={styles.steps}>
              {client.steps.map(({ text, copy, value }) => (
                <li key={copy}>
                  <p>{text}</p>
                  <CodeBox
                    shown={value("•".repeat(12))}
                    text={connection && value(connection.agentKey)}
                    label={copy}
                  />
                </li>
              ))}
              <li>
                <p>
                  Keep this tab open and stay signed in. Start a new chat in {client.name} and ask,
                  for example, “{EXAMPLES[side]}”.
                </p>
              </li>
              {/** An accountant's example only reads, so nothing appears to approve. */}
              {side !== "accountant" && (
                <li>
                  <p>Approve the change here when it appears.</p>
                </li>
              )}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
