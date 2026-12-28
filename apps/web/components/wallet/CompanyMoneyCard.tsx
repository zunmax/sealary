"use client";

import { Plus } from "@phosphor-icons/react/ssr";
import { ActionButton } from "@/components/ui/ActionButton";
import { hasMoney, type Balance } from "@/lib/balances";
import { formatStroops } from "@/lib/format";
import { payrollCost } from "@/lib/payroll-run";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import type { WalletMoves } from "@/lib/stellar/use-wallet-moves";
import { mergeIncoming } from "@/lib/wallet-actions";
import { MoneyCard, type MoneyForm, type MoneyRow } from "./MoneyCard";

type CompanyMoneyCardProps = {
  /** From `companyMoney`. */
  money: Balance[];
  moves: WalletMoves;
  /** The form that is open beside the card. */
  opened: string;
  onToggle: (form: MoneyForm) => void;
};

const PUBLIC_NOTES: Partial<Record<Balance["id"], string>> = {
  wallet_usdc: "Convert it to pay salaries",
  wallet_xlm: "Buys test USDC, and pays for gas",
  account_usdc: "Converted back, ready to send",
  account_xlm: "Ready to send",
};

/** Everything a company has, with how far its cUSDC goes and what a payroll run holds. */
export function CompanyMoneyCard({ money, moves, opened, onToggle }: CompanyMoneyCardProps) {
  const session = useReadySession();
  const company = useCompany();
  const { state, accountId } = session;
  const { openRun, openPayees, escrow } = company;
  const { adding, isMoving } = moves;
  const arrived = state?.receiving.v ?? 0n;

  const salaryNote = (spendable: bigint | null): string => {
    if (spendable === null || company.roster.length === 0) return "Pays salaries, only you see it";
    const cost = payrollCost(company);
    if (spendable < cost)
      return `${formatStroops(cost - spendable)} cUSDC short for the next payday`;
    const paydays = Number(spendable / cost);
    return `Enough for ${paydays.toLocaleString("en-US")} ${paydays === 1 ? "payday" : "paydays"}`;
  };

  const rows = money.flatMap(({ id, token, name, available }): MoneyRow[] => {
    const row = { token, name, amount: available };
    if (id !== "private_usdc") return [{ ...row, note: PUBLIC_NOTES[id] ?? "" }];
    const privateRows: MoneyRow[] = [{ ...row, note: salaryNote(available) }];
    if (arrived > 0n || adding.isBusy)
      privateRows.push({
        token,
        name: "cUSDC, just arrived",
        note: "Add it to pay with it",
        amount: arrived,
        action: (
          <ActionButton
            className="btn btn-sm"
            icon={Plus}
            step={adding.step}
            isDone={adding.isDone}
            doneText="Added"
            disabled={isMoving}
            onClick={() => void adding.run((progress) => mergeIncoming(session, progress))}
          >
            Add it
          </ActionButton>
        ),
      });
    if (openRun)
      privateRows.push({
        token,
        name: "cUSDC, payroll run",
        note: `${openPayees.filter(({ isPaid }) => !isPaid).length} of ${openPayees.length} still unpaid`,
        amount: escrow,
      });
    return privateRows;
  });

  return (
    <MoneyCard
      rows={rows}
      address={{ label: "private address", value: accountId }}
      canSend={money.some(hasMoney)}
      hasAccount
      opened={opened}
      onToggle={onToggle}
    />
  );
}
