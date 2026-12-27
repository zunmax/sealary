"use client";

import { useEffect, useState } from "react";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { shortAddress } from "@/lib/format";
import { readSharedLedger, type SharedLedger } from "@/lib/shared-ledger";
import { explain } from "@/lib/stellar/errors";
import { useSecrets, useSession } from "@/lib/stellar/session";
import { AccessCard } from "./AccessCard";
import { LedgerCard } from "./LedgerCard";

/** `n` changes on every "View shared ledger", so asking again for the same owner reads again. */
type SharedRequest = { owner: string; n: number };
type SharedRead = SharedLedger & { request: SharedRequest; error: string | null };

/** The accountant's page: their access code, and the ledger of an account that shared it with them. */
export function SharedLedgersView() {
  const { history } = useSession();
  const secrets = useSecrets();
  const [request, setRequest] = useState<SharedRequest | null>(null);
  const [read, setRead] = useState<SharedRead | null>(null);

  useEffect(() => {
    if (!request) return;
    let isLive = true;
    readSharedLedger({ history, secrets }, request.owner).then(
      (ledger) => isLive && setRead({ ...ledger, request, error: null }),
      (e) => isLive && setRead({ request, rows: [], names: {}, title: null, error: explain(e) }),
    );
    return () => {
      isLive = false;
    };
  }, [history, request, secrets]);

  /** A read made for an earlier request is never shown for the current one. */
  const shared = request && read && read.request === request ? read : null;
  const isOpening = !!request && !shared;
  const open = (owner: string) => setRequest((prev) => ({ owner, n: (prev?.n ?? 0) + 1 }));
  const again = () => request && open(request.owner);

  let emptyText = "No ledger open yet";
  if (shared?.error) emptyText = "The ledger could not be read";
  else if (request) emptyText = "No payments yet";

  return (
    <section className="grid">
      <div className="span-8">
        <LedgerCard
          title={
            request ? `Ledger of ${shared?.title ?? shortAddress(request.owner)}` : "Shared ledger"
          }
          rows={shared?.rows ?? []}
          names={shared?.names ?? {}}
          isLoading={isOpening}
          emptyText={emptyText}
          problem={
            shared?.error && <ProblemBanner text={shared.error} onRetry={async () => again()} />
          }
        />
      </div>
      <div className="span-4 stacked-first">
        <AccessCard onOpen={open} isOpening={isOpening} />
      </div>
    </section>
  );
}
