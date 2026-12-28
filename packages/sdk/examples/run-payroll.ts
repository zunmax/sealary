/** One private payroll run on Stellar testnet, from two new wallets to a paid salary. Every key lives in memory only.
Pass another `Deployment` and `Network` to `SealaryClient` to use your own contracts. */
import { Keypair, xdr } from "@stellar/stellar-sdk";
import {
  AccountEngine,
  PayrollClient,
  SalariesProver,
  SealaryClient,
  actorFor,
  addSalary,
  buyUsdc,
  deployPayroll,
  deposit,
  emptyJoinedLog,
  emptySalaryLog,
  friendbot,
  invokeAs,
  joinArgs,
  keyHandOver,
  merge,
  proveClaim,
  setUpAccount,
  signPaymentCode,
  syncJoined,
  syncSalaries,
  unlockAccount,
  type AccountSecrets,
  type MessageSigner,
} from "@sealary/sdk";
import {
  claimCircuit,
  registerCircuit,
  setSpenderCircuit,
  spenderTransferCircuit,
} from "@sealary/sdk/circuits";
import { CircuitProver, MemoryStore, keypairSigner, type Signer } from "@sealary/sdk/token";

/** USDC has 7 decimals. */
const USDC = 10_000_000n;

const client = new SealaryClient();
const { token } = client.deployment;
/** Stellar's RPC forgets events after about 7 days. This indexer has the older ones; set INDEXER_URL to use your own. */
const history = {
  client,
  indexerUrl: process.env.INDEXER_URL ?? "https://sealary.xyz/api/indexer",
};
const signerOf = (wallet: Keypair): Signer =>
  keypairSigner(wallet.secret(), client.network.passphrase);

/** Lets a wallet sign text. The keys of its Sealary account come from one such signature. */
const messagesOf =
  (wallet: Keypair): MessageSigner =>
  async (message) =>
    wallet.signMessage(message);

/** Reads an account's private balance from its events. */
const engineOf = (secrets: AccountSecrets) =>
  new AccountEngine(history, secrets, new MemoryStore());

const provers = {
  register: new CircuitProver(registerCircuit, { zk: true }),
  setSpender: new CircuitProver(setSpenderCircuit, { zk: true }),
  salaries: new SalariesProver(spenderTransferCircuit),
  claim: new CircuitProver(claimCircuit, { zk: true }),
};

try {
  const employer = Keypair.random();
  const employee = Keypair.random();
  await Promise.all(
    [employer, employee].map((wallet) => friendbot(client.network, wallet.publicKey())),
  );

  console.log("The employer opens an account, and buys 100 of Circle's test USDC for it");
  const company = await unlockAccount(client, messagesOf(employer), employer.publicKey());
  await setUpAccount(client, signerOf(employer), company, provers.register);
  const actor = await actorFor(client, signerOf(employer), company);
  /** It costs at most 500 XLM, which has as many decimals as USDC. */
  await buyUsdc(client, signerOf(employer), 100n * USDC, 500n * USDC);
  await deposit(client, signerOf(employer), company.address, 100n * USDC);
  await merge(client, actor);

  console.log("The employer deploys the company's payroll contract");
  const payroll = new PayrollClient(
    client,
    await deployPayroll(client, actor.signer, company, provers.register),
  );

  console.log("The employer pays a run, which needs only the employee's normal address");
  const now = Math.floor(Date.now() / 1000);
  /** They did not join yet, so they cannot have the company's reading key. */
  const payments = [{ employee: employee.publicKey(), amount: 25n * USDC, hasKey: false }];
  const run = { opensAt: now - 60, closesAt: now + 3600, payments };
  await payroll.payNow(actor, company, engineOf(company), run, provers);

  console.log("The employee signs in for the first time, and joins with a signed payment code");
  const person = await unlockAccount(client, messagesOf(employee), employee.publicKey());
  const signed = await signPaymentCode(client, messagesOf(employee), person);
  /** Any wallet can send these two calls. In the app a relayer does, so that Stellar shows neither side as the sender. */
  const sender = { ...actor, signer: signerOf(employer) };
  await invokeAs(client, sender, token, "join", joinArgs(signed), "Joining");

  console.log("The employer sees who joined, and passes them the key to read their salaries");
  /** With `leaveWaitingKeys` before the run, a relayer does this without the employer. */
  const joined = await syncJoined(history, emptyJoinedLog());
  const { due } = await keyHandOver(history, company, [employee.publicKey()], joined);
  for (const key of due.values())
    await invokeAs(client, sender, token, "pass_keys", [xdr.ScVal.scvBytes(key)], "Passing a key");

  console.log(
    "The employee finds the salary, and claims it without telling anyone which one it is",
  );
  const { salaries } = await syncSalaries(history, person, emptySalaryLog());
  await setUpAccount(client, signerOf(employee), person, provers.register);
  const receiver = await actorFor(client, signerOf(employee), person);
  for (const salary of salaries)
    await addSalary(client, receiver, await proveClaim(history, person, salary, provers.claim));

  const { spendable } = await engineOf(person).sync();
  console.log(
    `The employee has ${spendable.v / USDC} USDC, and only the two of them can read that amount.`,
  );
} finally {
  await Promise.all(Object.values(provers).map((prover) => prover.destroy()));
}
