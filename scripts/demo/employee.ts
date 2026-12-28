/** The employee's part of the demo, from signing in to public USDC in an ordinary wallet. The relayer sends every transaction,
so the employee needs no XLM. */
import { Address, StrKey } from "@stellar/stellar-sdk";
import {
  LOG_START,
  type RelayedAccount,
  type Salary,
  accountAuth,
  actorFor,
  emptySalaryLog,
  ensureUsdcTrustline,
  invokeAs,
  proveClaim,
  readSalaryLog,
  relayJoin,
  relayNewAccount,
  relaySalary,
  relayUnshield,
  relayUsdc,
  signPaymentCode,
  syncSalaries,
  walletBalances,
} from "@sealary/sdk";
import { parseContractErrorCode } from "@sealary/sdk/token";

import { SALARY } from "./company";
import { type Context, type Employee, type People, toStroops } from "./people";

const CASHED_OUT = toStroops(4);
/** The relayer passes the key on within its next round. */
const SALARY_TIMEOUT_MS = 120_000;
const POLL_MS = 3000;
/** What the token answers when a salary was added before. */
const ALREADY_ADDED = 7;

async function relayedAccount(
  { client, relayerUrl }: Context,
  { signer, secrets, engine }: Employee,
): Promise<RelayedAccount> {
  return { client, relayerUrl, secrets, engine, actor: await actorFor(client, signer, secrets) };
}

/** Reads the public list of salaries until the employee's keys open one. */
async function findSalary({ history }: Context, { secrets }: Employee): Promise<Salary> {
  const deadline = Date.now() + SALARY_TIMEOUT_MS;
  for (let log = emptySalaryLog(); Date.now() < deadline;) {
    log = await syncSalaries(history, secrets, log);
    const [salary] = log.salaries;
    if (salary && log.missing === 0) return salary;
    await new Promise((next) => setTimeout(next, POLL_MS));
  }
  throw new Error("The salary did not appear in time.");
}

export async function join(context: Context, employee: Employee): Promise<Salary> {
  const { client, history, relayerUrl, reporter } = context;
  const { wallet, signer, secrets } = employee;
  let salary: Salary | undefined;
  await reporter.step(
    {
      title: "The employee signs in and finds the salary",
      text: "The employee's wallet signs messages, but no transaction. The relayer puts the sign-in on Stellar and passes on the key that the company left.",
      everyoneSees: "That this address uses Sealary.",
      staysHidden: "Which company pays the employee, and whether any company does.",
    },
    async () => {
      const code = await signPaymentCode(
        client,
        async (message) => wallet.signMessage(message),
        secrets,
      );
      await relayJoin(relayerUrl, code);
      const { entries } = await readSalaryLog(history, LOG_START);
      const joined = entries.find(
        (entry) => entry.kind === "join" && entry.signed.wallet === signer.publicKey,
      );
      if (joined) reporter.transaction(joined.txHash);
      reporter.check("Stellar lists the employee's address as signed in.", Boolean(joined));
      salary = await findSalary(context, employee);
      reporter.check(
        "The employee's keys find one salary of 10 cUSDC in the public list.",
        salary.amount === SALARY,
      );
    },
  );
  if (!salary) throw new Error("The employee has no salary.");
  return salary;
}

/** Checks that `attempt` fails with the expected error. */
async function mustFail(
  { reporter }: Context,
  refusal: { title: string; reason: string },
  isExpected: (message: string) => boolean,
  attempt: () => Promise<unknown>,
): Promise<void> {
  const message = await attempt().then(
    () => "It was not refused.",
    (e: unknown) => String(e),
  );
  if (isExpected(message)) reporter.refusal(refusal);
  else reporter.check(`Must be refused: ${refusal.title}. ${message}`, false);
}

export async function addSalary(
  context: Context,
  { company, employee, stranger }: People,
  salary: Salary,
): Promise<void> {
  const { client, history, provers, relayerUrl, reporter } = context;
  const { signer, secrets, engine } = employee;
  await reporter.step(
    {
      title: "The employee adds the salary to a private account",
      text: "The employee proves that one salary in the list is theirs, without saying which one. The relayer then creates their account and adds the salary to it.",
      everyoneSees: "A new account, and that some salary from the list went to it.",
      staysHidden:
        "Which salary it was, its amount, the company that paid it, and the wallet that the account belongs to.",
    },
    async () => {
      const claim = await proveClaim(history, secrets, salary, provers.claim);
      const bytes = Buffer.from(claim.toXdr());
      const addresses = [
        StrKey.decodeEd25519PublicKey(signer.publicKey),
        StrKey.decodeContract(company.secrets.address),
        StrKey.decodeContract(company.payroll.id),
      ];
      reporter.check(
        "The proof contains neither the employee's wallet nor the company.",
        addresses.every((address) => !bytes.includes(Buffer.from(address))),
      );

      await relayNewAccount(client, relayerUrl, secrets, claim, provers.register);
      await mustFail(
        context,
        {
          title: "A stranger adds the employee's salary",
          reason: "Only the employee's account can sign for it.",
        },
        (message) => message.includes("Error(Auth"),
        () =>
          invokeAs(
            client,
            /** The call names the employee's account, but carries the stranger's signatures. */
            {
              signer: stranger.signer,
              account: secrets.address,
              auth: accountAuth(stranger.secrets.signing, true),
            },
            client.deployment.token,
            "claim",
            [new Address(secrets.address).toScVal(), claim],
            "claim",
          ),
      );

      const account = await relayedAccount(context, employee);
      await relaySalary(account, claim);
      const { spendable } = await engine.sync();
      reporter.check(
        "The employee's keys decrypt a private balance of 10 cUSDC.",
        spendable.v === SALARY,
      );
      const { isFunded } = await walletBalances(client, signer.publicKey);
      reporter.check("The employee's wallet still does not exist on Stellar.", !isFunded);
      await mustFail(
        context,
        {
          title: "The employee adds the same salary twice",
          reason: "The token keeps a mark of every added salary, which does not show whose it is.",
        },
        (message) => parseContractErrorCode(message) === ALREADY_ADDED,
        () => relaySalary(account, claim),
      );
    },
  );
}

export async function cashOut(context: Context, { employee, receiver }: People): Promise<void> {
  const { client, provers, reporter } = context;
  await reporter.step(
    {
      title: "The employee sends 4 USDC to an ordinary wallet",
      text: "The receiving wallet first allows USDC. The employee then unshields 4 cUSDC and sends the public USDC to that wallet. The relayer pays the gas.",
      everyoneSees: "That this account unshielded 4 USDC, and the wallet that received them.",
      staysHidden:
        "The salary, the company, the employee's own wallet, and how much is left in the account.",
    },
    async () => {
      await ensureUsdcTrustline(client, receiver);
      const account = await relayedAccount(context, employee);
      await relayUnshield(account, CASHED_OUT, true, provers.withdraw);
      await relayUsdc(account, receiver.publicKey, CASHED_OUT, true);
      const { usdc } = await walletBalances(client, receiver.publicKey);
      reporter.check("The receiving wallet holds 4 USDC.", usdc === CASHED_OUT);
      const { spendable } = await employee.engine.sync();
      reporter.check(
        "The employee's private balance is 6 cUSDC.",
        spendable.v === SALARY - CASHED_OUT,
      );
    },
  );
}
