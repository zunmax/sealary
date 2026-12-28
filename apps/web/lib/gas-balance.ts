import { spareFees } from "@sealary/sdk";

/** The network fee of one private transfer on testnet, in stroops. */
const TRANSFER_FEE = 120_000n;
/** Pays for about 40 private transfers, in stroops. */
const LOW_GAS = 5_000_000n;

/** About how many private transfers a fee wallet that holds `feeBalance` stroops can still pay for, in whole tens. */
export function transfersLeft(feeBalance: bigint): number {
  const transfers = Number(spareFees(feeBalance) / TRANSFER_FEE);
  return transfers < 10 ? transfers : transfers - (transfers % 10);
}

/** Whether a fee wallet that holds `feeBalance` stroops can pay for a transfer; one that is still unread counts as able. */
export const hasGas = (feeBalance: bigint | null): boolean =>
  feeBalance === null || transfersLeft(feeBalance) > 0;

/** What an employee reads who chose their own gas without having any. */
export const GAS_MISSING =
  "There is not enough gas for this. Select Add beside your gas, and send XLM to its address first.";

/** What an employee without gas reads beside an action that the relayer does not send. */
export const GAS_NEEDED =
  "This needs gas of your own, because the relayer does not pay for it. Select Add beside your gas on the Wallet page, and send XLM to its address first.";

/** Whether a fee wallet that holds `feeBalance` stroops should get more XLM soon. */
export const isGasLow = (feeBalance: bigint): boolean => spareFees(feeBalance) < LOW_GAS;
