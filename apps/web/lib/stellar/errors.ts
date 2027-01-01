import {
  BRIDGE_ERRORS,
  DEPLOYMENT,
  PAYROLL_ERRORS,
  SimulationError,
  TESTNET,
  TOKEN_ERRORS,
  USDC_ERRORS,
  XLM_ERRORS,
  visibleText,
  xlmContract,
} from "@sealary/sdk";
import { CONTRACT_ERRORS, parseContractErrorCode } from "stellar-confidential-token-sdk";

/** These contracts number their errors like the payroll does, so theirs are told apart by the contract that failed. */
const ERRORS_OF: Record<string, Record<number, string>> = {
  [DEPLOYMENT.token]: { ...CONTRACT_ERRORS, ...TOKEN_ERRORS },
  [DEPLOYMENT.underlying]: USDC_ERRORS,
  [xlmContract(TESTNET.passphrase)]: XLM_ERRORS,
  [DEPLOYMENT.bridge.contract]: BRIDGE_ERRORS,
};

/** Fits the longest message that tells an agent what to do next, and little of a text that another service sent. */
const MAX_ERROR_LENGTH = 400;

/** A short sentence for an error shown to the user. Apart from the codes in {@link ERRORS_OF}, those of 3000 and up are the
confidential token's, and smaller ones are read as the payroll's. */
export function explain(error: unknown): string {
  /** Ethereum wallets reject with plain objects that carry a `message`. */
  const { message } = (error ?? {}) as { message?: unknown };
  const raw = typeof message === "string" ? message : String(error);
  /** Checked first: a refused account signature also carries the account contract's code, which overlaps payroll codes. */
  if (/Error\(Auth/.test(raw)) {
    return "The network refused a signature for this action. If the wallet or post-quantum protection changed in another tab, reload this page and try again.";
  }
  const code = parseContractErrorCode(raw);
  if (code !== null) {
    const ofContract =
      error instanceof SimulationError ? ERRORS_OF[error.contract ?? ""] : undefined;
    const errors = ofContract ?? (code >= 3000 ? CONTRACT_ERRORS : PAYROLL_ERRORS);
    return errors[code] ?? `The contract refused this (error #${code}).`;
  }
  if (
    /user declined|rejected by the user|user rejected|denied|cancell?ed by (the )?user/i.test(raw)
  )
    return "You declined the request in your wallet.";
  /** A wallet answers this way while a request it showed earlier is still open in its own window. */
  if (/already pending/i.test(raw))
    return "Your wallet already has a request open. Answer it in the wallet first.";
  /** Each browser words a lost connection in its own way, and the Stellar SDK passes that on. */
  if (
    /Failed to fetch|\bLoad failed|NetworkError|timed out|timeout|status code (429|5\d\d)/i.test(
      raw,
    )
  )
    return "Stellar testnet or Sealary's server did not answer. Check your connection and try again.";
  const [, refusal] = /HostError: Error\((\w+, \w+)\)/.exec(raw) ?? [];
  if (refusal) return `Stellar testnet could not run this request (${refusal}). Try again.`;
  if (/queue full|queue limit|processing limit/i.test(raw))
    return "Stellar testnet is busy right now. Try again in a minute.";
  const [firstLine = ""] = raw.split("\n", 1);
  return visibleText(firstLine, MAX_ERROR_LENGTH);
}
