/** The employer turns post-quantum protection off and on again; while it is off Ed25519 alone authorizes the account, and
with it on the hybrid signature is required. */
import { xdr } from "@stellar/stellar-sdk";
import {
  AccountClient,
  DEPLOYMENT,
  actorFor,
  deposit,
  depositFee,
  feeCredit,
  merge,
  type Actor,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, rejects, signerOf, step } from "./checks";
import type { Deposit } from "./deposit";
import { SALARY_FEE, USDC, type World } from "./setup";

export async function verifyPostQuantumSwitch(
  world: World,
  ctx: Accounts & Deposit,
): Promise<void> {
  const { client, employer } = world;
  const { eActor, eSecrets, eClassic, EC, eEngine } = ctx;

  console.log("\npost-quantum switch:");
  const account = new AccountClient(client, EC);
  await step("employer turned post-quantum protection off", () =>
    account.setPostQuantum(eActor, eSecrets.signing, false),
  );
  check("the account no longer requires ML-DSA", !(await account.isPostQuantum()));
  const mlDsaPart = (actor: Actor) =>
    xdr
      .expectUnionVariant(actor.auth(new Uint8Array(32)), "scvMap")
      .map?.find(({ key }) => key.value === "ml_dsa")?.val.type;
  check(
    "the SDK now signs with Ed25519 only",
    mlDsaPart(await actorFor(client, signerOf(employer), eSecrets)) === "scvVoid",
  );
  await step("deposited 0.5 USDC", () => deposit(client, signerOf(employer), EC, USDC(0.5)));
  await step("Ed25519 alone now authorizes the account", () => merge(client, eClassic));
  await step("employer turned post-quantum protection back on", () =>
    account.setPostQuantum(eClassic, eSecrets.signing, true),
  );
  check("the account requires ML-DSA again", await account.isPostQuantum());
  check(
    "the SDK signs with ML-DSA again",
    mlDsaPart(await actorFor(client, signerOf(employer), eSecrets)) === "scvBytes",
  );
  await step("deposited 0.5 USDC more", () => deposit(client, signerOf(employer), EC, USDC(0.5)));
  await rejects("Ed25519 alone is refused again", /Error\(Auth/, () => merge(client, eClassic));
  await step("the hybrid signature still works", () => merge(client, eActor));
  check(
    "both deposits arrived in full, because the salary fees covered theirs",
    (await eEngine.sync()).spendable.v === USDC(14.1),
  );
  check(
    "0.25% of each came off what the salary fees count for",
    (await feeCredit(client, EC)) === 2n * SALARY_FEE - 2n * depositFee(DEPLOYMENT, USDC(0.5), 0n),
  );
}
