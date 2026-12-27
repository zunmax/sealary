/** Keeps the testnet deployment alive: extends the shared contracts, the verifier's keys and the code of every contract
users run to about 150 days, so no user transaction ever carries their rent. Run it again before the printed days run
out. Paid by a fresh Friendbot-funded key that exists only in memory. */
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
const keys = [...(await sharedEntries(client, contracts, codes)), ...verifierKeys(verifier)];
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
  /** The verifier stores each key under a name and a number; everything else here is a contract's instance. */
  if (name.type === "scvVec")
    return `key ${(scValToNative(name) as (string | number)[]).join(" ")}`;
  return `instance ${Address.fromScAddress(contract).toString().slice(0, 8)}`;
}

keys.forEach((key, i) => {
  console.log(`${nameOf(key).padEnd(18)} ${days(before[i])} -> ${days(after[i])} days`);
});
/** Contracts extend their code themselves once it has under 30 days left, so the next run must come before that. */
console.log(`Run again within ${Math.floor(Math.min(...after) / DAY_IN_LEDGERS) - 30} days.`);
