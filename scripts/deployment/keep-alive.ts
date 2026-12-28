/** Keeps the testnet deployment alive: extends the shared contracts, the token's lists, the verifier's keys and the code of
every contract users run to about 150 days, so that user transactions do not carry their rent. Run it again before the
printed days run out. Paid by a fresh Friendbot-funded key that exists only in memory. */
import { Address, Keypair, scValToNative, xdr } from "@stellar/stellar-sdk";
import { keypairSigner } from "stellar-confidential-token-sdk";
import {
  KEEP_ALIVE_LEDGERS,
  SealaryClient,
  extendEntries,
  friendbot,
  ledgersLeft,
  sharedEntries,
  toHex,
} from "@sealary/sdk";

import { verifierKeys } from "./contracts";

const DAY_IN_LEDGERS = 17_280;
const days = (ledgers = 0) => (ledgers / DAY_IN_LEDGERS).toFixed(1);

/** What the token stores for everyone: its two lists of people and salaries, their latest roots, and its totals. */
function tokenKeys(token: string): xdr.LedgerKey[] {
  const stored = (kind: "List" | "Roots" | "Totals", ...ids: number[]) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(token).toScAddress(),
        key: xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol(kind),
          ...ids.map((id) => xdr.ScVal.scvU32(id)),
        ]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
  return [
    stored("List", 0),
    stored("List", 1),
    stored("Roots", 0),
    stored("Roots", 1),
    stored("Totals"),
  ];
}

const client = new SealaryClient();
const payer = Keypair.random();
await friendbot(client.network, payer.publicKey());

const {
  token,
  verifier,
  auditorRegistry,
  accountFactory,
  underlying,
  bridge,
  accountWasmHash,
  payrollWasmHash,
  budgetWasmHash,
} = client.deployment;
const codes = [accountWasmHash, payrollWasmHash, budgetWasmHash];
const contracts = [token, verifier, auditorRegistry, accountFactory, underlying, bridge.contract];
const listed = tokenKeys(token);
const listedLeft = await ledgersLeft(client, listed);
const keys = [
  ...(await sharedEntries(client, contracts, codes)),
  ...verifierKeys(verifier),
  /** An entry that does not exist yet, or is archived, cannot be extended. The next call that uses it restores it. */
  ...listed.filter((_, i) => (listedLeft[i] ?? 0) > 0),
];
const before = await ledgersLeft(client, keys);
await extendEntries(
  client,
  keypairSigner(payer.secret(), client.network.passphrase),
  keys,
  KEEP_ALIVE_LEDGERS,
);
const after = await ledgersLeft(client, keys);

function nameOf(key: xdr.LedgerKey): string {
  if (key.type === "contractCode")
    return `code ${toHex(key.contractCode.hash.toBytes()).slice(0, 12)}`;
  const { contract, key: name } = xdr.expectUnionVariant(key, "contractData").contractData;
  /** The token and the verifier store each key under a name and often a number; everything else here is a contract's
  instance. */
  if (name.type === "scvVec")
    return `key ${(scValToNative(name) as (string | number)[]).join(" ")}`;
  return `instance ${Address.fromScAddress(contract).toString().slice(0, 8)}`;
}

keys.forEach((key, i) => {
  console.log(`${nameOf(key).padEnd(18)} ${days(before[i])} -> ${days(after[i])} days`);
});
/** Contracts extend their code themselves once it has under 30 days left, so the next run must come before that. */
console.log(`Run again within ${Math.floor(Math.min(...after) / DAY_IN_LEDGERS) - 30} days.`);
