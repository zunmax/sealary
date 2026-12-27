import type { Metadata } from "next";
import { AgentsPage } from "@/components/agents/AgentsPage";

export const metadata: Metadata = { title: "AI agents" };

export default function AccountantAgentsPage() {
  return <AgentsPage />;
}
