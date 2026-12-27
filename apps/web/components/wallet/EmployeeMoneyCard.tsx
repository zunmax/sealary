"use client";

import { ActionButton } from "@/components/ui/ActionButton";
import { totalOf } from "@/lib/salary-view";
import { useReadySession } from "@/lib/stellar/session";
import type { Salaries } from "@/lib/stellar/use-salaries";
import type { WalletMoves } from "@/lib/stellar/use-wallet-moves";
import {
  TEST_PURCHASE,
  addSalaries,
  buyTestUsdc,
  canMerge,
  mergeIncoming,
} from "@/lib/wallet-actions";
import { MoneyCard, type MoneyForm, type MoneyRow } from "./MoneyCard";

/** The forms that the rows and buttons of the card open beside it. */
export type EmployeeForm = MoneyForm | "salaries" | "gas" | "bridge";

type EmployeeMoneyCardProps = {
  salaries: Salaries;
  /** Whether the person picks which of the waiting salaries to add. */
  hasChoice: boolean;
  moves: WalletMoves;
  canSend: boolean;
  /** The form that is open beside the card. */
  opened: string;
  onToggle: (form: EmployeeForm) => void;
};

/** Everything an employee has: the salaries that wait, their Sealary account with its gas, and their connected wallet. */
export function EmployeeMoneyCard({
  salaries: { salaries, waiting },
  hasChoice,
  moves,
  canSend,
  opened,
  onToggle,
}: EmployeeMoneyCardProps) {
  const session = useReadySession();
  const { state, feeBalance, accountBalances, balances, account, accountId, address } = session;
  const { adding, buying, isMoving } = moves;
  const arrived = state?.receiving.v ?? 0n;
  const hasNoSalary = !account && salaries !== null && waiting.length === 0;

  /** `name` says what the button is for, because its label alone does not. */
  const opener = (form: EmployeeForm, label: string, name: string) => (
    <button
      type="button"
      className="btn btn-sm"
      aria-label={name}
      aria-expanded={opened === form}
      onClick={() => onToggle(form)}
    >
      {label}
    </button>
  );
  const adder = (add: Parameters<typeof adding.run>[0]) => (
    <ActionButton
      className="btn btn-sm"
      step={adding.step}
      isDone={adding.isDone}
      doneText="Added"
      disabled={isMoving}
      onClick={() => void adding.run(add)}
    >
      Add it
    </ActionButton>
  );

  const rows: MoneyRow[] = [];
  if (waiting.length > 0)
    rows.push({
      token: "cUSDC",
      name: "cUSDC, waiting salary",
      note: "Free to add, then you can use it",
      amount: totalOf(waiting),
      action: hasChoice
        ? opener("salaries", "Choose", "Choose which salaries to add")
        : adder((progress) => addSalaries(session, waiting, "relayer", progress)),
    });
  rows.push({
    token: "cUSDC",
    name: "cUSDC",
    note: hasNoSalary ? "No salary yet" : "Your private money, hidden on Stellar",
    amount: state?.spendable.v ?? null,
  });
  if (arrived > 0n) {
    const isAddable = canMerge(session, "employee");
    rows.push({
      token: "cUSDC",
      name: "cUSDC, just arrived",
      note: isAddable
        ? "Adding it uses a little of your gas"
        : "The relayer adds it with your next payment",
      amount: arrived,
      action: isAddable ? adder((progress) => mergeIncoming(session, progress)) : undefined,
    });
  }
  rows.push({
    token: "USDC",
    name: "USDC",
    note: "Unshielded, ready to send",
    amount: accountBalances?.USDC ?? null,
  });
  /** Sealary never puts XLM in the account itself, but anyone can send some there. */
  if (accountBalances && accountBalances.XLM > 0n)
    rows.push({
      token: "XLM",
      name: "XLM",
      note: "In your account, ready to send",
      amount: accountBalances.XLM,
    });
  rows.push(
    {
      token: "XLM",
      name: "XLM, gas",
      note: "You need none, the relayer pays",
      amount: feeBalance,
      action: opener("gas", "Add", "Add gas"),
    },
    {
      token: "USDC",
      name: "USDC, connected wallet",
      note: "Everyone can see it",
      amount: balances?.usdc ?? null,
      action: opener("bridge", "Bridge", "Bridge USDC from another network"),
    },
    {
      token: "XLM",
      name: "XLM, connected wallet",
      note: "Buys test USDC",
      amount: balances?.spareXlm ?? null,
      action: (
        <ActionButton
          className="btn btn-sm"
          step={buying.step}
          isDone={buying.isDone}
          doneText="Bought"
          disabled={isMoving}
          onClick={() =>
            void buying.run((progress) => buyTestUsdc(session, TEST_PURCHASE, progress))
          }
        >
          Buy
        </ActionButton>
      ),
    },
  );

  return (
    <MoneyCard
      rows={rows}
      address={
        account
          ? { label: "private address", value: accountId }
          : { label: "address for your employer", value: address }
      }
      canSend={canSend}
      hasAccount={!!account}
      opened={opened}
      onToggle={onToggle}
    />
  );
}
