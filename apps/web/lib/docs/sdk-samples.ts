import { INDEXER_URL, KEEPER_URL } from "@/lib/stellar/config";

/** A copy of Sealary can run without these two services, and then shows examples. */
const INDEXER = INDEXER_URL ?? "https://services.example.com/indexer";
const KEEPER = KEEPER_URL ?? "https://services.example.com/keeper";

/** The code in the SDK pages of the docs. Run in this order in one file, all but `browser` make one complete program on
testnet. Lines stay under 86 characters, the width of a code block inside a step. */
export const SDK_SAMPLES = {
  account: `import { Keypair } from "@stellar/stellar-sdk";
import {
  SealaryClient,
  friendbot,
  setUpAccount,
  unlockAccount,
} from "@sealary/sdk";
import { registerCircuit } from "@sealary/sdk/circuits";
import { CircuitProver, keypairSigner } from "@sealary/sdk/token";

/** Reads and writes Sealary's contracts on Stellar testnet. */
const client = new SealaryClient();
const register = new CircuitProver(registerCircuit, { zk: true });

/** Funds a new wallet and derives its keys from a signature. */
async function signIn(wallet: Keypair) {
  await friendbot(client.network, wallet.publicKey());
  const signer = keypairSigner(wallet.secret(), client.network.passphrase);
  const signMessage = async (message: string) => wallet.signMessage(message);
  const secrets = await unlockAccount(client, signMessage, wallet.publicKey());
  return { signer, signMessage, secrets };
}

/** The company creates the private account that it pays from. */
const company = await signIn(Keypair.random());
await setUpAccount(client, company.signer, company.secrets, register);

/** The employee has a normal Stellar wallet, and sends the company its address. */
const employeeWallet = Keypair.random();
const employeeAddress = employeeWallet.publicKey();
console.log("Pay the employee at", employeeAddress);`,

  fund: `import {
  actorFor,
  buyUsdc,
  deposit,
  feeWallet,
  merge,
  withFeeWallet,
} from "@sealary/sdk";

/** Amounts are in units of 0.0000001, for USDC and for XLM. */
const ONE = 10_000_000n;

/** Acts as the company. Its fee wallet pays the network fees, and gets XLM from the
company's wallet when it has too little. */
const actor = withFeeWallet(
  client,
  await actorFor(client, company.signer, company.secrets),
  feeWallet(company.secrets),
  company.signer,
);

/** 500 test USDC, for at most 2,000 test XLM. */
await buyUsdc(client, company.signer, 500n * ONE, 2000n * ONE);
await deposit(client, company.signer, company.secrets.address, 500n * ONE);
await merge(client, actor);`,

  balance: `import {
  AccountEngine,
  decimalAmount,
  type AccountSecrets,
  type History,
} from "@sealary/sdk";
import { MemoryStore } from "@sealary/sdk/token";

/** Stellar's servers keep events for about 7 days. The indexer has the older ones. */
const history: History = { client, indexerUrl: "${INDEXER}" };

/** Rebuilds a private balance from events that only the account's keys can open. */
const engineOf = (secrets: AccountSecrets) =>
  new AccountEngine(history, secrets, new MemoryStore());

const companyEngine = engineOf(company.secrets);
const { spendable, receiving } = await companyEngine.sync();
console.log("Spendable:", decimalAmount(spendable.v), "USDC");
console.log("Incoming:", decimalAmount(receiving.v), "USDC");`,

  payroll: `import { PayrollClient, deployPayroll, updateDirectory } from "@sealary/sdk";

/** Saves the employee in the company's encrypted list. \`account\` is the address of
their Sealary account, which only an AI agent's budget needs. */
const salary = 150n * ONE;
const maya = { name: "Maya Lin", role: "Designer", salary, account: null };
await updateDirectory(client, actor, company.secrets, (directory) => ({
  ...directory,
  people: { ...directory.people, [employeeAddress]: maya },
}));

/** Each company has one payroll contract, created by its fee wallet. */
const payrollId = await deployPayroll(
  client,
  actor.signer,
  company.secrets,
  register,
);
const payroll = new PayrollClient(client, payrollId);`,

  run: `import { SalariesProver } from "@sealary/sdk";
import { setSpenderCircuit, spenderTransferCircuit } from "@sealary/sdk/circuits";

const provers = {
  setSpender: new CircuitProver(setSpenderCircuit, { zk: true }),
  salaries: new SalariesProver(spenderTransferCircuit),
};
const now = Math.floor(Date.now() / 1000);
/** \`hasKey\` says whether the employee joined and got the company's reading key. */
const payments = [{ employee: employeeAddress, amount: salary, hasKey: false }];

/** Moves the salaries and Sealary's fee of 0.20 USDC for each into the contract. It
puts each salary in the shared list, locked to its employee, 25 per transaction. */
await payroll.payNow(
  actor,
  company.secrets,
  companyEngine,
  { opensAt: now - 60, closesAt: now + 86_400, payments },
  provers,
);`,

  end: `/** Provers keep their threads, so a program that made proofs does not end by itself. */
process.exit();`,

  spend: `import {
  addSalary,
  emptyJoinedLog,
  emptySalaryLog,
  ensureUsdcTrustline,
  invokeAs,
  join,
  keyHandOver,
  proveClaim,
  sendPublic,
  signPaymentCode,
  syncJoined,
  syncSalaries,
  transfer,
  withdraw,
} from "@sealary/sdk";
import {
  claimCircuit,
  transferCircuit,
  withdrawCircuit,
} from "@sealary/sdk/circuits";
import { xdr } from "@stellar/stellar-sdk";

/** The employee signs in for the first time, and signs a payment code once. Their
own wallet sends it: one that the company sent would show who works for whom. */
const employee = await signIn(employeeWallet);
const { signer, secrets, signMessage } = employee;
const signed = await signPaymentCode(client, signMessage, secrets);
await join(client, signer, signed);

/** The company sees who joined, and passes them the key to their salaries. Use a
relayer for this in an app, because the time would show who works for whom. */
const { token } = client.deployment;
const joined = await syncJoined(history, emptyJoinedLog());
const people = [employeeAddress];
const { due } = await keyHandOver(history, company.secrets, people, joined);
for (const sealed of due.values()) {
  const args = [xdr.ScVal.scvBytes(sealed)];
  await invokeAs(client, actor, token, "pass_keys", args, "Passing a key");
}

/** Finds the salaries of this wallet in the shared list. */
const { salaries } = await syncSalaries(history, secrets, emptySalaryLog());

/** Adds them to a private account, which the employee's own wallet pays for here.
Each proof says "one salary in the list is mine", and not which one. */
await setUpAccount(client, signer, secrets, register);
const person = await actorFor(client, signer, secrets);
const claimProver = new CircuitProver(claimCircuit, { zk: true });
for (const salary of salaries) {
  const claim = await proveClaim(history, secrets, salary, claimProver);
  await addSalary(client, person, claim);
}

/** Sends private USDC to another Sealary account. Nobody else sees the amount. */
const personEngine = engineOf(secrets);
const to = company.secrets.address;
const transferProver = new CircuitProver(transferCircuit, { zk: true });
await transfer(client, person, personEngine, secrets, to, 5n * ONE, transferProver);

/** Turns 50 into public USDC that stays in the account. Anyone can see it. */
const own = secrets.address;
const outProver = new CircuitProver(withdrawCircuit, { zk: true });
await withdraw(client, person, personEngine, secrets, own, 50n * ONE, outProver);

/** Sends it on to a normal Stellar wallet. */
await ensureUsdcTrustline(client, signer);
await sendPublic(client, person, "USDC", signer.publicKey, 50n * ONE);`,

  ledger: `import {
  accessKeysFromRoot,
  encodeAccessCode,
  grantAccess,
  readSharedBooks,
  revokeAccess,
} from "@sealary/sdk";

/** An accountant's keys come from a wallet too. */
const priya = await signIn(Keypair.random());
const accountant = accessKeysFromRoot(priya.secrets.accountRoot);
const access = encodeAccessCode(accountant);

/** Before this, compare accessCheckNumber(access) with the accountant in a call. */
await grantAccess(client, actor, company.secrets, access, "Priya Nair");

const books = await readSharedBooks(history, company.secrets.address, accountant);
for (const row of books?.rows ?? []) {
  console.log(row.kind, decimalAmount(row.amount), row.counterparty);
}

await revokeAccess(client, actor, company.secrets, access);`,

  proof: `import { proveSalary, verifyReceived } from "@sealary/sdk";
import {
  discloseRecipientCircuit,
  discloseRecipientVk,
} from "@sealary/sdk/circuits";
import { generateRecipientKeys, newDisclosureRequest } from "@sealary/sdk/token";

/** The bank makes a request and keeps its keys. */
const bank = generateRecipientKeys();
const request = newDisclosureRequest(bank);

/** The employee answers it with a proof of one salary, which their wallet signs. */
const [paid] = salaries;
if (!paid) throw new Error("No salary was found.");
const proof = await proveSalary(client, signMessage, employeeAddress, paid, request);

/** Loaded only for payments that are not salaries, which \`proveReceived\` proves. */
const loadCircuit = async () => ({
  prover: new CircuitProver(discloseRecipientCircuit, { zk: true }),
  pinnedVk: discloseRecipientVk,
});

/** The bank checks it against Stellar, and learns about this salary only. */
const { amount } = await verifyReceived(history, proof, request, bank, loadCircuit);
console.log("The employee was paid", decimalAmount(amount), "USDC");`,

  scheduled: `/** The proofs are made now, so the keeper can pay without the company's keys. */
const payday = Math.floor(Date.now() / 1000) + 60;
const scheduled = await payroll.scheduleRun(
  actor,
  company.secrets,
  companyEngine,
  { opensAt: payday, closesAt: payday + 7 * 86_400, payments },
  provers,
);

/** The keeper checks the payments with the contract and sends them on the payday. */
const answer = await fetch("${KEEPER}/runs", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    payroll: payroll.id,
    runId: scheduled.runId,
    payments: scheduled.prepared.map(({ locks, data }) => ({
      locks,
      data: Buffer.from(data).toString("base64"),
    })),
  }),
});
if (!answer.ok) throw new Error(await answer.text());`,

  browser: `import { SalariesProver } from "@sealary/sdk";
import { spenderTransferCircuit } from "@sealary/sdk/circuits";
import { setUltraHonkBackendLoader } from "@sealary/sdk/token";

/** Copy node_modules/@aztec/bb.js/dest/browser to your public folder as /bbjs first.
A bundler breaks the path to its worker file, so the browser loads it directly. */
const loadBackend = async () => {
  const url = "/bbjs/index.js";
  const bb = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  return bb.UltraHonkBackend;
};

/** Every CircuitProver uses this loader. The prover of payroll runs gets its own. */
setUltraHonkBackendLoader(loadBackend);
const salaries = new SalariesProver(spenderTransferCircuit, loadBackend);`,
};
