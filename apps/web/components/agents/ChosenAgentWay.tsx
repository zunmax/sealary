"use client";

import { useUrlChoice } from "@/lib/use-url-choice";
import { AGENT_WAYS, AgentWays } from "./AgentWays";

/** The way that the page's address names. */
export function ChosenAgentWay() {
  const [way, setWay] = useUrlChoice("way", AGENT_WAYS);
  return <AgentWays way={way} onChange={setWay} />;
}
