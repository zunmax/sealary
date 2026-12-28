import { Address, Asset, Operation, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  SpenderWallet,
  buildSetSpenderWitness,
  encodeSetSpenderData,
  fpAdd,
  keypairSigner,
  parseContractErrorCode,
  type CircuitProver,
  type StateEngine,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { registerData, spendableForProof, walletActor } from "../account/account";
import { auditorIdOf, ownAuditor } from "../account/auditor";
import { AccountClient } from "../account/contract-account";
import type { AccountSecrets } from "../account/keys";
import { base64url, decrypt, encrypt, utf8 } from "../crypto/encryption";
import { noteKeys, type NotedKeys } from "../payroll/noted-keys";
import { Refusal } from "../payroll/refusal";
import {
  BUDGET_PAYMENTS_PER_TRANSACTION,
  delegationKey,
  genuineAllowance,
  provePayments,
  type Payment,
} from "../payroll/spender";
import { visibleText } from "../payroll/visible-text";
import { deployContract, existingContracts, refuseSpenders } from "../stellar/deploy";
import { ENTRIES_PER_READ, type SealaryClient } from "../stellar/network";
import { parseJsonBytes } from "../stellar/outside-data";
import { SimulationError, invokeAs, submitOperations, type Actor, type Payer } from "../stellar/tx";
import { decimalAmount, walletBalances } from "../stellar/usdc";
import { plainStroops } from "./amounts";
import { BUDGET_DOMAIN, budgetSalt, type BudgetKeys, type BudgetSlot } from "./budget-keys";

/** An AI agent's budget. The owner moves an amount of the private balance into the allowance of a contract of its own,
with a list of people. The agent holds that contract's keys, so it can pay those people until the amount is used up or
the time is over, without the owner's keys and without the app being open. */

/** Must equal `MAX_PAYEES` in `contracts/budget`. */
export const MAX_BUDGET_PAYEES = 200;
/** The contract takes a little more, about 173 days. */
export const MAX_BUDGET_DAYS = 170;
const DAY_SECONDS = 86_400;

/** XLM, in stroops, that an agent's wallet is filled up to when a budget is set, for its network fees. */
export const AGENT_FEES = 50_000_000n;
/** XLM, in stroops, that Stellar locks in a wallet that holds nothing else. */
const AGENT_RESERVE = 10_000_000n;

/** `BudgetError` codes of `contracts/budget`. */
const BUDGET_ERRORS: Record<number, string> = {
  1: "This address is not one of the people this budget can pay.",
  2: "This person was already paid for this reference.",
  3: "There is no budget. The owner ended it or has not set one.",
  4: "The budget's time is over. Only its owner can set a new one.",
  5: "Choose at least one person the agent can pay.",
  6: `A budget can list at most ${MAX_BUDGET_PAYEES} people.`,
  7: "The same address appears twice in the list.",
  8: `The budget must end in the future, and within ${MAX_BUDGET_DAYS} days.`,
  9: "Choose at least one payment to make.",
};

/** Someone an agent can pay. The agent reads all of this. */
export type BudgetPerson = {
  address: string;
  name: string;
  role: string;
  /** Their usual pay in stroops, as a hint for the agent. Nothing holds it to this amount. */
  usual: bigint;
};

/** A budget to set; `expiresAt` is in Unix seconds. `personLimit` is the most one person can get in a calendar month in
UTC, or `null` for no limit. Only {@link BudgetClient} holds the agent to it, because the contract cannot see amounts. */
export type NewBudget = {
  amount: bigint;
  personLimit: bigint | null;
  people: BudgetPerson[];
  expiresAt: number;
};

/** The budget in force. `left` of its `amount` can still be paid, until `expiresAt`. */
export type AgentBudget = NewBudget & { left: bigint };

/** A payment for an agent to make. The same person is never paid twice for the same reference. */
export type BudgetPayment = Payment & { reference: string };

/** A payment an agent made. `note` is the agent's own words, and `null` when nobody can read them; the owner's ledger has
the proven amount. */
export type BudgetReceipt = {
  employee: string;
  paidAt: number;
  note: Pick<BudgetPayment, "amount" | "reference"> | null;
};

const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const bytes = (b: Uint8Array): xdr.ScVal => xdr.ScVal.scvBytes(b);
const vec = (items: xdr.ScVal[]): xdr.ScVal => xdr.ScVal.scvVec(items);
const entry = (name: string, val: xdr.ScVal) =>
  new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val });

