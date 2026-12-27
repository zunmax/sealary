import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Address, Operation, hash, xdr } from "@stellar/stellar-sdk";
import { CIRCUIT_TYPE, type ChainClient, type Signer } from "stellar-confidential-token-sdk";
import {
  SALARIES_PER_TRANSACTION,
  contractAddress,
  returned,
  submitOperations,
  toHex,
} from "@sealary/sdk";

/** An absolute path from one relative to the repository. */
export const repo = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

/** The deployment file that the apps read. */
export const DEPLOYMENT_FILE = repo("packages/sdk/src/deployments/testnet.json");

/** The circuit type of each verification key that the token SDK ships. Clawback is left out, since the token has none. */
export const STANDARD_KEYS = {
  register: CIRCUIT_TYPE.Register,
  withdraw: CIRCUIT_TYPE.Withdraw,
  transfer: CIRCUIT_TYPE.Transfer,
  spender_transfer: CIRCUIT_TYPE.SpenderTransfer,
  set_spender: CIRCUIT_TYPE.SetSpender,
};

/** Every number of salaries that one proof can pay; the verifier has a key for each. */
export const SALARY_COUNTS = Array.from({ length: SALARIES_PER_TRANSACTION }, (_, i) => i + 1);

export const addr = (a: string): xdr.ScVal => new Address(a).toScVal();

/** A contract struct, which is a map with its keys in alphabetical order. */
export const struct = (fields: Record<string, xdr.ScVal>): xdr.ScVal =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .flatMap((name) => {
        const val = fields[name];
        return val ? [new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val })] : [];
      }),
  );

/** Where the verifier at `verifier` stores its keys. Every proof reads one, so they are kept alive like the contracts. */
export function verifierKeys(verifier: string): xdr.LedgerKey[] {
  const stored = (kind: "Standard" | "Salaries" | "Claim", ...ids: number[]) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(verifier).toScAddress(),
        key: xdr.ScVal.scvVec([
          xdr.ScVal.scvSymbol(kind),
          ...ids.map((id) => xdr.ScVal.scvU32(id)),
        ]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
  return [
    ...Object.values(STANDARD_KEYS).map((circuitType) => stored("Standard", circuitType)),
    ...SALARY_COUNTS.map((count) => stored("Salaries", count)),
    stored("Claim"),
  ];
}

/** Uploads the contract at `path` and returns the hash of its code. */
export async function upload(
  client: ChainClient,
  signer: Signer,
  path: string,
): Promise<Uint8Array> {
  const wasm = readFileSync(path);
  const submitted = await submitOperations(
    client,
    signer,
    [Operation.uploadContractWasm({ wasm })],
    `Uploading ${path}`,
  );
  const wasmHash = hash(wasm);
  /** The apps trust what a deployment names, so an answer of the server never ends up in one unchecked. */
  const uploaded = xdr.expectUnionVariant(returned(submitted), "scvBytes").bytes.value;
  if (toHex(uploaded) !== toHex(wasmHash))
    throw new Error(`The server named another code than that of ${path}. Deploy again.`);
  return wasmHash;
}

/** Creates a contract from uploaded code and returns its address. */
export async function create(
  client: ChainClient,
  signer: Signer,
  wasmHash: Uint8Array,
  args: xdr.ScVal[],
): Promise<string> {
  const salt = randomBytes(32);
  const op = Operation.createCustomContract({
    address: new Address(signer.publicKey),
    wasmHash,
    constructorArgs: args,
    salt,
  });
  const submitted = await submitOperations(client, signer, [op], "Creating a contract");
  const contract = contractAddress(signer.publicKey, salt, client.cfg.networkPassphrase);
  if (Address.fromScVal(returned(submitted)).toString() !== contract)
    throw new Error(
      "The server named another address than that of the new contract. Deploy again.",
    );
  return contract;
}
