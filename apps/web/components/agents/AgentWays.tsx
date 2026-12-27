import { CompanyGate } from "@/components/payroll/CompanyGate";
import { Tabs } from "@/components/ui/Tabs";
import { BudgetView } from "./BudgetView";
import { ConnectedAgents } from "./ConnectedAgents";
import styles from "./AgentWays.module.css";

export const AGENT_WAYS = ["With a budget", "With your approval"] as const;
type AgentWay = (typeof AGENT_WAYS)[number];

type AgentWaysProps = { way: AgentWay; onChange?: (way: AgentWay) => void };

/** Both ways stay mounted, so a budget that is being set keeps its progress while the other is shown. */
export function AgentWays({ way, onChange = () => {} }: AgentWaysProps) {
  return (
    <>
      <Tabs label="How the agent works" options={AGENT_WAYS} value={way} onChange={onChange} />
      <div className={styles.way} hidden={way !== "With a budget"}>
        <CompanyGate>
          <BudgetView />
        </CompanyGate>
      </div>
      <div className={styles.way} hidden={way !== "With your approval"}>
        <ConnectedAgents />
      </div>
    </>
  );
}
