import {
  Address,
  BASE_FEE,
  Operation,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  hash,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import type { ChainClient, Signer } from "stellar-confidential-token-sdk";

import { fromHex, toHex } from "../crypto/encryption";
import { ENTRIES_PER_READ, type SealaryClient } from "./network";
import { returned, submitOperations, type Payer } from "./tx";

/** A 32-byte deployment salt from a fixed label, so addresses can be computed without a registry. */
export const saltFor = (label: string): Uint8Array => hash(label);

/** The address a contract gets when `deployer` creates it with `salt`, deployed or not. */
export function contractAddress(
  deployer: string,
  salt: Uint8Array,
  networkPassphrase: string,
): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(networkPassphrase),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(deployer).toScAddress(),
          salt,
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXdr()));
}

const instanceKey = (contractId: string): xdr.LedgerKey =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contractId).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

const codeKey = (wasmHash: Uint8Array): xdr.LedgerKey =>
  xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: wasmHash }));

/** The contract whose data `key` names. */
const contractOf = (key: xdr.LedgerKey): string =>
  Address.fromScAddress(
    xdr.expectUnionVariant(key, "contractData").contractData.contract,
  ).toString();

/** The instance in an entry that was read with {@link instanceKey}. */
function instanceOf({ val }: rpc.Api.LedgerEntryResult): xdr.ScContractInstance {
  const { contractData } = xdr.expectUnionVariant(val, "contractData");
  return xdr.expectUnionVariant(contractData.val, "scvContractInstance").instance;
}

/** Which of up to 200 `contractIds` exist. */
export async function existingContracts(
  client: ChainClient,
  contractIds: string[],
): Promise<Set<string>> {
  const { entries } = await client.server.getLedgerEntries(...contractIds.map(instanceKey));
  return new Set(entries.map(({ key }) => contractOf(key)));
}

/** Whether a contract instance exists at `contractId`. */
export async function contractExists(client: ChainClient, contractId: string): Promise<boolean> {
  const { entries } = await client.server.getLedgerEntries(instanceKey(contractId));
  return entries.length > 0;
}

const wasmHashOf = (entry: rpc.Api.LedgerEntryResult | undefined): string | null => {
  const executable = entry && instanceOf(entry).executable;
  return executable?.type === "contractExecutableWasm"
    ? toHex(executable.wasmHash.toBytes())
    : null;
};

/** The hex hash of the wasm that the contract at `contractId` runs; `null` when there is none. */
export async function contractWasmHash(
  client: ChainClient,
  contractId: string,
): Promise<string | null> {
  return wasmHashOf((await client.server.getLedgerEntries(instanceKey(contractId))).entries[0]);
}

/** What the contract at `contractId` keeps in its instance under the `DataKey` variant `name`; `null` when nothing. */
export async function instanceValue(
  client: ChainClient,
  contractId: string,
  name: string,
): Promise<xdr.ScVal | null> {
  const [entry] = (await client.server.getLedgerEntries(instanceKey(contractId))).entries;
  const storage = (entry && instanceOf(entry).storage) ?? [];
  const wanted = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name)]).toXdr("base64");
  return storage.find(({ key }) => key.toXdr("base64") === wanted)?.val ?? null;
}

/** Which of `recipients` are payroll or agent budget contracts. The token would take a payment to one, because both have a
private account, but neither can send on what it receives, so the money would be lost. */
async function spendersAmong(client: SealaryClient, recipients: string[]): Promise<Set<string>> {
  const contracts = recipients.filter((recipient) => StrKey.isValidContract(recipient));
  const { payrollWasmHash, budgetWasmHash } = client.deployment;
  const spenders = new Set<string>();
  for (let from = 0; from < contracts.length; from += ENTRIES_PER_READ) {
    const keys = contracts.slice(from, from + ENTRIES_PER_READ).map(instanceKey);
    for (const entry of (await client.server.getLedgerEntries(...keys)).entries)
      if ([payrollWasmHash, budgetWasmHash].includes(wasmHashOf(entry) ?? ""))
        spenders.add(contractOf(entry.key));
  }
  return spenders;
}

/** Throws when one of `recipients` is a payroll or agent budget contract. */
export async function refuseSpenders(client: SealaryClient, recipients: string[]): Promise<void> {
  if ((await spendersAmong(client, recipients)).size > 0) {
    throw new Error(
      "A payroll or agent budget contract cannot be paid, because it has no way to send the money on. Use the address of the person or company instead.",
    );
  }
}

