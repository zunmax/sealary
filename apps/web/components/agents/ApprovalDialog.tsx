"use client";

import { Dialog } from "@/components/ui/Dialog";
import type { useApprovals } from "@/lib/agent/use-approvals";
import { ApprovalCard } from "./ApprovalCard";

const TITLE_ID = "approval-title";

/** Shows the change an agent asked for, and runs nothing until the owner approves it. */
export function ApprovalDialog({ approvals }: { approvals: ReturnType<typeof useApprovals> }) {
  const { approval, open, answer, close, clear } = approvals;
  if (!approval) return null;
  return (
    <Dialog open={open} size="medium" labelledBy={TITLE_ID} onClose={close} onClosed={clear}>
      <ApprovalCard
        key={approval.id}
        approval={approval}
        titleId={TITLE_ID}
        onAnswer={answer}
        onClose={close}
      />
    </Dialog>
  );
}