const budgetAad = (contract: string) => utf8(`${BUDGET_DOMAIN}|${contract}|budget`);
const receiptAad = (contract: string, payee: string) =>
  utf8(`${BUDGET_DOMAIN}|${contract}|payment|${payee}`);

/** Receipts are padded to a multiple of this many bytes, which most of them fit in. Every byte costs the agent 90 days of rent. */
const RECEIPT_BLOCK = 128;

const sealJson = (key: Uint8Array, aad: Uint8Array, value: unknown, block?: number) =>
  encrypt(key, aad, utf8(JSON.stringify(value)), block);
const openJson = async <T>(
  key: Uint8Array,
  aad: Uint8Array,
  schema: z.ZodType<T>,
  data: Uint8Array,
): Promise<T> => parseJsonBytes(schema, await decrypt(key, aad, data));

/** Upper and lower case, spaces and unseen characters do not make a reference another one. */
const normalized = (reference: string) => visibleText(reference.normalize("NFKC")).toLowerCase();

/** The contract's own error codes in words; every other error as it is. */
async function inWords<T>(contract: string, call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    const code =
      e instanceof SimulationError && e.contract === contract
        ? parseContractErrorCode(e.message)
        : null;
    throw code !== null && BUDGET_ERRORS[code] ? new Refusal(BUDGET_ERRORS[code], { cause: e }) : e;
  }
}

type RawBudget = { payees: string[]; expires_at: bigint; note: Uint8Array };
type RawReceipt = { payee: string; paid_at: bigint; note: Uint8Array };
/** A whole number as text, such as stroops, since JSON has none that large. */
const numberText = z.string().regex(/^\d+$/);
const budgetNote = z.object({
  amount: numberText,
  /** Missing when the owner set no limit for each person. */
  personLimit: numberText.optional(),
  /** The `delegationKey` of the budget, and the `auditors` of its `NotedKeys`. */
  allowanceKey: numberText,
  auditors: z.array(z.string()),
  people: z.array(
    z.object({
      address: z.string(),
      name: z.string(),
      role: z.string(),
      usual: numberText,
      /** The person's mark in the `NotedKeys`. */
      keys: z.string(),
    }),
  ),
});
const receiptNote = z.object({ amount: numberText, reference: z.string() });
type BudgetNote = z.infer<typeof budgetNote>;
type ReceiptNote = z.infer<typeof receiptNote>;

/** Reads a budget and pays from it, with the keys in its agent key. */
export class BudgetClient {
  private account: string | null = null;

  constructor(
    readonly client: SealaryClient,
    readonly keys: BudgetKeys,
  ) {}

  private async read(method: string): Promise<unknown> {
    return scValToNative(await this.client.simulate(this.keys.contract, method, []));
  }

  /** The Sealary account whose money this is. */
  async owner(): Promise<string> {
    if (this.account) return this.account;
    const { contract } = this.keys;
    const token = (await existingContracts(this.client, [contract])).has(contract)
      ? await this.read("token")
      : null;
    if (token !== this.client.deployment.token) {
      throw new Refusal(
        "This agent key was made for other Sealary contracts than this version uses. Copy the current one from the AI agents page.",
      );
    }
    return (this.account = String(await this.read("owner")));
  }

  private get wallet(): SpenderWallet {
    return new SpenderWallet({
      client: this.client,
      keys: this.keys.spending,
      address: this.keys.contract,
    });
  }

