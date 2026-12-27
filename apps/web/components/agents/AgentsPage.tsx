import { PageHeader } from "@/components/shell/PageHeader";
import { ConnectedAgents } from "./ConnectedAgents";

/** The page of an employee and of an accountant; the tools an agent can use follow from the unlocked account. */
export function AgentsPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="AI agents"
        section="agents"
        lede="Let Claude or Codex run Sealary. Nothing changes until you approve it."
      />
      <ConnectedAgents />
    </div>
  );
}
