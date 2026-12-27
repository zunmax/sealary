import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { PublicShell } from "@/components/shell/PublicShell";
import { CheckProof } from "@/components/verification/CheckProof";

const LEDE =
  "Check that someone was paid, and how much, without seeing anything else in their wallet.";

export const metadata: Metadata = { title: "Verify a payment", description: LEDE };

/** For a landlord, a bank or anyone else checking one payment. */
export default function VerifyPage() {
  return (
    <PublicShell width="app">
      <PageHeader title="Verify a payment" section="verification" lede={LEDE} />
      <CheckProof />
    </PublicShell>
  );
}