const DAY_IN_LEDGERS = 17_280;

/** How long a keep-alive keeps shared entries: about 150 days, under the network's cap of about 180. */
export const KEEP_ALIVE_LEDGERS = 150 * DAY_IN_LEDGERS;

/** The entries every user depends on: each shared contract's instance and code, and the account, payroll and agent budget
code that each wallet and employer instantiates. */
export async function sharedEntries(
  client: ChainClient,
  contracts: string[],
  wasmHashes: string[],
): Promise<xdr.LedgerKey[]> {
  const keys = new Map<string, xdr.LedgerKey>();
  const add = (key: xdr.LedgerKey) => keys.set(key.toXdr("base64"), key);
  for (const contract of contracts) {
    if (!(await contractExists(client, contract)))
      throw new Error(`There is no contract at ${contract}.`);
    add(instanceKey(contract));
    const wasmHash = await contractWasmHash(client, contract);
    if (wasmHash) add(codeKey(fromHex(wasmHash)));
  }
  for (const wasmHash of wasmHashes) add(codeKey(fromHex(wasmHash)));
  return [...keys.values()];
}

/** A transaction's fee is a 32-bit stroop count (at most about 429 XLM); this leaves room for the inclusion fee. */
const MAX_RESOURCE_FEE = 4_000_000_000n;

/** The resource fee of extending `key` to live `extendTo` ledgers from now. */
async function extendFee(
  client: ChainClient,
  source: string,
  key: xdr.LedgerKey,
  extendTo: number,
): Promise<bigint> {
  const tx = new TransactionBuilder(await client.server.getAccount(source), {
    fee: BASE_FEE,
    networkPassphrase: client.cfg.networkPassphrase,
  })
    .addOperation(Operation.extendFootprintTtl({ extendTo }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly([key]).build())
    .setTimeout(60)
    .build();
  const sim = await client.server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim))
    throw new Error(`Extending a shared entry failed: ${sim.error}`);
  return BigInt(sim.minResourceFee);
}

/** Extends each of `keys` to live `ledgers` ledgers from now, paid by `signer`. Contracts pay the high rent of their code
once it has less time left than their instance, so shared code is kept far above that and users never pay for it.
Large code costs more rent than one transaction's fee can carry, so it is extended in several steps. */
export async function extendEntries(
  client: ChainClient,
  signer: Signer,
  keys: xdr.LedgerKey[],
  ledgers: number,
): Promise<void> {
  for (const key of keys) {
    for (;;) {
      const [left = 0] = await ledgersLeft(client, [key]);
      /** Ledgers keep closing, so an entry within a day of the target counts as done. */
      if (left >= ledgers - DAY_IN_LEDGERS) break;
      let extendTo = ledgers;
      while ((await extendFee(client, signer.publicKey, key, extendTo)) > MAX_RESOURCE_FEE) {
        extendTo = left + Math.floor((extendTo - left) / 2);
        if (extendTo <= left + DAY_IN_LEDGERS)
          throw new Error(
            "A day of rent for this entry is more than a transaction's fee can carry.",
          );
      }
      const footprint = new SorobanDataBuilder().setReadOnly([key]).build();
      await submitOperations(
        client,
        signer,
        [Operation.extendFootprintTtl({ extendTo })],
        "Extending a shared entry",
        { footprint },
      );
    }
  }
}

/** Ledgers left before each of `keys` expires, in the same order. */
export async function ledgersLeft(client: ChainClient, keys: xdr.LedgerKey[]): Promise<number[]> {
  const { entries, latestLedger } = await client.server.getLedgerEntries(...keys);
  const byKey = new Map(
    entries.map((e) => [
      e.key.toXdr("base64"),
      (e.liveUntilLedgerSeq ?? latestLedger) - latestLedger,
    ]),
  );
  return keys.map((key) => byKey.get(key.toXdr("base64")) ?? 0);
}

/** Creates a contract from uploaded wasm with `signer` as its deployer, in one transaction. */
export async function deployContract(
  client: ChainClient,
  signer: Payer,
  wasmHash: string,
  salt: Uint8Array,
  constructorArgs: xdr.ScVal[],
  label: string,
): Promise<string> {
  const op = Operation.createCustomContract({
    address: new Address(signer.publicKey),
    wasmHash: fromHex(wasmHash),
    salt,
    constructorArgs,
  });
  const submitted = await submitOperations(client, signer, [op], label);
  return Address.fromScVal(returned(submitted)).toString();
}
