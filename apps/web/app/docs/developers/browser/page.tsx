import { DocPage } from "@/components/docs/DocPage";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { docMetadata } from "@/lib/docs/pages";
import { SDK_SAMPLES } from "@/lib/docs/sdk-samples";

export const metadata = docMetadata("/docs/developers/browser");

const HEADERS = `Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp`;

export default function BrowserPage() {
  return (
    <DocPage
      href="/docs/developers/browser"
      sections={{
        proofs: (
          <>
            <p>
              The proving library starts a worker from a file beside its own. Serve it from your
              public folder, and tell the SDK where it is before you make the first proof.
            </p>
            <CodeBlock title="prover.ts" language="ts">
              {SDK_SAMPLES.browser}
            </CodeBlock>
          </>
        ),
        headers: (
          <>
            <p>
              Browsers let a proof use several threads only on cross-origin isolated pages. Send
              these headers with every page. Without them, proofs take longer.
            </p>
            <CodeBlock title="HTTP headers" language="text">
              {HEADERS}
            </CodeBlock>
          </>
        ),
        wallet: (
          <>
            <p>
              In a browser, the visitor&apos;s wallet signs instead of a <code>Keypair</code>. The
              SDK asks for two things:
            </p>
            <ul>
              <li>
                <code>unlockAccount</code> takes a function that signs a message and returns the 64
                bytes of the signature.
              </li>
              <li>
                A signer is an object with <code>publicKey</code>, the address of the wallet, and{" "}
                <code>sign</code>, which signs a transaction given as base64 XDR and returns it the
                same way.
              </li>
            </ul>
            <p>Most Stellar wallets offer both, for example through Stellar Wallets Kit.</p>
          </>
        ),
      }}
    />
  );
}
