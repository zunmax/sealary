/** Four fresh wallets join in the same moment, so all but one are simulated against a different waiting list than they land
with, and the token settles them regardless. */
import { Keypair } from "@stellar/stellar-sdk";
import { TESTNET, friendbot, join, signPaymentCode } from "@sealary/sdk";
import { given, messageSigner, signerOf, step } from "./checks";
import type { World } from "./setup";

export async function verifyConcurrentJoins(world: World): Promise<void> {
  const { client } = world;

  console.log("\nat the same moment:");
  /** Each is simulated before the others are in a ledger, so all but one meet another list than they were simulated with. */
  const crowd = Array.from({ length: 4 }, () => Keypair.random());
  const crowdCodes = await Promise.all(
    crowd.map((who) =>
      signPaymentCode(client, messageSigner(who), {
        owner: who.publicKey(),
        accountRoot: crypto.getRandomValues(new Uint8Array(64)),
      }),
    ),
  );
  for (const who of crowd) await friendbot(TESTNET, who.publicKey());
  await step("four people joined at once, each with a fee from their own wallet", () =>
    Promise.all(
      crowdCodes.map((code, i) => join(client, signerOf(given(crowd[i], "a wallet")), code)),
    ),
  );
}
