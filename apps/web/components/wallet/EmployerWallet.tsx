"use client";

import { feeWallet } from "@sealary/sdk";
import { CompleteHistory } from "@/components/history/CompleteHistory";
import { ReadProblem } from "@/components/session/ReadProblem";
import { SendForm } from "@/components/transfer/SendForm";
import { ProblemBanner } from "@/components/ui/ProblemBanner";
import { companyMoney } from "@/lib/company-money";
import { useCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import { useTransfers } from "@/lib/stellar/use-transfers";
import { useWalletMoves } from "@/lib/stellar/use-wallet-moves";
import { useUrlChoice } from "@/lib/use-url-choice";
import { walletHistory } from "@/lib/wallet-history";
import { CompanyConvertCard } from "./CompanyConvertCard";
import { CompanyMoneyCard } from "./CompanyMoneyCard";
import type { MoneyForm } from "./MoneyCard";
import { ReceiveCard } from "./ReceiveCard";
import { SecurityCard } from "./SecurityCard";
import { WalletColumns } from "./WalletColumns";
import { WalletFormSlot } from "./WalletFormSlot";

/** What the place beside the money can show; it starts with the form that converts. */
const FORMS = ["convert", "send", "receive", "post-quantum"] as const satisfies readonly (
  "convert" | MoneyForm
)[];

/** An employer's money: the form that turns it into cUSDC, all that the company has, and what moved. */
export function EmployerWallet() {
  const session = useReadySession();
  const { state, activity, publicActivity, secrets, accountId, agents, address, wallet } = session;
  const { names, error, refresh } = useCompany();
  const transfers = useTransfers();
  const moves = useWalletMoves(refresh);
  const [opened, setOpened] = useUrlChoice("action", FORMS);
  const money = companyMoney(session);
  const { sending, adding, isMoving } = moves;

  const close = () => setOpened("convert");

  const history = walletHistory({
    activity,
    publicActivity,
    transfers: transfers.transfers,
    accountId,
    accountName: "company account",
    feeAddress: feeWallet(secrets).publicKey(),
    agents,
    names,
  });

  return (
    <>
      <ReadProblem error={error} onRetry={refresh} />
      {adding.error && <ProblemBanner text={adding.error} />}
      <WalletColumns
        convert={<CompanyConvertCard moves={moves} transfers={transfers} />}
        isConverting={opened === "convert"}
        money={
          <CompanyMoneyCard
            money={money}
            moves={moves}
            opened={opened}
            onToggle={(form) => setOpened(form === opened ? "convert" : form)}
          />
        }
      >
        <WalletFormSlot isShown={opened === "send"} isBusy={sending.isBusy} onClose={close}>
          <SendForm balances={money} action={sending} isBlocked={isMoving} />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "receive"} onClose={close}>
          <ReceiveCard
            addresses={[
              {
                title: "Address of your connected wallet",
                text: "Takes USDC and XLM. Anyone can see these payments. Convert the USDC to pay salaries with it.",
                address,
              },
              {
                title: "Private address of your company",
                text: "Takes private cUSDC. An accountant needs this address to open your ledger. Do not send USDC or XLM to it.",
                address: accountId,
              },
            ]}
          />
        </WalletFormSlot>
        <WalletFormSlot isShown={opened === "post-quantum"} onClose={close}>
          <SecurityCard />
        </WalletFormSlot>
      </WalletColumns>
      <CompleteHistory
        entries={history}
        isLoading={state === null}
        walletNames={{ account: "Company account", connected: wallet?.name ?? "Your wallet" }}
        transfers={transfers}
        reread={refresh}
      />
    </>
  );
}
