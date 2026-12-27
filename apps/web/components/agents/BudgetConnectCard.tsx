"use client";

import { useState } from "react";
import { PlugsConnected } from "@phosphor-icons/react/ssr";
import { CodeBox } from "@/components/ui/CodeBox";
import { Icon } from "@/components/ui/Icon";
import { Tabs } from "@/components/ui/Tabs";
import { BUDGET_CLIENTS } from "./clients";
import styles from "./ConnectCard.module.css";

/** How Claude Code or Codex gets the key of the budget; `agentKey` is `null` while there is no budget to spend. */
export function BudgetConnectCard({ agentKey }: { agentKey: string | null }) {
  const [chosen, setChosen] = useState(BUDGET_CLIENTS[0].name);
  const client = BUDGET_CLIENTS.find(({ name }) => name === chosen) ?? BUDGET_CLIENTS[0];
  return (
    <div className="card">
      <div className="card-strip">Connect the agent</div>
      <div className={`card-well ${styles.well}`}>
        {agentKey === null ? (
          <div className={`empty ${styles.off}`}>
            <Icon icon={PlugsConnected} size={28} />
            <span>Set a budget first</span>
          </div>
        ) : (
          <>
            <Tabs
              label="Agent"
              options={BUDGET_CLIENTS.map(({ name }) => name)}
              value={chosen}
              onChange={setChosen}
            />
            <ol className={styles.steps}>
              {client.steps.map(({ text, copy, value }) => (
                <li key={copy}>
                  <p>{text}</p>
                  <CodeBox shown={value("•".repeat(12))} text={value(agentKey)} label={copy} />
                </li>
              ))}
            </ol>
            <p className={styles.note}>
              The settings hold the key of this budget. Whoever has it can spend the budget, so
              treat it like cash.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
