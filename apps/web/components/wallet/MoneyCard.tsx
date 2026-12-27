"use client";

import { ArrowDownLeft, Coins, PaperPlaneTilt } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { ListFrame } from "@/components/ui/ListFrame";
import { TokenLogo } from "@/components/ui/TokenLogo";
import type { Balance } from "@/lib/balances";
import { formatStroops, wholeCents } from "@/lib/format";
import { AddressPill } from "./AddressPill";
import { WalletChips } from "./WalletChips";
import styles from "./MoneyCard.module.css";

const ACTIONS = [
  { id: "send", label: "Send", icon: PaperPlaneTilt },
  { id: "receive", label: "Receive", icon: ArrowDownLeft },
] as const;

/** The forms that the card opens beside it on every wallet page. */
export type MoneyForm = (typeof ACTIONS)[number]["id"] | "post-quantum";

export type MoneyRow = Pick<Balance, "token" | "name"> & {
  /** What it is for, or who can see it. */
  note: string;
  /** In stroops; `null` until read. */
  amount: bigint | null;
  action?: React.ReactNode;
};

type MoneyCardProps = {
  rows: MoneyRow[];
  address: React.ComponentProps<typeof AddressPill>;
  canSend: boolean;
  /** An employee has no account before their first salary, and `address` is then that of their public wallet. */
  hasAccount: boolean;
  /** The form that is open beside the card, which can also be one of the page's own. */
  opened: string;
  onToggle: (form: MoneyForm) => void;
};

/** Everything a person or a company has, by token and by where it is, with the address of their account below. */
export function MoneyCard({
  rows,
  address,
  canSend,
  hasAccount,
  opened,
  onToggle,
}: MoneyCardProps) {
  return (
    <div className="card">
      <div className="card-strip">
        <span>Your money</span>
        <span className={styles.actions}>
          {ACTIONS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              className="btn btn-sm"
              aria-expanded={opened === id}
              disabled={id === "send" && opened !== id && !canSend}
              onClick={() => onToggle(id)}
            >
              <Icon icon={icon} size={16} />
              {label}
            </button>
          ))}
        </span>
      </div>
      <div className="card-well">
        <ListFrame
          rows={6.5}
          rowHeight={68}
          count={rows.length}
          emptyIcon={Coins}
          emptyText="No money yet"
          label="Your money"
        >
          {rows.map(({ token, name, note, amount, action }) => (
            <li key={name} className={styles.row}>
              <TokenLogo token={token} size={36} />
              <span className={styles.name}>
                <b>{name}</b>
                <span>{note}</span>
              </span>
              <span className={styles.end}>
                <b className="num">{amount === null ? "…" : formatStroops(wholeCents(amount))}</b>
                {action}
              </span>
            </li>
          ))}
        </ListFrame>
        <div className={styles.foot}>
          <AddressPill {...address} />
          {hasAccount && (
            <WalletChips
              isSecurityOpen={opened === "post-quantum"}
              onToggleSecurity={() => onToggle("post-quantum")}
            />
          )}
        </div>
      </div>
    </div>
  );
}
