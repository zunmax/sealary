/** Moves the fees that the token and the bridge have collected to their treasury. The contracts allow no other
destination, so a fresh Friendbot-funded key that exists only in memory can do it. */
import { Keypair, Operation, scValToNative } from "@stellar/stellar-sdk";
import { keypairSigner } from "stellar-confidential-token-sdk";
import { SealaryClient, decimalAmount, friendbot, returned, submitOperations } from "@sealary/sdk";

const client = new SealaryClient();
const payer = Keypair.random();
await friendbot(client.network, payer.publicKey());
const signer = keypairSigner(payer.secret(), client.network.passphrase);

const { token, bridge } = client.deployment;
for (const [name, contract] of Object.entries({ token, bridge: bridge.contract })) {
  const collect = Operation.invokeContractFunction({
    contract,
    function: "collect_fees",
    args: [],
  });
  const submitted = await submitOperations(client, signer, [collect], "Collecting the fees");
  const fees = scValToNative(returned(submitted)) as bigint;
  console.log(`moved ${decimalAmount(fees)} USDC from the ${name} to the treasury`);
}
