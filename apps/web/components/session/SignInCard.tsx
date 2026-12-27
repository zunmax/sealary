"use client";

import { Key, LinkSimple, SealCheck, UserPlus } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import type { Side } from "@/lib/nav";
import { useSignIn } from "./AccountPrompt";
import { GateCard } from "./GateCard";
import type { Readiness } from "./readiness";

const SIGN_IN_TEXT: Record<Side, string> = {
  employer:
    "Sign a message in your wallet, twice the first time. A new company then approves the XLM for its network fees, so everyone can see which wallet its account belongs to.",
  employee:
    "Sign a message in your wallet, up to three the first time. It is free, moves no money, and opens the salaries that companies pay to this wallet.",
  accountant:
    "Sign a message in your wallet, twice if it is new to Sealary. It is free, and your access keys stay in this browser.",
};

type SignInCardProps = {
  side: Side;
  stage: Extract<Readiness, "locked" | "missing" | "unlinked">;
};

/** The step after connecting a wallet: a signature that makes the keys and, for someone new, the setup after it. */
export function SignInCard({ side, stage }: SignInCardProps) {
  const { start, step, error } = useSignIn();
  const isEmployee = side === "employee";
  const isMissing = stage === "missing";

  if (stage === "unlinked")
    return (
      <GateCard
        title="Use another wallet for your company"
        text="Salaries can be paid to this wallet, and nobody can see that its Sealary account is yours. As a company, your wallet pays for that account, so everyone could then see that they belong together."
        problem={error}
      >
        <ActionButton
          className="btn"
          step={step}
          icon={LinkSimple}
          onClick={() => start({ isLinkAccepted: true })}
        >
          Use this wallet anyway
        </ActionButton>
      </GateCard>
    );

  if (isMissing && step)
    return (
      <GateCard
        title={isEmployee ? "Setting up your pay" : "Creating your account"}
        text={
          isEmployee
            ? "Approve what your wallet asks for. After that, only you can open and add the salaries of this wallet."
            : "Approve the XLM in your wallet. It becomes your company's gas, which pays for the account and for later network fees. This takes about half a minute."
        }
        isBusy
      />
    );

  if (isMissing)
    return isEmployee ? (
      <GateCard
        title="Set up your pay"
        text={
          error
            ? "Try again, or pay the network fee yourself with a little XLM from your wallet. That works even when Sealary's own service is down."
            : "One more message in your wallet lets you open and add your salaries. It is free, moves no money, and you do it only once."
        }
        problem={error}
      >
        <ActionButton
          className="btn btn-primary"
          step={step}
          icon={SealCheck}
          onClick={() => start()}
        >
          Set up
        </ActionButton>
        {error && (
          <button type="button" className="btn" onClick={() => start({ payer: "wallet" })}>
            Pay the fee myself
          </button>
        )}
      </GateCard>
    ) : (
      <GateCard
        title="Create your account"
        text="You are signed in, but your company account is not on Stellar yet. Your wallet asks you to approve about 10 XLM. It becomes your company's gas, and creating the account uses a small part of it."
        problem={error}
      >
        <ActionButton
          className="btn btn-primary"
          step={step}
          icon={UserPlus}
          onClick={() => start()}
        >
          Create account
        </ActionButton>
      </GateCard>
    );
  return (
    <GateCard title="Sign in to Sealary" text={SIGN_IN_TEXT[side]} problem={error}>
      <ActionButton className="btn btn-primary" step={step} icon={Key} onClick={() => start()}>
        Sign in
      </ActionButton>
    </GateCard>
  );
}
