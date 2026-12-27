"use client";

import { createContext, useContext, useState } from "react";
import { usePathname } from "next/navigation";
import type { AccountSecrets } from "@sealary/sdk";
import type { Signer } from "stellar-confidential-token-sdk";
import { sideOf } from "@/lib/nav";
import { ensureCompanyAccount, ensureJoined } from "@/lib/stellar/ensure-account";
import { linkConsentKey, useSession } from "@/lib/stellar/session";
import { useAction } from "@/lib/stellar/use-action";
import { writeStored } from "@/lib/use-stored";
import { WalletDialog } from "./WalletDialog";

type StartOptions = { payer?: "relayer" | "wallet"; isLinkAccepted?: boolean };

/** The one sign-in in progress, shared by every button that starts it so they all show the same step and error. */
type SignIn = {
  /** Asks the wallet to sign unless it has already, then sets up what is missing: a company's account, or the payment code
  that lets an employee read and add their salaries. `payer` pays the network fee of the latter. `isLinkAccepted` means
  that the person agreed to show that a wallet with salaries of its own belongs to a company's account. */
  start(options?: StartOptions): void;
  step: string | null;
  error: string | null;
};

const PromptContext = createContext<{ open: () => void; signIn: SignIn } | null>(null);

/** The pop-up that connects a wallet, and the sign-in that comes after it. */
export function AccountPrompt({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const { address, status } = session;
  const side = sideOf(usePathname());
  const unlocking = useAction();
  const settingUp = useAction(session.refresh);
  /** The wallet the last sign-in was for: its progress and error say nothing about a wallet connected after it. */
  const [signingIn, setSigningIn] = useState<string | null>(null);
  const isCurrent = signingIn !== null && signingIn === address;

  const [open, setOpen] = useState(false);
  /** The pop-up stays in the page until it has finished closing. */
  const [isShown, setIsShown] = useState(false);
  /** Adjusted while rendering, as React recommends for state that follows another value. */
  if (open && status !== "disconnected") setOpen(false);
  if (open && !isShown) setIsShown(true);
  if (signingIn && !address) setSigningIn(null);

  /** Creates a company's account, which its wallet pays for. A wallet that also gets salaries waits for the owner's word. */
  const setUpCompany = async (
    signer: Signer,
    keys: AccountSecrets,
    isLinkAccepted: boolean,
    progress: (step: string) => void,
  ) => {
    const { client, readJoined } = session;
    if (!isLinkAccepted && localStorage.getItem(linkConsentKey(keys)) === null) {
      progress("Looking for your account");
      if (await client.isRegistered(keys.address)) return;
      if ((await readJoined()).codes[keys.owner]) return;
    }
    writeStored(linkConsentKey(keys), "accepted");
    await ensureCompanyAccount(client, signer, keys, progress);
  };

  const start = async ({ payer = "relayer", isLinkAccepted = false }: StartOptions) => {
    setSigningIn(address);
    settingUp.clearError();
    let { secrets } = session;
    if (!secrets)
      await unlocking.run(async (progress) => {
        progress("Check your wallet");
        secrets = await session.unlock(() => progress("Making your keys"));
      });
    const { signer } = session;
    const keys = secrets;
    if (!keys || !signer || side === "accountant") return;
    await settingUp.run((progress) =>
      side === "employee"
        ? ensureJoined(session, keys, payer === "wallet" ? signer : payer, progress)
        : setUpCompany(signer, keys, isLinkAccepted, progress),
    );
  };

  const signIn: SignIn = {
    start: (options = {}) => void start(options),
    step: isCurrent ? (unlocking.step ?? settingUp.step) : null,
    error: isCurrent ? (unlocking.error ?? settingUp.error) : null,
  };

  return (
    <PromptContext value={{ open: () => setOpen(true), signIn }}>
      {children}
      {isShown && (
        <WalletDialog
          open={open}
          onClose={() => setOpen(false)}
          onClosed={() => setIsShown(false)}
        />
      )}
    </PromptContext>
  );
}

function usePromptContext() {
  const context = useContext(PromptContext);
  if (!context) throw new Error("Account prompt hooks must be used inside AccountPrompt.");
  return context;
}

/** Opens the pop-up with the wallet list. */
export function useAccountPrompt(): () => void {
  return usePromptContext().open;
}

export function useSignIn(): SignIn {
  return usePromptContext().signIn;
}
