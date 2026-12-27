"use client";

import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { useSession } from "@/lib/stellar/session";

type ReadProblemProps = { error: string | null; onRetry: () => Promise<unknown> };

/** Says at the top of a page inside `AccountGate` that part of it could not be read. The gate has a banner of its own when
the account cannot be read, and while that one shows, a second would only repeat it. */
export function ReadProblem({ error, onRetry }: ReadProblemProps) {
  const { syncError } = useSession();
  return error && !syncError ? <ProblemBanner text={error} onRetry={onRetry} /> : null;
}