  /** The budget in force and the keys its owner noted in it. */
  private async inForce(): Promise<{
    budget: AgentBudget;
    noted: NotedKeys;
    allowanceKey: bigint;
  } | null> {
    const owner = await this.owner();
    const [raw, allowance] = await Promise.all([
      this.read("budget") as Promise<RawBudget | null | undefined>,
      this.wallet.allowance(owner),
    ]);
    if (!raw) return null;
    const note = await openJson(
      this.keys.notes,
      budgetAad(this.keys.contract),
      budgetNote,
      raw.note,
    );
    const allowanceKey = BigInt(note.allowanceKey);
    const described = new Map(note.people.map((person) => [person.address, person]));
    const budget = {
      amount: BigInt(note.amount),
      personLimit: note.personLimit === undefined ? null : BigInt(note.personLimit),
      left: allowance ? genuineAllowance(allowance, allowanceKey).v : 0n,
      expiresAt: Number(raw.expires_at),
      people: raw.payees.map((address) => {
        const person = described.get(address);
        return {
          address,
          name: person?.name ?? address,
          role: person?.role ?? "",
          usual: BigInt(person?.usual ?? 0),
        };
      }),
    };
    const payees = new Map(note.people.map(({ address, keys }) => [address, keys]));
    return { budget, noted: { auditors: note.auditors, payees }, allowanceKey };
  }

  /** The budget that was set and not ended, even after its time is over; `null` when there is none. */
  async budget(): Promise<AgentBudget | null> {
    return (await this.inForce())?.budget ?? null;
  }

  /** XLM, in stroops, that the agent's wallet can still spend on network fees. */
  async fees(): Promise<bigint> {
    const { xlm } = await walletBalances(this.client, this.keys.agent.publicKey());
    return xlm > AGENT_RESERVE ? xlm - AGENT_RESERVE : 0n;
  }

