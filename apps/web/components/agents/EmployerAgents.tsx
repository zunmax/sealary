"use client";

import { Suspense } from "react";
import { AGENT_WAYS, AgentWays } from "./AgentWays";
import { ChosenAgentWay } from "./ChosenAgentWay";

/** The two ways an employer lets an agent act: alone within a budget, or on anything with an approval in this tab. The
address says which one is open, and the page's static HTML, made without an address, shows the first. */
export function EmployerAgents() {
  return (
    <Suspense fallback={<AgentWays way={AGENT_WAYS[0]} />}>
      <ChosenAgentWay />
    </Suspense>
  );
}
