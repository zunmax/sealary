/** Employees sign in: alice pays from her own wallet, bob and carol go through the relayer, and the company hands its reading
key to each who joined. Joining creates no account and cannot be faked by another wallet. */
import {
  LOG_START,
  SEALED_KEY_BYTES,
  contractExists,
  emptyJoinedLog,
  emptySalaryLog,
  invokeAs,
  join,
  joinArgs,
  keyHandOver,
  openReadingKeyText,
  readSalaryLog,
  readingKeyText,
  relayJoin,
  relayReadingKeys,
  signPaymentCode,
  syncJoined,
  syncSalaries,
  withReadingKey,
  type AccountSecrets,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, messageSigner, rejects, signerOf, step } from "./checks";
import { USDC, type World } from "./setup";

export type Joined = Awaited<ReturnType<typeof verifyJoining>>;

export async function verifyJoining(world: World, ctx: Accounts) {
  const { history, claimOf, client, relayerUrl, token, asWallet } = world;
  const { alice, bob, carol, outsider, A, B, C, X } = world;
  const { eSecrets, EC, aSecrets, bSecrets, cSecrets, BC, CC } = ctx;

  console.log("\njoining:");
  const unread = await syncSalaries(history, aSecrets, emptySalaryLog());
  check(
    "alice's browser cannot tell yet which of the waiting salaries is hers",
    unread.salaries.length === 0 && unread.unclaimed >= 2 && unread.missing === 0,
  );
  const linkKey = given(
    openReadingKeyText(readingKeyText(eSecrets.root, EC, A)),
    "the key of her salary link",
  );
  const withLink = await syncSalaries(history, aSecrets, withReadingKey(emptySalaryLog(), linkKey));
  check(
    "with the salary link from her company she sees her 3 USDC at once",
    withLink.salaries.map(({ amount }) => amount).join() === `${USDC(3)}`,
  );
  await rejects("but she cannot claim before she joined", /Sign in again first/, () =>
    claimOf(aSecrets, withLink),
  );
  const { position: beforeJoining } = await readSalaryLog(history, LOG_START);
  const aliceCode = await signPaymentCode(client, messageSigner(alice), aSecrets);
  const bobCode = await signPaymentCode(client, messageSigner(bob), bSecrets);
  await step("alice joined with a fee from her own wallet", () =>
    join(client, signerOf(alice), aliceCode),
  );
  await rejects("nobody joins twice (5)", 5, () => join(client, signerOf(alice), aliceCode));
  await step("bob joined through the relayer", () => relayJoin(relayerUrl, bobCode));
  const amountsOf = async (secrets: AccountSecrets) =>
    (await syncSalaries(history, secrets, emptySalaryLog())).salaries.map(({ amount }) => amount);
  check(
    "he sees his 1.5 USDC at once, and the company did nothing for it",
    (await amountsOf(bSecrets)).join() === `${USDC(1.5)}`,
  );
  await step("doing it again changes nothing", () => relayJoin(relayerUrl, bobCode));
  await step("so did carol, whose wallet is not on Stellar", async () =>
    relayJoin(relayerUrl, await signPaymentCode(client, messageSigner(carol), cSecrets)),
  );
  const fakeCode = { ...bobCode, wallet: X };
  await rejects(
    "the relayer refuses a code that the wallet did not sign",
    /did not sign this payment code/,
    () => relayJoin(relayerUrl, fakeCode),
  );
  await rejects("and so does the token", /Error\(Crypto/, () =>
    invokeAs(client, asWallet(outsider), token, "join", joinArgs(fakeCode), "join"),
  );
  const otherRoot = { owner: B, accountRoot: aSecrets.accountRoot };
  await relayJoin(relayerUrl, await signPaymentCode(client, messageSigner(bob), otherRoot));
  const joined = await syncJoined(history, emptyJoinedLog());
  check(
    "not even his wallet can replace bob's code with another one",
    joined.codes[B]?.code === bobCode.code,
  );
  check(
    "joining creates no account",
    !(await contractExists(client, BC)) && !(await contractExists(client, CC)),
  );
  /** Alice did not use the relayer to join, so it has to notice by itself, which it tries every 30 seconds. */
  const handOverEnd = Date.now() + 90_000;
  let aliceSees = await amountsOf(aSecrets);
  while (aliceSees.length === 0 && Date.now() < handOverEnd) {
    await new Promise((r) => setTimeout(r, 3000));
    aliceSees = await amountsOf(aSecrets);
  }
  check(
    "alice, who joined on her own, sees her 3 USDC without the company too",
    aliceSees.join() === `${USDC(3)}`,
  );
  const carolBefore = await syncSalaries(history, cSecrets, emptySalaryLog());
  const { entries: sinceJoining } = await readSalaryLog(history, beforeJoining);
  /** Everyone on testnet shares the token, and a company without the relayer passes on any number of keys. So this looks for a
  full round after each join, and not at the size of every entry. */
  const roundFollows = (who: string) => {
    const joinedAt = sinceJoining.findIndex(
      (entry) => entry.kind === "join" && entry.signed.wallet === who,
    );
    return sinceJoining.some(
      (entry, at) =>
        joinedAt >= 0 &&
        at > joinedAt &&
        entry.kind === "keys" &&
        entry.sealed.length === 8 * SEALED_KEY_BYTES,
    );
  };
  check(
    "carol got no key, and what went out for her looks like what went out for bob",
    carolBefore.readingKeys.length === 0 && [B, C].every(roundFollows),
  );
  const staff = [A, B, C, X];
  const { due, notJoined } = await keyHandOver(history, eSecrets, staff, joined);
  check(
    "the company owes its own key to the three who joined",
    due.size === 3 && [A, B, C].every((who) => due.has(who)) && [...notJoined].join() === X,
  );
  await step("the relayer took the three keys", () =>
    relayReadingKeys(relayerUrl, [...due.values()]),
  );
  /** They go out in the next round, about 30 seconds later. */
  const roundEnd = Date.now() + 90_000;
  const keysOwed = async () =>
    keyHandOver(history, eSecrets, staff, await syncJoined(history, joined));
  let handedOver = await keysOwed();
  while (handedOver.due.size > 0 && Date.now() < roundEnd) {
    await new Promise((r) => setTimeout(r, 3000));
    handedOver = await keysOwed();
  }
  check(
    "the company sees that it owes none any more",
    handedOver.due.size === 0 && [A, B, C].every((who) => handedOver.passed.has(who)),
  );

  return { aliceCode, linkKey, unread };
}
