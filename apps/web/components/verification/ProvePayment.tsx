"use client";

import Link from "next/link";
import { AccountGate } from "@/components/session/AccountGate";
import { ProofForm } from "./ProofForm";
import styles from "./Verification.module.css";

/** The holder's side: answer a verifier's request with a proof of one payment received. */
export function ProvePayment() {
  return (
    <AccountGate>
      <section className="grid">
        <div className="span-8">
          <div className="card">
            <div className="card-strip">Create a payment proof</div>
            <div className="card-well">
              <ProofForm />
            </div>
          </div>
        </div>
        <div className="span-4 stacked-first">
          <div className="card">
            <div className="card-strip">How it works</div>
            <div className="card-well">
              <ol className={styles.steps}>
                <li>
                  Ask them to create a request on the{" "}
                  {/** A new tab, because leaving the app locks the account. */}
                  <Link href="/verify" target="_blank" prefetch={false}>
                    Verify a payment
                  </Link>{" "}
                  page. They need no wallet.
                </li>
                <li>Paste it into Their request, then choose one payment you received.</li>
                <li>
                  Send the proof back. It shows this payment, its amount, who paid it and the
                  address it was paid to.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>
    </AccountGate>
  );
}
