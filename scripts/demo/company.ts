/** The company's part of the demo, from an empty wallet to a paid salary, and the accountant who reads its books. */
import {
  accessKeysFromRoot,
  actorFor,
  buyUsdc,
  deployPayroll,
  deposit,
  depositFee,
  encodeAccessCode,
  grantAccess,
  leaveWaitingKeys,
  merge,
  readBooks,
  receivedGrant,
  setUpAccount,
  waitingKeyFor,
  walletBalances,
} from "@sealary/sdk";

import { type Company, type Context, type People, toStroops } from "./people";

const BOUGHT = toStroops(50);
const CONVERTED = toStroops(30);
/** The most XLM that buying the USDC may cost. */
const MAX_XLM = toStroops(5000);
export const SALARY = toStroops(10);

const actorOf = ({ client }: Context, { signer, secrets }: Company) =>
  actorFor(client, signer, secrets);

export async function openAccount(context: Context, company: Company): Promise<void> {
  const { client, provers, reporter } = context;
  const { signer, secrets } = company;
  await reporter.step(
    {
      title: "The company opens its account and buys test USDC",
      text: "The company's wallet creates a Sealary account. Then it buys 50 of Circle's test USDC on Stellar's built-in exchange.",
      everyoneSees:
        "The new account, the wallet that created it, and the 50 USDC in that wallet. A company's wallet and account are linked in public.",
      staysHidden: "",
    },
    async () => {
      await setUpAccount(client, signer, secrets, provers.register);
      await buyUsdc(client, signer, BOUGHT, MAX_XLM);
      const { usdc } = await walletBalances(client, signer.publicKey);
      reporter.check("The company's wallet holds 50 USDC.", usdc === BOUGHT);
    },
  );
}

export async function convertUsdc(context: Context, company: Company): Promise<void> {
  const { client, reporter } = context;
  const { signer, secrets, engine } = company;
  await reporter.step(
    {
      title: "The company converts 30 USDC to private cUSDC",
      text: "Sealary's fee for this is 0.25%, so 29.925 cUSDC arrive in the company's account.",
      everyoneSees: "The 30 USDC and the fee.",
      staysHidden: "Every balance of the account from its first private payment on.",
    },
    async () => {
      await deposit(client, signer, secrets.address, CONVERTED);
      await merge(client, await actorOf(context, company));
      const expected = CONVERTED - depositFee(client.deployment, CONVERTED, 0n);
      const { spendable } = await engine.sync();
      reporter.check(
        "The company's keys decrypt a private balance of 29.925 cUSDC.",
        spendable.v === expected,
      );
    },
  );
}

export async function createPayroll(context: Context, company: Company): Promise<void> {
  const { client, provers, reporter } = context;
  const { signer, secrets, payroll } = company;
  await reporter.step(
    {
      title: "The company creates its payroll contract",
      text: "Every company has a payroll contract of its own. It pays the salaries of a run, and nothing else.",
      everyoneSees: "The new contract, and the company it belongs to.",
      staysHidden: "",
    },
    async () => {
      const id = await deployPayroll(client, signer, secrets, provers.register);
      reporter.check(
        "The payroll contract has the address that was calculated before.",
        id === payroll.id,
      );
      reporter.check("The token has registered the contract.", await client.isRegistered(id));
    },
  );
}

export async function paySalary(context: Context, { company, employee }: People): Promise<void> {
  const { client, provers, relayerUrl, reporter } = context;
  const { secrets, engine, payroll } = company;
  const address = employee.signer.publicKey;
  await reporter.step(
    {
      title: "The company pays 10 cUSDC to an address that never used Sealary",
      text: "The company needs only the employee's Stellar address. It also leaves a key with the relayer, with which the employee can find the salary later. That key cannot move money.",
      everyoneSees: "That this company paid one salary, and when.",
      staysHidden: "The employee's address, the amount, and how much the company has left.",
    },
    async () => {
      const { token, salaryFee } = client.deployment;
      const key = await waitingKeyFor(token, secrets.root, secrets.address, address);
      await leaveWaitingKeys(relayerUrl, [key]);
      const before = (await engine.sync()).spendable.v;
      const now = Math.floor(Date.now() / 1000);
      const run = {
        opensAt: now - 60,
        closesAt: now + 3600,
        payments: [{ employee: address, amount: SALARY, hasKey: false }],
      };
      const actor = await actorOf(context, company);
      const runId = await payroll.payNow(actor, secrets, engine, run, provers);
      const { payeeCount, paid, isClosed } = await payroll.run(runId);
      reporter.check(
        "The contract says that 1 of 1 salaries is paid.",
        payeeCount === 1 && paid === 1 && isClosed,
      );
      const spent = before - (await engine.sync()).spendable.v;
      reporter.check(
        "The company's private balance is 10.2 cUSDC lower: the salary, and Sealary's fee of 0.20.",
        spent === SALARY + BigInt(salaryFee),
      );
    },
  );
}

export async function shareBooks(
  context: Context,
  { company, employee, accountant }: People,
): Promise<void> {
  const { client, history, reporter } = context;
  const { secrets } = company;
  const access = accessKeysFromRoot(accountant.secrets.accountRoot);
  await reporter.step(
    {
      title: "The company shares its books with an accountant",
      text: "The accountant gives the company an access code. With one transaction, the company lets the owner of that code read its books, but not move its money.",
      everyoneSees: "That the company's account saved something encrypted.",
      staysHidden: "Who the accountant is, and everything in the books.",
    },
    async () => {
      const actor = await actorOf(context, company);
      await grantAccess(client, actor, secrets, encodeAccessCode(access), "Accountant");
      const grant = await receivedGrant(client, secrets.address, access);
      if (!grant) throw new Error("The accountant found no books.");
      const books = await readBooks(history, grant);
      reporter.check(
        "The accountant reads the salary of 10 cUSDC and the address of the employee.",
        books.some(
          ({ kind, amount, counterparty }) =>
            kind === "payroll" && amount === SALARY && counterparty === employee.signer.publicKey,
        ),
      );
    },
  );
}
