import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers/proof");

export default function SdkProofPage() {
  return (
    <DocPage
      href="/docs/developers/proof"
      intro={
        <Callout>
          This code continues the program from the <Link href="/docs/developers">Quickstart</Link>.
          Add the parts from <Link href="/docs/developers/spend">Spend a salary</Link> and{" "}
          <Link href="/docs/developers/ledger">Share a ledger</Link> first, because it uses them.
        </Callout>
      }
      sections={{
        code: (
          <>
            <p>
              The bank makes a request, the employee answers with a proof, and the bank checks it.
              Both the request and the proof are plain JSON, so you can send them in any way.
            </p>
            <CodeBlock title="payroll.ts" language="ts">
              {SDK_SAMPLES.proof}
            </CodeBlock>
          </>
        ),
      }}
    />
  );
}
