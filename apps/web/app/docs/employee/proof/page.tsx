import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import buildProof from "@/components/docs/shots/build-proof.webp";
import verifyResult from "@/components/docs/shots/verify-result.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/employee/proof");

export default function ProofPage() {
  return (
    <DocPage
      href="/docs/employee/proof"
      sections={{
        when: (
          <p>
            A landlord or a bank may ask what you earn. With a payment proof you show them one
            salary. They check it against Stellar themselves, so they do not have to trust a
            screenshot, and they learn nothing about your other payments or your balance.
          </p>
        ),
        steps: (
          <>
            <Steps>
              <Step title="They create a request">
                <p>
                  The landlord or bank opens <Link href="/verify">Verify a payment</Link> and
                  selects <b>Create a request</b>. They need no wallet. They copy the request and
                  send it to you.
                </p>
              </Step>
              <Step title="You build the proof">
                <p>
                  Open <b>Verification</b>, paste the request, choose the payment and select{" "}
                  <b>Build proof</b>. For a salary, your wallet asks you to sign it. Copy the proof
                  and send it back.
                </p>
                <p>
                  Both pages show a check number for the request. Compare the two in a call first,
                  because whoever swapped the request would get your proof.
                </p>
                <Shot
                  image={buildProof}
                  alt="The Verification page with a request, a chosen payment and the finished proof"
                />
              </Step>
              <Step title="They check it">
                <p>
                  They paste the proof on the same page and select <b>Check proof</b>. They see the
                  amount, the two addresses and the time.
                </p>
                <Shot
                  image={verifyResult}
                  alt="The Verify a payment page after checking a proof of 25 cUSDC"
                />
              </Step>
            </Steps>
            <Callout>
              A proof answers only the request it was made for. Nobody can reuse it to convince
              someone else.
            </Callout>
          </>
        ),
      }}
    />
  );
}
