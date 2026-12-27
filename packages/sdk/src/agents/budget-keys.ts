import { StrKey, Keypair } from "@stellar/stellar-sdk";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  deriveKeys,
  deriveSk,
  le4,
  type ChainClient,
  type KeyPair,
} from "stellar-confidential-token-sdk";

import { AccountClient } from "../account/contract-account";
import type { AccountSecrets } from "../account/keys";
import { base64url, concatBytes, fromBase64url, utf8 } from "../crypto/encryption";
import { contractAddress, existingContracts, saltFor } from "../stellar/deploy";
import type { SealaryClient } from "../stellar/network";

/** The keys of agent budgets. A company's own secret gives a seed for each of its budget contracts, and an agent key is
that seed together with the address of the contract. */

export const BUDGET_DOMAIN = "sealary/budget/v1";
const SEED_BYTES = 32;
const AGENT_KEY_PREFIX = "budget_";
/** Each new agent key takes a new contract. Far more than anyone replaces, and few enough to check in one request. */
const MAX_BUDGET_CONTRACTS = 50;

/** What an agent key opens: the wallet that signs and pays for the agent's payments, the spending keys of the budget's
contract, and the keys of the notes and the references. */
export type BudgetKeys = {
  contract: string;
  agent: Keypair;
  spending: KeyPair;
  notes: Uint8Array;
  references: Uint8Array;
};

/** One of an owner's budget contracts, with the key for its agent. Whoever has `agentKey` can spend the budget. */
export type BudgetSlot = { number: number; keys: BudgetKeys; agentKey: string };

/** The deployment salt of a company's `number`th budget contract on `token`. */
export const budgetSalt = (token: string, number: number): Uint8Array =>
  saltFor(`${BUDGET_DOMAIN}/${token}/${number}`);

/** The address of every budget contract that `deployer` can create on `token`, deployed or not, in the order it uses them. */
function budgetAddresses(deployer: string, token: string, networkPassphrase: string): string[] {
  return Array.from({ length: MAX_BUDGET_CONTRACTS }, (_, number) =>
    contractAddress(deployer, budgetSalt(token, number), networkPassphrase),
  );
}

/** The budget contracts of the private account `account`, which tells what its agents paid from what its payroll paid. */
export async function budgetsOf(client: ChainClient, account: string): Promise<Set<string>> {
  if (!StrKey.isValidContract(account)) return new Set();
  const deployer = await new AccountClient(client, account).feeWallet();
  return new Set(
    budgetAddresses(deployer, client.cfg.contracts.token, client.cfg.networkPassphrase),
  );
}

const budgetSeed = (secrets: AccountSecrets, number: number): Uint8Array =>
  hkdf(sha512, secrets.root, utf8(`${BUDGET_DOMAIN}/seed`), le4(number), SEED_BYTES);

const derived = (seed: Uint8Array, use: string): Uint8Array =>
  hkdf(sha512, seed, utf8(BUDGET_DOMAIN), utf8(use), 32);
const agentWallet = (seed: Uint8Array): Keypair =>
  Keypair.fromRawEd25519Seed(derived(seed, "agent"));

/** The address of every wallet that an agent of this company can have, which tells their XLM from other payments. */
export const agentWallets = (secrets: AccountSecrets): Set<string> =>
  new Set(
    Array.from({ length: MAX_BUDGET_CONTRACTS }, (_, number) =>
      agentWallet(budgetSeed(secrets, number)).publicKey(),
    ),
  );

function keysFromSeed(seed: Uint8Array, token: string, contract: string): BudgetKeys {
  const derive = (use: string) => derived(seed, use);
  const { sk, addrF } = deriveSk(derive("spending"), token, contract);
  return {
    contract,
    agent: agentWallet(seed),
    spending: deriveKeys(sk, addrF),
    notes: derive("notes"),
    references: derive("references"),
  };
}

/** The `number`th budget contract of the company whose fee wallet is `deployer`. */
export function budgetSlot(
  client: SealaryClient,
  secrets: AccountSecrets,
  deployer: string,
  number: number,
): BudgetSlot {
  if (number >= MAX_BUDGET_CONTRACTS) throw new Error("This company has used up its agent keys.");
  const { token } = client.deployment;
  const seed = budgetSeed(secrets, number);
  const contract = contractAddress(
    deployer,
    budgetSalt(token, number),
    client.cfg.networkPassphrase,
  );
  return {
    number,
    keys: keysFromSeed(seed, token, contract),
    agentKey: `${AGENT_KEY_PREFIX}${base64url(concatBytes(seed, StrKey.decodeContract(contract)))}`,
  };
}

/** The company's newest budget contract; `null` before the first one. */
export async function newestBudgetSlot(
  client: SealaryClient,
  secrets: AccountSecrets,
  deployer: string,
): Promise<BudgetSlot | null> {
  const addresses = budgetAddresses(
    deployer,
    client.deployment.token,
    client.cfg.networkPassphrase,
  );
  const existing = await existingContracts(client, addresses);
  const number = addresses.map((address) => existing.has(address)).lastIndexOf(true);
  return number < 0 ? null : budgetSlot(client, secrets, deployer, number);
}

/** The keys in an agent key; `null` when `text` is not one. */
export function parseAgentKey(client: SealaryClient, text: string): BudgetKeys | null {
  const data = text.startsWith(AGENT_KEY_PREFIX)
    ? fromBase64url(text.slice(AGENT_KEY_PREFIX.length))
    : null;
  if (data?.length !== SEED_BYTES + 32) return null;
  return keysFromSeed(
    data.slice(0, SEED_BYTES),
    client.deployment.token,
    StrKey.encodeContract(data.slice(SEED_BYTES)),
  );
}
