/** Each employee's browser finds the salary that is theirs and proves it to the token; the relayer adds bob's and refuses to
create an account for anyone else. Alice unshields some of hers and sends it to her wallet. */
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";
import {
  FREE_PER_SALARY,
  actorFor,
  addSalary,
  claimableNumber,
  contractBalances,
  contractExists,
  emptySalaryLog,
  ensureUsdcTrustline,
  freeTransactions,
  invokeAs,
  openPaymentCode,
  relayNewAccount,
  relaySalary,
  sealPassedKey,
  sendPublic,
  syncSalaries,
  walletBalances,
  withdraw,
  type Actor,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, signerOf, step } from "./checks";
import type { Deposit } from "./deposit";
import type { Joined } from "./joining";
import type { RunOpened } from "./payroll-run";
import { USDC, type World } from "./setup";

export type Salaries = Awaited<ReturnType<typeof verifySalaries>>;

export async function verifySalaries(world: World, ctx: Accounts & Deposit & RunOpened & Joined) {
  const { history, claimOf, createViaRelayer, client, relayerUrl, token } = world;
  const { alice, bob, outsider, unlock, asWallet, posingAs, A, B, provers } = world;
  const { aSecrets, bSecrets, aActor, eActor, aEngine, bEngine, AC, BC, EC, bobXlm } = ctx;
  const { aliceLock, unread, aliceCode } = ctx;

  console.log("\nsalaries:");
  let aliceFound = await syncSalaries(history, aSecrets, unread);
  const [found] = aliceFound.salaries;
  check(
    "alice's browser finds her 3 USDC, even those paid before she joined",
    aliceFound.salaries.length === 1 &&
      found?.amount === USDC(3) &&
      found.company === EC &&
      found.added === null,
  );
  check("no server left out a salary", aliceFound.missing === 0);
  const xSecrets = await unlock(outsider);
  check(
    "the outsider's browser finds none",
    (await syncSalaries(history, xSecrets, emptySalaryLog())).salaries.length === 0,
  );
  const aliceClaim = await step("alice proved that one of the salaries is hers", () =>
    claimOf(aSecrets, aliceFound),
  );
  const claimBytes = Buffer.from(aliceClaim.toXdr());
  check(
    "the claim names neither her wallet, nor the company, nor the salary's lock",
    ![
      Buffer.from(alice.rawPublicKey()),
      Buffer.from(StrKey.decodeContract(EC)),
      Buffer.from(aliceLock, "hex"),
    ].some((secret) => claimBytes.includes(secret)),
  );
  check(
    "the token would take it for her account and for no other",
    (await claimableNumber(client, AC, aliceClaim)) !== null &&
      (await claimableNumber(client, EC, aliceClaim)) === null,
  );
  const rawClaim = (actor: Actor, account: string) =>
    invokeAs(client, actor, token, "claim", [new Address(account).toScVal(), aliceClaim], "claim");
  await rejects("nobody else can add it to her account", /Error\(Auth/, async () =>
    rawClaim(await posingAs(outsider, AC), AC),
  );
  await rejects("nobody can add it to their own account (6)", 6, () => rawClaim(eActor, EC));
  await step("alice added it to her account", () => addSalary(client, aActor, aliceClaim));
  check("her 3 USDC are spendable", (await aEngine.sync()).spendable.v === USDC(3));
  await rejects("it cannot be added twice (7)", 7, () => addSalary(client, aActor, aliceClaim));
  aliceFound = await syncSalaries(history, aSecrets, aliceFound);
  check(
    "her browser then knows where it went, and finds nothing twice",
    aliceFound.salaries.length === 1 && aliceFound.salaries[0]?.added?.account === AC,
  );

  const alicePaymentCode = given(openPaymentCode(aliceCode.code), "alice's payment code");
  const planted = await Promise.all(
    [1n, 2n, 3n].map((readingKey) => sealPassedKey(alicePaymentCode, { company: EC, readingKey })),
  );
  await step("the outsider passed on made-up keys in the company's name", () =>
    invokeAs(
      client,
      asWallet(outsider),
      token,
      "pass_keys",
      [xdr.ScVal.scvBytes(Buffer.concat(planted))],
      "pass_keys",
    ),
  );
  const alicePlanted = await syncSalaries(history, aSecrets, aliceFound);
  check(
    "alice's browser ignores them, since it knows what opens this company's salaries",
    alicePlanted.seen > aliceFound.seen &&
      alicePlanted.readingKeys.length === aliceFound.readingKeys.length &&
      alicePlanted.salaries.length === 1,
  );

  check("bob was paid without having an account", !(await contractExists(client, BC)));
  const bobClaim = await claimOf(bSecrets, await syncSalaries(history, bSecrets, emptySalaryLog()));
  const refusedAccount = (name: string, claim: xdr.ScVal) =>
    rejects(name, /only when a paid salary waits for it/, () =>
      relayNewAccount(client, relayerUrl, xSecrets, claim, provers.register),
    );
  await refusedAccount("the relayer creates no account for a salary of someone else", bobClaim);
  /** Bob's own keys prove that his salary goes to another account. */
  const bobForOther = await claimOf(
    { ...xSecrets, owner: B, accountRoot: bSecrets.accountRoot },
    await syncSalaries(history, bSecrets, emptySalaryLog()),
  );
  await createViaRelayer("bob's account, once he had a salary to add", bSecrets, bobClaim);
  await refusedAccount("the same salary does not create a second account", bobForOther);
  const relayedBob = {
    client,
    relayerUrl,
    actor: await actorFor(client, signerOf(bob), bSecrets),
    secrets: bSecrets,
    engine: bEngine,
  };
  await step("the relayer added bob's salary", () => relaySalary(relayedBob, bobClaim));
  check("his 1.5 USDC are spendable", (await bEngine.sync()).spendable.v === USDC(1.5));
  const bobFree = () => freeTransactions(relayerUrl, BC);
  check("the salary brought him 5 free transactions", (await bobFree()) === FREE_PER_SALARY);
  await rejects("it cannot be added through the relayer twice (7)", 7, () =>
    relaySalary(relayedBob, bobClaim),
  );
  check("and he got no more free transactions", (await bobFree()) === FREE_PER_SALARY);
  check(
    "his wallet has paid nothing for all this",
    (await walletBalances(client, B)).xlm === bobXlm,
  );

  await step("alice unshielded 1 USDC with a fee from her own wallet", () =>
    withdraw(client, aActor, aEngine, aSecrets, AC, USDC(1), provers.withdraw),
  );
  check(
    "it stays in her Sealary account as public USDC",
    (await contractBalances(client, AC)).USDC === USDC(1) &&
      (await walletBalances(client, A)).usdc === 0n,
  );
  check("alice keeps 2 USDC private", (await aEngine.sync()).spendable.v === USDC(2));
  await rejects(
    "USDC cannot be sent to a wallet with no USDC trustline",
    /Add its USDC trustline first/,
    () => sendPublic(client, aActor, "USDC", B, USDC(1)),
  );
  await step("alice's wallet added a USDC trustline", () =>
    ensureUsdcTrustline(client, signerOf(alice)),
  );
  await step("alice sent the 1 USDC on to her wallet", () =>
    sendPublic(client, aActor, "USDC", A, USDC(1)),
  );
  check("alice's wallet holds 1 public USDC", (await walletBalances(client, A)).usdc === USDC(1));

  return { aliceFound, relayedBob, bobFree };
}
