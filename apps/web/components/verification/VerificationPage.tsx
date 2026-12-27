import { PageHeader } from "@/components/shell/PageHeader";
import { ProvePayment } from "./ProvePayment";

export function VerificationPage() {
  return (
    <div className="page stagger">
      <PageHeader
        title="Verification"
        section="verification"
        lede="Prove one payment to a landlord or a bank. They see who paid you and your address, and no other payment."
      />
      <ProvePayment />
    </div>
  );
}
