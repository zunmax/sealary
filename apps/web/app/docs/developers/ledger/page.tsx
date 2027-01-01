import { ContinuesQuickstart } from "@/components/docs/ContinuesQuickstart";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers/ledger");

export default function SdkLedgerPage() {
  return (
    <DocPage
      href="/docs/developers/ledger"
      intro={<ContinuesQuickstart />}
      sections={{
        code: (
          <>
            <p>
              The accountant sends an access code, and the company grants access to it. Revoking
              moves the account to a new key, so new entries can no longer be read. Payments of a
              run that is already scheduled are the exception.
            </p>
            <CodeBlock title="payroll.ts" language="ts">
              {SDK_SAMPLES.ledger}
            </CodeBlock>
            <Callout>
              Stellar&apos;s public servers keep events for about 7 days. The older ones come from
              this site&apos;s indexer, which <code>indexerUrl</code> in the <code>history</code> of
              the Quickstart names.
            </Callout>
          </>
        ),
      }}
    />
  );
}
