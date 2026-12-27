import type { RelayedAccount } from "@sealary/sdk";
import type { Side } from "@/lib/nav";
import { RELAYER_URL } from "./config";

/** Who pays the network fee of a transaction: the account's own XLM, the relayer with one of the account's free
transactions, or the relayer for a fee in USDC. */
export type FeePayer = "gas" | "free" | "relayer";

/** How the relayer sends for an account that has `freeTransactions` left; `null` until they are read. */
export const relayerPayer = (freeTransactions: number | null): Exclude<FeePayer, "gas"> =>
  freeTransactions ? "free" : "relayer";

/** Who pays when nobody chose: the relayer for an employee, whose XLM can show who they are. A company's wallet is linked to
its account anyway, so its gas pays, except for transactions that are free. */
export const defaultPayer = (
  side: Side,
  hasGas: boolean,
  freeTransactions: number | null,
): FeePayer => {
  const relayer = relayerPayer(freeTransactions);
  return side === "employer" && hasGas && relayer !== "free" ? "gas" : relayer;
};

/** `account` with the relayer that sends what it signs. */
export const relayed = ({
  client,
  actor,
  secrets,
  engine,
}: Omit<RelayedAccount, "relayerUrl">): RelayedAccount => ({
  client,
  relayerUrl: RELAYER_URL,
  actor,
  secrets,
  engine,
});