  /** The stored values of `keys`, in their order; `undefined` for one that is missing or archived. */
  private async stored(
    keys: xdr.ScVal[],
    durability: xdr.ContractDataDurability,
  ): Promise<(xdr.ScVal | undefined)[]> {
    const contract = new Address(this.keys.contract).toScAddress();
    const found = new Map<string, xdr.ScVal>();
    for (let from = 0; from < keys.length; from += ENTRIES_PER_READ) {
      const page = keys
        .slice(from, from + ENTRIES_PER_READ)
        .map((key) =>
          xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability })),
        );
      for (const { val } of (await this.client.server.getLedgerEntries(...page)).entries) {
        const { contractData } = xdr.expectUnionVariant(val, "contractData");
        found.set(contractData.key.toXdr("base64"), contractData.val);
      }
    }
    return keys.map((key) => found.get(key.toXdr("base64")));
  }

  /** The newest `limit` payments made with this agent key, oldest first, by their number from 0. The contract keeps each
  for about 90 days. */
  async receipts(limit = ENTRIES_PER_READ): Promise<Map<number, BudgetReceipt>> {
    const count = Number(await this.read("receipt_count"));
    return this.receiptsIn(Math.max(0, count - limit), count);
  }

  /** What each address got from this contract in the current calendar month, in UTC, by its receipts; `null` when one of
  them cannot be read. */
  async paidThisMonth(): Promise<Map<string, bigint | null>> {
    const now = new Date();
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth()) / 1000;
    const totals = new Map<string, bigint | null>();
    let end = Number(await this.read("receipt_count"));
    while (end > 0) {
      const first = Math.max(0, end - ENTRIES_PER_READ);
      const page = [...(await this.receiptsIn(first, end)).values()];
      const recent = page.filter(({ paidAt }) => paidAt >= monthStart);
      for (const { employee, note } of recent) {
        const before = totals.get(employee);
        totals.set(employee, note && before !== null ? (before ?? 0n) + note.amount : null);
      }
      if (recent.length < end - first) break;
      end = first;
    }
    return totals;
  }

  /** The payments numbered from `first` up to, but not including, `end`; those that ran out are left out. */
  private async receiptsIn(first: number, end: number): Promise<Map<number, BudgetReceipt>> {
    const keys = Array.from({ length: end - first }, (_, i) =>
      vec([xdr.ScVal.scvSymbol("Receipt"), xdr.ScVal.scvU32(first + i)]),
    );
    const values = await this.stored(keys, xdr.ContractDataDurability.temporary);
    const receipts = await Promise.all(
      values.map(async (value, i) => {
        if (!value) return null;
        const receipt = scValToNative(value) as RawReceipt;
        return [
          first + i,
          {
            employee: receipt.payee,
            paidAt: Number(receipt.paid_at),
            note: await this.openReceipt(receipt),
          },
        ] as const;
      }),
    );
    return new Map(receipts.filter((receipt) => receipt !== null));
  }

  /** The contract takes any bytes as a note, so whoever has the agent key can store some that nobody can read. */
  private async openReceipt({ payee, note }: RawReceipt): Promise<BudgetReceipt["note"]> {
    const aad = receiptAad(this.keys.contract, payee);
    return openJson(this.keys.notes, aad, receiptNote, note).then(
      ({ amount, reference }) => ({ amount: BigInt(amount), reference }),
      () => null,
    );
  }

  /** What the contract remembers a payment by. It is keyed, so nobody can find a reference by trying invoice numbers. */
  private referenceHash({ employee, reference }: BudgetPayment): Uint8Array {
    return hmac(sha256, this.keys.references, utf8(`${employee}|${normalized(reference)}`));
  }

  /** Whether each of `payments` was made already, as far as the contract still shows it. */
  async arePaid(payments: BudgetPayment[]): Promise<boolean[]> {
    const keys = payments.map((payment) =>
      vec([xdr.ScVal.scvSymbol("Reference"), bytes(this.referenceHash(payment))]),
    );
    const marks = await this.stored(keys, xdr.ContractDataDurability.persistent);
    return marks.map((mark) => mark !== undefined);
  }

  /** Makes `payments` in order, {@link BUDGET_PAYMENTS_PER_TRANSACTION} in a transaction, which applies all or none.
  `onBatch` hears which, by index, are on their way. After a failure, {@link arePaid} tells what was paid. */
  async pay(
    payments: BudgetPayment[],
    prover: CircuitProver,
    onBatch?: (from: number, to: number) => void,
  ): Promise<void> {
    const { budget, noted, allowanceKey } = await this.check(payments);
    const owner = await this.owner();
    const agent = walletActor(
      keypairSigner(this.keys.agent.secret(), this.client.cfg.networkPassphrase),
    );
    for (let from = 0; from < payments.length; from += BUDGET_PAYMENTS_PER_TRANSACTION) {
      const batch = payments.slice(from, from + BUDGET_PAYMENTS_PER_TRANSACTION);
      const allowance = await this.wallet.allowanceForProof(owner);
      /** In this order, a payment that another program makes with the same key either counts here or spoils the proof. */
      await this.checkPersonLimit(payments.slice(from), budget);
      onBatch?.(from, from + batch.length);
      const sealed: xdr.ScVal[] = [];
      for await (const { payment, proof } of provePayments(
        this.client,
        this.keys.spending,
        owner,
        noted,
        genuineAllowance(allowance, allowanceKey),
        batch,
        prover,
      ))
        sealed.push(await this.paymentVal(payment, proof));
      await inWords(
        this.keys.contract,
        invokeAs(
          this.client,
          agent,
          this.keys.contract,
          "pay",
          [vec(sealed)],
          "Paying from the budget",
        ),
      );
    }
  }

  /** Refuses, before any proof is made, what the contract or the token would refuse. Returns what the proofs need. */
  private async check(payments: BudgetPayment[]) {
    if (payments.length === 0) throw new Refusal(BUDGET_ERRORS[9]);
    const current = await this.inForce();
    if (!current) throw new Refusal(BUDGET_ERRORS[3]);
    const { budget } = current;
    if (budget.expiresAt * 1000 < Date.now()) throw new Refusal(BUDGET_ERRORS[4]);
    const payees = new Set(budget.people.map((person) => person.address));
    if (payments.some(({ employee }) => !payees.has(employee))) throw new Refusal(BUDGET_ERRORS[1]);
    if (payments.some(({ amount }) => amount <= 0n))
      throw new Refusal("Enter an amount above zero.");
    if (payments.some(({ reference }) => normalized(reference) === ""))
      throw new Refusal("Say what each payment is for.");
    const total = payments.reduce((sum, { amount }) => sum + amount, 0n);
    if (total > budget.left)
      throw new Refusal("These payments are more than what is left of the budget.");
    const hashes = payments.map((payment) => base64url(this.referenceHash(payment)));
    if (new Set(hashes).size < hashes.length)
      throw new Refusal("Two of these payments are to the same person for the same reference.");
    if ((await this.arePaid(payments)).some((isPaid) => isPaid))
      throw new Refusal(BUDGET_ERRORS[2]);
    return current;
  }

  /** Refuses `payments` that bring someone over the owner's limit for one person. The contract cannot check that. */
  private async checkPersonLimit(
    payments: BudgetPayment[],
    { personLimit, people }: AgentBudget,
  ): Promise<void> {
    if (personLimit === null) return;
    const totals = await this.paidThisMonth();
    for (const { employee, amount } of payments) {
      const name = people.find(({ address }) => address === employee)?.name ?? employee;
      const before = totals.get(employee);
      if (before === null)
        throw new Refusal(
          `A receipt of ${name} from this month cannot be read, so it is not known how much they got. Only the owner can pay them until next month.`,
        );
      const total = (before ?? 0n) + amount;
      if (total > personLimit)
        throw new Refusal(
          `This would bring ${name} to ${plainStroops(total)} USDC this month. The owner allows ${plainStroops(personLimit)} for one person in a month, and only the owner can change that.`,
        );
      totals.set(employee, total);
    }
  }

  /** The contract's `Payment` struct, with its fields in the order Soroban sorts them. */
  private async paymentVal(payment: BudgetPayment, proof: xdr.ScVal): Promise<xdr.ScVal> {
    const { employee, amount, reference } = payment;
    const receipt: ReceiptNote = { amount: String(amount), reference };
    const note = await sealJson(
      this.keys.notes,
      receiptAad(this.keys.contract, employee),
      receipt,
      RECEIPT_BLOCK,
    );
    return xdr.ScVal.scvMap([
      entry("data", proof),
      entry("note", bytes(note)),
      entry("payee", addr(employee)),
      entry("reference", bytes(this.referenceHash(payment))),
    ]);
  }
}

