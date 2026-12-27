/** Funds the wallets, derives each one's Sealary account and keys, lets the employer's fee wallet pay for its account, and
buys the public USDC the rest of the check spends. */
import { Address, xdr } from "@stellar/stellar-sdk";
import type { Signer } from "stellar-confidential-token-sdk";
import {
  AccountClient,
  DEPLOYMENT,
  SealaryClient,
  TESTNET,
  accessKeysFromRoot,
  accountAuth,
  actorFor,
  auditorIdOf,
  auditorKeyBytes,
  auditorOwner,
  buyUsdc,
  contractExists,
  encodeAccessCode,
  feeWallet,
  friendbot,
  invokeAs,
  secretsFromRoots,
  setUpAccount,
  tokenRoot,
  unlockAccount,
  walletBalances,
  withFeeWallet,
  type Actor,
} from "@sealary/sdk";
import { check, messageSigner, rejects, signerOf, step } from "./checks";
import { USDC, XLM, type World } from "./setup";

export type Accounts = Awaited<ReturnType<typeof setUpAccounts>>;

export async function setUpAccounts(world: World) {
  const {
    client,
    auditorRegistry,
    provers,
    unlock,
    asWallet,
    employer,
    alice,
    bob,
    carol,
    outsider,
    E,
    A,
    B,
    X,
  } = world;

  console.log("\naccounts:");
  await step("friendbot funded the wallets", () =>
    Promise.all([E, A, B, X].map((who) => friendbot(TESTNET, who))),
  );
  const fromLedger = await client.latestLedger();

  console.log("\nkeys:");
  const eSecrets = await unlock(employer);
  const eAgain = await unlock(employer);
  check(
    "secrets re-derive identically from the wallet signature",
    eSecrets.keys.sk === eAgain.keys.sk &&
      eSecrets.address === eAgain.address &&
      Buffer.from(eSecrets.signing.mlDsa.publicKey).equals(
        Buffer.from(eAgain.signing.mlDsa.publicKey),
      ),
  );
  await rejects(
    "another wallet's signature does not unlock the employer",
    /does not follow SEP-53/,
    () => unlockAccount(client, messageSigner(alice), E),
  );
  /** Any other contract address stands in for a redeployed token. */
  const eOtherToken = secretsFromRoots(
    new SealaryClient({ ...DEPLOYMENT, token: auditorRegistry }),
    {
      root: tokenRoot(eSecrets.accountRoot, auditorRegistry),
      accountRoot: eSecrets.accountRoot,
    },
    E,
  );
  check(
    "a new token keeps the account, its signing keys and access code, but not its confidential keys",
    eOtherToken.address === eSecrets.address &&
      eOtherToken.signing.ed25519.publicKey() === eSecrets.signing.ed25519.publicKey() &&
      Buffer.from(eOtherToken.signing.mlDsa.publicKey).equals(
        Buffer.from(eSecrets.signing.mlDsa.publicKey),
      ) &&
      encodeAccessCode(accessKeysFromRoot(eOtherToken.accountRoot)) ===
        encodeAccessCode(accessKeysFromRoot(eSecrets.accountRoot)) &&
      eOtherToken.keys.sk !== eSecrets.keys.sk,
  );
  const aSecrets = await unlock(alice);
  const bSecrets = await unlock(bob);
  const cSecrets = await unlock(carol);
  check(
    "each wallet gets its own Sealary account and keys",
    new Set([eSecrets, aSecrets, bSecrets, cSecrets].map(({ address }) => address)).size === 4 &&
      aSecrets.keys.sk !== bSecrets.keys.sk,
  );
  const [EC, AC, BC, CC] = [eSecrets.address, aSecrets.address, bSecrets.address, cSecrets.address];
  console.log(`  employer account ${EC}\n  alice account ${AC}\n  bob account ${BC}`);

  console.log("\naccount setup:");
  const claimAuditorId = (auditorId: number) =>
    invokeAs(
      client,
      asWallet(outsider),
      auditorRegistry,
      "register_key",
      [
        xdr.ScVal.scvU32(auditorId),
        xdr.ScVal.scvBytes(Buffer.from(auditorKeyBytes(7n))),
        new Address(X).toScVal(),
      ],
      "register_key",
    );
  const fees = feeWallet(eSecrets);
  const approvals = { count: 0 };
  const countingSigner: Signer = {
    publicKey: E,
    sign: (txXdr) => (approvals.count++, signerOf(employer).sign(txXdr)),
  };
  /** Everything the employer's account does is paid by its fee wallet, as in the app. */
  const paidByFees = (actor: Actor) => withFeeWallet(client, actor, fees, countingSigner);
  const { signer: feeSigner } = paidByFees({
    signer: countingSigner,
    account: EC,
    auth: accountAuth(eSecrets.signing, true),
  });
  const createEmployer = () => setUpAccount(client, feeSigner, eSecrets, provers.register);
  await step("the employer's fee wallet created and paid for the account", createEmployer);
  const feesLeft = (await walletBalances(client, fees.publicKey())).xlm;
  await step("creating it again does nothing", createEmployer);
  check("and costs nothing", (await walletBalances(client, fees.publicKey())).xlm === feesLeft);
  await step("alice's wallet created and paid for her account", () =>
    setUpAccount(client, signerOf(alice), aSecrets, provers.register),
  );
  check(
    "accounts are deployed at their computed addresses",
    (await Promise.all([EC, AC].map((c) => contractExists(client, c)))).every(Boolean),
  );
  check(
    "post-quantum protection is on by default",
    await new AccountClient(client, EC).isPostQuantum(),
  );
  const eAuditorId = await auditorIdOf(client, EC);
  check("employer's account owns that auditor id", (await auditorOwner(client, eAuditorId)) === EC);
  await rejects("outsider cannot claim the same id (3300)", 3300, () => claimAuditorId(eAuditorId));
  await rejects("outsider cannot rotate the employer's key (1)", 1, () =>
    invokeAs(
      client,
      asWallet(outsider),
      auditorRegistry,
      "rotate_key",
      [
        xdr.ScVal.scvU32(eAuditorId),
        xdr.ScVal.scvBytes(Buffer.alloc(64, 1)),
        new Address(X).toScVal(),
      ],
      "rotate",
    ),
  );

  const bobXlm = (await walletBalances(client, B)).xlm;
  const eActor = paidByFees(await actorFor(client, countingSigner, eSecrets));
  const aActor = await actorFor(client, signerOf(alice), aSecrets);
  const eClassic: Actor = { ...eActor, auth: accountAuth(eSecrets.signing, false) };

  console.log("\nusdc:");
  await rejects(
    "buying more than the wallet's XLM can pay for is refused",
    /and the wallet has/,
    () => buyUsdc(client, signerOf(employer), USDC(100_000), XLM(1_000_000)),
  );
  await rejects("and so is a price above the limit", /more than the limit/, () =>
    buyUsdc(client, signerOf(employer), USDC(1000), XLM(1)),
  );
  await step("the employer's wallet bought 1,000 of Circle's test USDC with XLM", () =>
    buyUsdc(client, signerOf(employer), USDC(1000), XLM(5000)),
  );
  check("employer holds 1,000 public USDC", (await walletBalances(client, E)).usdc === USDC(1000));
  await step(
    "the outsider's wallet bought 1 USDC and got its trustline in the same transaction",
    () => buyUsdc(client, signerOf(outsider), USDC(1), XLM(5)),
  );
  check("the outsider holds 1 public USDC", (await walletBalances(client, X)).usdc === USDC(1));

  return {
    fromLedger,
    eSecrets,
    aSecrets,
    bSecrets,
    cSecrets,
    EC,
    AC,
    BC,
    CC,
    fees,
    approvals,
    eActor,
    aActor,
    eClassic,
    bobXlm,
  };
}
