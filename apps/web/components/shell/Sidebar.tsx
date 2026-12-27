"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Key, SealCheck, SignOut, UserPlus, Wallet } from "@phosphor-icons/react/ssr";
import { useAccountPrompt, useSignIn } from "@/components/session/AccountPrompt";
import { readiness, type Readiness } from "@/components/session/readiness";
import { ActionButton } from "@/components/ui/ActionButton";
import { Icon } from "@/components/ui/Icon";
import { navGroups, sideLabel, sideOf, type Side } from "@/lib/nav";
import { shortAddress } from "@/lib/format";
import { useSession } from "@/lib/stellar/session";
import { SealMark } from "./SealMark";
import styles from "./Sidebar.module.css";

type NextStep = { label: string; icon: PhosphorIcon };

/** The account card's button for each stage that waits on the person; none once they can use Sealary. */
const nextSteps = (side: Side): Partial<Record<Readiness, NextStep>> => ({
  disconnected: { label: "Connect wallet", icon: Wallet },
  locked: { label: "Sign in", icon: Key },
  missing:
    side === "employee"
      ? { label: "Set up", icon: SealCheck }
      : { label: "Create account", icon: UserPlus },
});

export function Sidebar() {
  const pathname = usePathname();
  const side = sideOf(pathname);
  const session = useSession();
  const { address, wallet, disconnect } = session;
  const openPrompt = useAccountPrompt();
  const signIn = useSignIn();
  const stage = readiness(session, side);
  const next = nextSteps(side)[stage];
  return (
    <nav className={styles.sidebar} aria-label="Main">
      <Link href="/" className={styles.workspace}>
        <span className={styles.tile}>
          <SealMark className={styles.mark} />
        </span>
        <span className={styles.workspaceText}>
          <b>Sealary</b>
          <span>{sideLabel[side]}</span>
        </span>
      </Link>
      <div className={styles.groups}>
        {navGroups[side].map((group) => (
          <div key={group.label} className={styles.group}>
            <div className={styles.groupLabel}>{group.label}</div>
            {group.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={styles.link}
                aria-current={pathname === item.href ? "page" : undefined}
              >
                <Icon icon={item.icon} size={18} />
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.foot}>
        <div className={styles.account}>
          <div className={styles.accountRow}>
            <span className={styles.status} data-on={Boolean(address)} />
            <span className={styles.accountText}>
              <b>{address ? (wallet?.name ?? "Wallet") : "Not connected"}</b>
              <span className="num">{address ? shortAddress(address) : "Stellar testnet"}</span>
            </span>
            {address && (
              <button
                type="button"
                className="btn btn-quiet btn-icon btn-sm"
                aria-label="Disconnect wallet"
                title="Disconnect wallet"
                onClick={() => void disconnect()}
              >
                <Icon icon={SignOut} size={16} />
              </button>
            )}
          </div>
          {next && (
            <ActionButton
              className={`btn btn-shine ${styles.connect}`}
              step={signIn.step}
              icon={next.icon}
              onClick={stage === "disconnected" ? openPrompt : () => signIn.start()}
            >
              {next.label}
            </ActionButton>
          )}
        </div>
      </div>
    </nav>
  );
}