/** Refuses a budget that the contract would refuse, before a contract is deployed or XLM is sent for it. */
async function checkNewBudget(
  client: SealaryClient,
  { amount, personLimit, people, expiresAt }: NewBudget,
): Promise<void> {
  const addresses = people.map((person) => person.address);
  const ahead = expiresAt - Date.now() / 1000;
  if (amount <= 0n || (personLimit !== null && personLimit <= 0n))
    throw new Error("Enter an amount above zero.");
  if (people.length === 0) throw new Error(BUDGET_ERRORS[5]);
  if (people.length > MAX_BUDGET_PAYEES) throw new Error(BUDGET_ERRORS[6]);
  if (new Set(addresses).size < addresses.length) throw new Error(BUDGET_ERRORS[7]);
  if (ahead <= 0 || ahead > MAX_BUDGET_DAYS * DAY_SECONDS) throw new Error(BUDGET_ERRORS[8]);
  await refuseSpenders(client, addresses);
}

const missingXlm = (balance: bigint): bigint => {
  const missing = AGENT_RESERVE + AGENT_FEES - balance;
  return missing > 0n ? missing : 0n;
};

/** XLM, in stroops, that {@link fundAgent} would send to `agent` now. */
export const agentFunding = async (client: SealaryClient, agent: string): Promise<bigint> =>
  missingXlm((await walletBalances(client, agent)).xlm);

/** Fills the agent's wallet up to {@link AGENT_FEES} for network fees, which also creates it; `payer` signs and pays. */
export async function fundAgent(client: SealaryClient, payer: Payer, agent: string): Promise<void> {
  const { isFunded, xlm } = await walletBalances(client, agent);
  const missing = missingXlm(xlm);
  if (missing === 0n) return;
  const operation = isFunded
    ? Operation.payment({
        destination: agent,
        asset: Asset.native(),
        amount: decimalAmount(missing),
      })
    : Operation.createAccount({ destination: agent, startingBalance: decimalAmount(missing) });
  await submitOperations(client, payer, [operation], "Adding XLM for the agent's network fees");
}

