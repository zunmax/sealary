/** Deploys the bridge contract, which receives USDC from other chains, and writes it into `testnet.json`. The fees go to
the treasury named there for as long as the contract exists. The deployer is a fresh Friendbot-funded key that exists
only in memory and keeps no rights over the contract. */
import { writeFileSync } from "node:fs";
import { Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { keypairSigner } from "stellar-confidential-token-sdk";
import {
  KEEP_ALIVE_LEDGERS,
  SealaryClient,
  extendEntries,
  friendbot,
  sharedEntries,
} from "@sealary/sdk";

import { DEPLOYMENT_FILE, addr, create, repo, struct, upload } from "./contracts";

/** Circle's contract on Stellar testnet, as listed on developers.circle.com/cctp/references/stellar-contracts. */
const MESSAGE_TRANSMITTER = "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY";
/** 0.1% of what arrives, and at least 0.2 USDC. */
const FEE_BPS = 10;
const MIN_FEE = 2_000_000n;

const client = new SealaryClient();
const { treasury, underlying } = client.deployment;

const deployer = Keypair.random();
await friendbot(client.network, deployer.publicKey());
const signer = keypairSigner(deployer.secret(), client.network.passphrase);

const config = struct({
  fee_bps: xdr.ScVal.scvU32(FEE_BPS),
  min_fee: nativeToScVal(MIN_FEE, { type: "i128" }),
  transmitter: addr(MESSAGE_TRANSMITTER),
  treasury: addr(treasury),
  usdc: addr(underlying),
});
const wasmHash = await upload(
  client,
  signer,
  repo("contracts/target/wasm32v1-none/release/sealary_bridge.wasm"),
);
const contract = await create(client, signer, wasmHash, [config]);
console.log(`bridge ${contract}, fees go to ${treasury}`);

const bridge = {
  contract,
  transmitter: MESSAGE_TRANSMITTER,
  feeBps: FEE_BPS,
  minFee: MIN_FEE.toString(),
};
writeFileSync(DEPLOYMENT_FILE, `${JSON.stringify({ ...client.deployment, bridge }, null, 2)}\n`);
console.log(`wrote ${DEPLOYMENT_FILE}`);

await extendEntries(
  client,
  signer,
  await sharedEntries(client, [contract], []),
  KEEP_ALIVE_LEDGERS,
);
