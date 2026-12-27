/** Deploys a Sealary stack to Stellar testnet. Its fees go to the Stellar address in `TREASURY` for as long as the token
exists. The deployer is a fresh Friendbot-funded key that exists only in memory, and the token has no administrator, so
nobody can freeze or take back cUSDC. Circle can still freeze the USDC itself. */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Asset, Keypair, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { CircuitProver, keypairSigner } from "stellar-confidential-token-sdk";
import {
  KEEP_ALIVE_LEDGERS,
  SalariesProver,
  SealaryClient,
  extendEntries,
  friendbot,
  invokeAs,
  sharedEntries,
  toHex,
  walletActor,
  walletBalances,
  type Deployment,
} from "@sealary/sdk";
import { claimCircuit, spenderTransferCircuit } from "@sealary/sdk/circuits";

import {
  DEPLOYMENT_FILE,
  SALARY_COUNTS,
  STANDARD_KEYS,
  addr,
  create,
  repo,
  struct,
  upload,
  verifierKeys,
} from "./contracts";

/** Circle's USDC on Stellar testnet, as listed on developers.circle.com/stablecoins/usdc-contract-addresses. */
const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };

/** What a company pays for each salary, in stroops: 0.2 USDC. The token takes it off the company's next deposit fees. */
const SALARY_FEE = 2_000_000n;
/** The fee on USDC that enters a private balance, in hundredths of a percent: 0.25%. */
const DEPOSIT_FEE_BPS = 25;
/** When a company may take back the salary of someone who never signed in, in seconds: a year. */
const TAKE_BACK_AFTER = 365 * 86_400;

const wasm = (contract: string) =>
  repo(`contracts/target/wasm32v1-none/release/sealary_${contract}.wasm`);

const treasury = process.env.TREASURY ?? "";
if (!StrKey.isValidEd25519PublicKey(treasury))
  throw new Error("Set TREASURY to the Stellar address (G...) that should receive the fees.");

const client = new SealaryClient();
const { passphrase } = client.network;
if (!(await walletBalances(client, treasury)).hasTrustline)
  throw new Error("This treasury cannot hold Circle's USDC yet. Add its USDC trustline first.");

const deployer = Keypair.random();
const signer = keypairSigner(deployer.secret(), passphrase);
const ME = deployer.publicKey();
await friendbot(client.network, ME);
console.log(`deployer ${ME} (in memory only)`);
const fromLedger = await client.latestLedger();

const verifier = await create(client, signer, await upload(client, signer, wasm("verifier")), [
  addr(ME),
]);
console.log(`verifier ${verifier}`);
async function addKey(
  method: "add_key" | "add_salaries_key" | "add_claim_key",
  ids: number[],
  key: Uint8Array,
  name: string,
): Promise<void> {
  const args = [...ids.map((id) => xdr.ScVal.scvU32(id)), xdr.ScVal.scvBytes(key)];
  await invokeAs(client, walletActor(signer), verifier, method, args, `Adding the key of ${name}`);
  console.log(`  key of ${name}`);
}
for (const [name, circuitType] of Object.entries(STANDARD_KEYS)) {
  const file = import.meta.resolve(`stellar-confidential-token-sdk/circuits/vks/${name}.vk.bin`);
  await addKey("add_key", [circuitType], readFileSync(fileURLToPath(file)), name);
}
const salaries = new SalariesProver(spenderTransferCircuit);
for (const count of SALARY_COUNTS) {
  const name = `${count} ${count === 1 ? "salary" : "salaries"}`;
  await addKey("add_salaries_key", [count], await salaries.verificationKey(count), name);
}
await salaries.destroy();
const claims = new CircuitProver(claimCircuit, { zk: true });
await addKey("add_claim_key", [], await claims.verificationKey(), "a claim");
await claims.destroy();

/** The registry lets only contracts with this code send a payment with an auditor key that was replaced. */
const payrollWasm = await upload(client, signer, wasm("payroll"));
const payrollWasmHash = toHex(payrollWasm);
console.log(`payroll wasm ${payrollWasmHash}`);

const auditorRegistry = await create(
  client,
  signer,
  await upload(client, signer, wasm("auditor_registry")),
  [xdr.ScVal.scvBytes(payrollWasm)],
);
console.log(`auditor registry ${auditorRegistry}`);

const underlying = new Asset(USDC.code, USDC.issuer).contractId(passphrase);
console.log(`usdc ${USDC.code}:${USDC.issuer} -> ${underlying}`);

const token = await create(client, signer, await upload(client, signer, wasm("token")), [
  struct({
    underlying: addr(underlying),
    verifier: addr(verifier),
    auditor_registry: addr(auditorRegistry),
    treasury: addr(treasury),
    salary_fee: nativeToScVal(SALARY_FEE, { type: "i128" }),
    deposit_fee_bps: xdr.ScVal.scvU32(DEPOSIT_FEE_BPS),
    take_back_after: nativeToScVal(BigInt(TAKE_BACK_AFTER), { type: "u64" }),
  }),
]);
console.log(`token ${token}, fees go to ${treasury}`);

const accountWasm = await upload(client, signer, wasm("account"));
const accountWasmHash = toHex(accountWasm);
console.log(`account wasm ${accountWasmHash}`);

const accountFactory = await create(
  client,
  signer,
  await upload(client, signer, wasm("account_factory")),
  [xdr.ScVal.scvBytes(accountWasm), addr(token), addr(auditorRegistry)],
);
console.log(`account factory ${accountFactory}`);

const budgetWasmHash = toHex(await upload(client, signer, wasm("budget")));
console.log(`agent budget wasm ${budgetWasmHash}`);

const deployment: Deployment = {
  token,
  verifier,
  auditorRegistry,
  underlying,
  usdc: USDC,
  accountFactory,
  accountWasmHash,
  payrollWasmHash,
  budgetWasmHash,
  treasury,
  salaryFee: SALARY_FEE.toString(),
  depositFeeBps: DEPOSIT_FEE_BPS,
  takeBackAfter: TAKE_BACK_AFTER,
  /** The bridge only handles Circle's USDC, so it does not depend on the contracts deployed here. */
  bridge: client.deployment.bridge,
  fromLedger,
};
writeFileSync(DEPLOYMENT_FILE, `${JSON.stringify(deployment, null, 2)}\n`);
console.log(`wrote ${DEPLOYMENT_FILE}`);

/** Fresh uploads live about 7 days; without this the first users would pay the code's rent. */
const shared = [
  ...(await sharedEntries(
    client,
    [token, verifier, auditorRegistry, accountFactory, underlying],
    [accountWasmHash, payrollWasmHash, budgetWasmHash],
  )),
  ...verifierKeys(verifier),
];
await extendEntries(client, signer, shared, KEEP_ALIVE_LEDGERS);
console.log(`extended ${shared.length} shared entries; run pnpm keep-alive again within 120 days`);
