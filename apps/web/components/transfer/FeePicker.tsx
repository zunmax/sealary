import { Tabs } from "@/components/ui/Tabs";
import { formatStroops } from "@/lib/format";
import type { useFeePayer } from "@/lib/stellar/use-fee-payer";
import { GasWarning } from "./GasWarning";
import styles from "./TransferLegs.module.css";

const RELAYER = "Relayer";
const GAS = "Your gas";
const PAYERS = [RELAYER, GAS] as const;

type FeePickerProps = {
  choice: ReturnType<typeof useFeePayer>;
  /** The relayer's fee, in stroops of `token`. */
  relayerFee: bigint;
  token: "cUSDC" | "USDC";
  disabled: boolean;
};

/** Chooses who pays the network fee of a transaction, with what it costs. */
export function FeePicker({ choice, relayerFee, token, disabled }: FeePickerProps) {
  const { payer, canChoose, freeLeft, isOwnGas, choose } = choice;
  if (!canChoose) return null;
  const costs = {
    gas: "about 0.012 XLM",
    free: `free, ${freeLeft} left`,
    relayer: `${formatStroops(relayerFee)} ${token}`,
  };
  return (
    <>
      <div className={styles.fee}>
        <span>
          Fee <b className="num">{costs[payer]}</b>
        </span>
        <Tabs
          label="Choose who pays the network fee"
          options={PAYERS}
          value={payer === "gas" ? GAS : RELAYER}
          disabled={disabled}
          onChange={(option) => choose(option === RELAYER ? "relayer" : "gas")}
        />
      </div>
      {isOwnGas && <GasWarning />}
    </>
  );
}
