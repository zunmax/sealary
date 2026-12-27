import { AccountGate } from "@/components/session/AccountGate";
import { AgentAccessCard } from "./AgentAccessCard";
import { ConnectCard } from "./ConnectCard";

/** Agents that work through this open tab, where each change waits for an approval. */
export function ConnectedAgents() {
  return (
    <AccountGate>
      <section className="grid">
        <div className="span-8">
          <ConnectCard />
        </div>
        <div className="span-4">
          <AgentAccessCard />
        </div>
      </section>
    </AccountGate>
  );
}
