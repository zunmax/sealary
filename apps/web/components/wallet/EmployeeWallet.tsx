"use client";

import { feeWallet } from "@sealary/sdk";
import { CompleteHistory } from "@/components/history/CompleteHistory";
import { ReadProblem } from "@/components/session/ReadProblem";
import { BridgeForm } from "@/components/transfer/BridgeForm";
import { SendForm } from "@/components/transfer/SendForm";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { hasMoney, privateUsdc, publicBalances, type Balance } from "@/lib/balances";
import { suggestedSalaries, withPayers } from "@/lib/salary-view";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useSalaries } from "@/lib/stellar/use-salaries";
import { useTransfers } from "@/lib/stellar/use-transfers";
import { useWalletMoves } from "@/lib/stellar/use-wallet-moves";
import { useUrlChoice } from "@/lib/use-url-choice";
import { walletHistory } from "@/lib/wallet-history";
import { AddSalariesForm } from "./AddSalariesForm";
import { EmployeeConvertCard } from "./EmployeeConvertCard";
import { EmployeeMoneyCard, type EmployeeForm } from "./EmployeeMoneyCard";
import { GasCard } from "./GasCard";
import { HidingNote } from "./HidingNote";
import { ReceiveCard, type ReceiveAddress } from "./ReceiveCard";
import { SALARY_ADDRESS } from "./salary-address";
import { SalaryHelp } from "./SalaryHelp";
import { SecurityCard } from "./SecurityCard";
import { WalletColumns } from "./WalletColumns";
import { WalletFormSlot } from "./WalletFormSlot";

/** What the place beside the money can show; it starts with the form that converts. */
const FORMS = [
  "convert",
  "salaries",
  "send",
  "receive",
  "gas",
  "bridge",
  "post-quantum",
] as const satisfies readonly ("convert" | EmployeeForm)[];

/** An employee's money: the form that unshields it, all that they have, what moved, and help with a missing salary. */
export function EmployeeWallet() {
  const session = useReadySession();
  const { state, activity, publicActivity, secrets, account, accountId, agents, address, wallet } =
    session;
  const { names, refresh } = useCompany();
  const salaries = useSalaries();
  const transfers = useTransfers();
  const moves = useWalletMoves(refresh, salaries.reload);
  const [asked, setAsked] = useUrlChoice("action", FORMS);
  const { waiting } = salaries;
  const { sending, adding, buying, isMoving } = moves;
  const problem = adding.error ?? buying.error;

  /** A single salary from a company they know, or their first one, needs no choice. */
  const hasChoice =
    waiting.length > 0 &&
    !(waiting.length === 1 && suggestedSalaries(salaries.salaries ?? [], waiting).length === 1);
  const isMissing =
    (asked === "salaries" && !hasChoice) || (asked === "post-quantum" && account === null);
  const opened = isMissing ? "convert" : asked;
  const close = () => setAsked("convert");

  const balances: [Balance, ...Balance[]] = [
    privateUsdc(session),
    ...publicBalances(session, "employee").account.filter(
      ({ available }) => available !== null && available > 0n,
    ),
  ];

  const receiveAt: ReceiveAddress[] = [
    {
      ...SALARY_ADDRESS,
      text: `${SALARY_ADDRESS.text} It also takes USDC and XLM, which everyone can see.`,
      address,
    },
  ];
  if (account)
    receiveAt.push({
      title: "Private address",
      text: "Takes private cUSDC from anyone. Whoever you give it to learns that this account is yours, so your employer needs it only for payments besides your salary.",
      address: accountId,
    });

  const history = walletHistory({
    activity: withPayers(activity, salaries.salaries ?? []),
    publicActivity,
    transfers: transfers.transfers,
    accountId,
    accountName: "Sealary account",
    feeAddress: feeWallet(secrets).publicKey(),
    agents,
    names,
  });

  return (
    <>
      <ReadProblem error={salaries.error} onRetry={salaries.reload} />
      {problem && <ProblemBanner text={problem} />}
      <HidingNote waiting={waiting} unclaimed={salaries.unclaimed} />
      <WalletColumns
        convert={<EmployeeConvertCard moves={moves} />}
        isConverting={opened === "convert"}
        isMoneyFirst={waiting.length > 0}
        money={
          <EmployeeMoneyCard
            salaries={salaries}
            hasChoice={hasChoice}
            moves={moves}
            canSend={balances.some(hasMoney)}
            opened={opened}
            onToggle={(form) => setAsked(form === opened ? "convert" : form)}
          />
        }
      >
        <WalletFormSlot isShown={opened === "salaries"} isBusy={adding.isBusy} onClose={close}>
          <AddSalariesForm salaries={salaries} action={adding} isBlocked={isMoving} />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "send"} isBusy={sending.isBusy} onClose={close}>
          <SendForm balances={balances} action={sending} isBlocked={isMoving} />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "receive"} onClose={close}>
          <ReceiveCard addresses={receiveAt} />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "gas"} onClose={close}>
          <GasCard />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "bridge"} onClose={close}>
          <BridgeForm onSent={transfers.add} onFailed={transfers.remove} />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "post-quantum"} onClose={close}>
          <SecurityCard />
        </WalletFormSlot>
      </WalletColumns>
      <CompleteHistory
        entries={history}
        isLoading={state === null}
        walletNames={{ account: "Sealary account", connected: wallet?.name ?? "Your wallet" }}
        transfers={transfers}
        reread={refresh}
      />
      <SalaryHelp salaries={salaries} moves={moves} />
    </>
  );
}
