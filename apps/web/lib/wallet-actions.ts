import {
  addSalary,
  buyUsdc,
  deposit,
  feeWallet,
  merge,
  proveClaim,
  relaySalary,
  relayTransfer,
  relayUnshield,
  sendPublic,
  transfer,
  walletActor,
  withdraw,
  type Salary,
} from "@sealary/sdk";
import { formatStroops } from "./format";
import { hasGas } from "./gas-balance";
import type { Side } from "./nav";
import type { Progress } from "./payroll-run";
import { ensureEmployeeAccount, ensureFunded } from "./stellar/ensure-account";
import { claimProver, prover } from "./stellar/provers";
import { relayed, type FeePayer } from "./stellar/relayer";
import type { ReadySession } from "./stellar/session";

/** How much test USDC a purchase gets when nobody chose an amount, in stroops: 1,000 USDC. */
export const TEST_PURCHASE = 1_000n * 10_000_000n;
/** Test USDC costs less than 1 test XLM. A purchase at more than this many has a wrong price. */
const MAX_XLM_PER_USDC = 5n;

/** Whether an account makes private money that arrived spendable by itself, with its own gas. A company's wallet is asked for
gas that is missing. An employee's money without gas goes out with the next transaction that the relayer sends. */
export const canMerge = ({ feeBalance }: ReadySession, side: Side): boolean =>
  side === "employer" || hasGas(feeBalance);

/** Makes the private money that arrived spendable. */
export async function mergeIncoming(
  { client, actor }: ReadySession,
  progress: Progress,
): Promise<void> {
  progress("Making it spendable");
  await merge(client, actor);
}

/** Adds the `waiting` salaries of an employee to their private account, which the first one creates. The network fees are paid
by the relayer or by the account's own gas, never by the connected wallet, which would show whose account it is. */
export async function addSalaries(
  session: ReadySession,
  waiting: Salary[],
  payer: "relayer" | "gas",
  progress: Progress,
): Promise<void> {
  const { client, history, secrets, actor } = session;
  const gasPayer = payer === "gas" ? actor : null;
  const claiming = await claimProver();
  for (const [i, salary] of waiting.entries()) {
    progress(waiting.length === 1 ? "Adding your salary" : `Adding ${i + 1} of ${waiting.length}`);
    const claim = await proveClaim(history, secrets, salary, claiming);
    await ensureEmployeeAccount(client, secrets, claim, gasPayer, progress);
    if (gasPayer) await addSalary(client, gasPayer, claim);
    else await relaySalary(relayed(session), claim);
  }
}

/** The USDC became cUSDC, and only making it spendable failed. */
export class NotSpendableYet extends Error {}

/** Turns public USDC of the wallet into private cUSDC, less Sealary's fee. */
export async function shield(
  session: ReadySession,
  side: Side,
  amount: bigint,
  progress: Progress,
): Promise<void> {
  const { client, signer, account, accountId } = session;
  if (!account)
    throw new Error(
      "Your private account is created with your first salary. Add that first, then you can shield USDC of your own.",
    );
  progress("Converting USDC");
  await deposit(client, signer, accountId, amount);
  if (canMerge(session, side))
    await mergeIncoming(session, progress).catch((e: unknown) => {
      throw new NotSpendableYet(
        `Your ${formatStroops(amount)} USDC became cUSDC, but it is not spendable yet. Do not convert it again. Select Add it beside "cUSDC, just arrived" under Your money.`,
        { cause: e },
      );
    });
}

/** Turns private cUSDC into public USDC, which the account keeps until it is sent on. */
export async function unshield(
  session: ReadySession,
  amount: bigint,
  payer: FeePayer,
  progress: Progress,
): Promise<void> {
  const { client, accountId, actor, engine, secrets } = session;
  progress("Building the proof");
  const proving = await prover("withdraw");
  if (payer === "gas") await withdraw(client, actor, engine, secrets, accountId, amount, proving);
  else await relayUnshield(relayed(session), amount, payer === "free", proving);
}

/** Sends private cUSDC to another Sealary address. */
export async function sendPrivate(
  session: ReadySession,
  recipient: string,
  amount: bigint,
  payer: FeePayer,
  progress: Progress,
): Promise<void> {
  const { client, actor, engine, secrets } = session;
  progress("Building the proof");
  const proving = await prover("transfer");
  if (payer === "gas") await transfer(client, actor, engine, secrets, recipient, amount, proving);
  else await relayTransfer(relayed(session), recipient, amount, payer === "free", proving);
}

/** Buys exactly `amount` stroops of USDC with the XLM of the connected wallet. */
export async function buyTestUsdc(
  { client, signer, address }: ReadySession,
  amount: bigint,
  progress: Progress,
): Promise<void> {
  await ensureFunded(client, address, progress);
  progress("Buying USDC");
  await buyUsdc(client, signer, amount, amount * MAX_XLM_PER_USDC);
}

/** Moves XLM from a company's connected wallet to the fee wallet that pays for its account. */
export async function addGas(
  { client, signer, secrets }: ReadySession,
  amount: bigint,
  progress: Progress,
): Promise<void> {
  progress("Waiting for your wallet");
  await sendPublic(client, walletActor(signer), "XLM", feeWallet(secrets).publicKey(), amount);
}
