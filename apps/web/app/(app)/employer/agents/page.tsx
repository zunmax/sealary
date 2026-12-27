import type { Metadata } from "next";
import { EmployerAgents } from "@/components/agents/EmployerAgents";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "AI agents" };

export default function EmployerAgentsPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="AI agents"
        section="agents"
        lede="Give Claude or Codex a budget to pay from by itself, or approve each change it makes."
      />
      <EmployerAgents />
    </div>
  );
}