/** Sets the budget of `slot`, or replaces the one in force, of which `replaces` stroops have to be left. It creates the contract
the first time. `actor` must be the company's account with its fee wallet as the signer, which the address derives from. */
export async function setBudget(
  client: SealaryClient,
  actor: Actor,
  secrets: AccountSecrets,
  engine: StateEngine,
  { keys, number }: BudgetSlot,
  budget: NewBudget & { replaces: bigint },
  provers: { register: CircuitProver; setSpender: CircuitProver },
  onStep?: (step: string) => void,
): Promise<void> {
  const { contract, spending, agent, notes } = keys;
  await checkNewBudget(client, budget);
  onStep?.("Checking the people it can pay");
  const { auditors, payees } = await noteKeys(
    client,
    secrets,
    budget.people.map((person) => person.address),
  );
  if (!(await existingContracts(client, [contract])).has(contract)) {
    onStep?.("Creating the budget contract");
    const { token, budgetWasmHash } = client.deployment;
    const auditorId = xdr.ScVal.scvU32(await auditorIdOf(client, secrets.address));
    const proof = await registerData(spending, contract, provers.register);
    const args = [addr(secrets.address), addr(agent.publicKey()), addr(token), auditorId, proof];
    await deployContract(
      client,
      actor.signer,
      budgetWasmHash,
      budgetSalt(token, number),
      args,
      "Creating the budget contract",
    );
  }
  onStep?.("Adding XLM for the agent's fees");
  await fundAgent(client, actor.signer, agent.publicKey());
  onStep?.("Building the proof");
  const [opening, old, { key: kAudS }] = await Promise.all([
    spendableForProof(engine),
    engine.delegation(contract),
    ownAuditor(client, secrets),
  ]);
  /** Payments made since the owner looked would otherwise be allowed a second time. */
  if ((old?.v ?? 0n) !== budget.replaces)
    throw new Error(
      "The agent paid someone in the meantime, so the budget was not changed. Look at what is left of it and try again.",
    );
  /** The contract first returns what is left of the old budget, so the proof starts from the balance after that. */
  const v = opening.v + (old?.v ?? 0n);
  const r = old ? fpAdd(opening.r, old.r) : opening.r;
  if (v < budget.amount) throw new Error("Your private balance is lower than this budget.");
  const w = buildSetSpenderWitness({
    keys: secrets.keys,
    v,
    r,
    amount: budget.amount,
    spender: contract,
    yOp: spending.Y,
    kAudS,
  });
  const { proof } = await provers.setSpender.prove(w.inputs);
  const note: BudgetNote = {
    amount: String(budget.amount),
    ...(budget.personLimit !== null && { personLimit: String(budget.personLimit) }),
    allowanceKey: String(delegationKey(secrets.keys, contract)),
    auditors,
    people: budget.people.map(({ address, name, role, usual }) => ({
      address,
      name,
      role,
      usual: String(usual),
      keys: payees.get(address) ?? "",
    })),
  };
  const args = [
    vec(budget.people.map((person) => addr(person.address))),
    nativeToScVal(BigInt(budget.expiresAt), { type: "u64" }),
    encodeSetSpenderData(w, proof),
    bytes(await sealJson(notes, budgetAad(contract), note)),
  ];
  onStep?.("Setting the budget");
  await inWords(
    contract,
    new AccountClient(client, secrets.address).apply(
      actor,
      [{ contract, method: "set", args }],
      [],
      "Setting the budget",
    ),
  );
}

/** Ends the budget at once, which returns what is left of it to the private balance, and then sends the XLM in the
agent's wallet back to the company's fee wallet. */
export async function endBudget(
  client: SealaryClient,
  actor: Actor,
  secrets: AccountSecrets,
  keys: BudgetKeys,
): Promise<void> {
  await new AccountClient(client, secrets.address).apply(
    actor,
    [{ contract: keys.contract, method: "end", args: [] }],
    [],
    "Ending the budget",
  );
  await returnAgentXlm(client, actor, keys);
}

/** Closes the agent's wallet and sends its XLM to the wallet that pays for `actor`. The agent's wallet pays the network
fee. Does nothing when that wallet does not exist. */
export async function returnAgentXlm(
  client: SealaryClient,
  actor: Actor,
  { agent }: BudgetKeys,
): Promise<void> {
  if (!(await walletBalances(client, agent.publicKey())).isFunded) return;
  const close = Operation.accountMerge({ destination: actor.signer.publicKey });
  await submitOperations(
    client,
    keypairSigner(agent.secret(), client.cfg.networkPassphrase),
    [close],
    "Returning the agent's XLM",
  );
}
