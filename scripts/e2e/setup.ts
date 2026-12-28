/** The wallets, clients, provers and small helpers that every part of the end-to-end check shares. Fresh wallets play every
role, and their keys live in memory only. */
import { Keypair, xdr } from "@stellar/stellar-sdk";
import { CircuitProver, MemoryStore } from "stellar-confidential-token-sdk";
import { loadCircuit } from "stellar-confidential-token-sdk/proving/artifacts";
import {
  AccountEngine,
  DEPLOYMENT,
  SalariesProver,
  SealaryClient,
  accountAuth,
  auditorSecret,
  proveClaim,
  relayNewAccount,
  unlockAccount,
  walletActor,
  type AccountSecrets,
  type Activity,
  type Actor,
  type History,
  type NewRun,
  type RunPayment,
  type SalaryLog,
} from "@sealary/sdk";
import { claimCircuit, spenderTransferCircuit } from "@sealary/sdk/circuits";
import type { ThrowawayServices } from "../throwaway-services";
import { given, messageSigner, signerOf, step } from "./checks";

export const USDC = (n: number): bigint => BigInt(Math.round(n * 10_000_000));
/** XLM has as many decimals as USDC. */
export const XLM = (n: number): bigint => USDC(n);
/** What Sealary takes for each salary: 0.2 USDC. The amounts in the checks are written with it. */
export const SALARY_FEE = BigInt(DEPLOYMENT.salaryFee);
export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

export type World = ReturnType<typeof createWorld>;

export function createWorld({ indexerUrl, relayerUrl, keeperUrl }: ThrowawayServices) {
  const client = new SealaryClient();
  const history: History = { client, indexerUrl };
  const { token, auditorRegistry } = DEPLOYMENT;

  const employer = Keypair.random();
  /** Pays for her own account, as someone who uses the SDK without a relayer. */
  const alice = Keypair.random();
  /** Uses the relayer for everything, so his wallet never pays. */
  const bob = Keypair.random();
  /** Her wallet only signs messages, and never exists on Stellar. */
  const carol = Keypair.random();
  /** Never signs in, and is paid all the same. */
  const outsider = Keypair.random();
  const accountant = Keypair.random();
  const auditorFirm = Keypair.random();
  const [E, A, B, C, X] = [employer, alice, bob, carol, outsider].map((k) => k.publicKey()) as [
    string,
    string,
    string,
    string,
    string,
  ];

  const provers = {
    register: new CircuitProver(loadCircuit("register"), { zk: true }),
    withdraw: new CircuitProver(loadCircuit("withdraw"), { zk: true }),
    transfer: new CircuitProver(loadCircuit("transfer"), { zk: true }),
    set_spender: new CircuitProver(loadCircuit("set_spender"), { zk: true }),
    salaries: new SalariesProver(spenderTransferCircuit),
    claim: new CircuitProver(claimCircuit, { zk: true }),
  };
  const runProvers = { setSpender: provers.set_spender, salaries: provers.salaries };

  const unlock = (kp: Keypair) => unlockAccount(client, messageSigner(kp), kp.publicKey());
  /** The outsider's wallet acting as itself, with no Sealary account. */
  const asWallet = (kp: Keypair): Actor => walletActor(signerOf(kp));
  /** The wallet of `kp` acting in the name of `account`, with signatures that are not that account's. */
  const posingAs = async (kp: Keypair, account: string): Promise<Actor> => ({
    signer: signerOf(kp),
    account,
    auth: accountAuth((await unlock(kp)).signing, true),
  });
  const nowSeconds = () => Math.floor(Date.now() / 1000);
  /** Waits for a run's window. The contract reads the last ledger's close time, which runs a few seconds behind the clock. */
  const windowOf = (opensAt: number) =>
    new Promise((resolve) => setTimeout(resolve, Math.max(0, opensAt + 15 - nowSeconds()) * 1000));

  const summary = (entries: Activity[]) =>
    entries.map((a) => `${a.kind}:${a.amount}:${a.counterparty ?? "-"}`).join(" ");

  const engineFor = (secrets: AccountSecrets) =>
    new AccountEngine(history, secrets, new MemoryStore());

  const claimOf = (secrets: AccountSecrets, { salaries }: SalaryLog) =>
    proveClaim(
      history,
      secrets,
      given(
        salaries.find(({ added }) => added === null),
        "a waiting salary",
      ),
      provers.claim,
    );

  const createViaRelayer = (who: string, secrets: AccountSecrets, claim: xdr.ScVal) =>
    step(`the relayer created ${who}`, () =>
      relayNewAccount(client, relayerUrl, secrets, claim, provers.register),
    );

  const runOf = (opensAt: number, payments: RunPayment[]): NewRun => ({
    opensAt,
    closesAt: opensAt + 3600,
    payments,
  });

  const locksVal = (locks: string[]) =>
    xdr.ScVal.scvVec(locks.map((lock) => xdr.ScVal.scvBytes(Buffer.from(lock, "hex"))));

  const ownSecrets = (secrets: AccountSecrets, epochs: number) =>
    Array.from({ length: epochs }, (_, e) => auditorSecret(secrets.root, e));

  return {
    client,
    indexerUrl,
    relayerUrl,
    keeperUrl,
    history,
    token,
    auditorRegistry,
    provers,
    runProvers,
    employer,
    alice,
    bob,
    carol,
    outsider,
    accountant,
    auditorFirm,
    E,
    A,
    B,
    C,
    X,
    unlock,
    asWallet,
    posingAs,
    nowSeconds,
    windowOf,
    summary,
    engineFor,
    claimOf,
    createViaRelayer,
    runOf,
    locksVal,
    ownSecrets,
  };
}
