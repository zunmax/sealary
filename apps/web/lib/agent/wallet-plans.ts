import {
  DEPLOYMENT,
  RELAY_FEE,
  depositFee,
  depositFor,
  relayedUnshieldFee,
  type AgentToolInput,
} from "@sealary/sdk";
import { balancesOf, linkWarning, privateUsdc, sendable } from "@/lib/balances";
import { formatStroops } from "@/lib/format";
import { hidingText } from "@/lib/hiding-text";
import { payrollCost } from "@/lib/payroll-run";
import { isWaiting, suggestedSalaries, totalOf } from "@/lib/salary-view";
import { isAccountAddress } from "@/lib/stellar/address";
import { defaultPayer, type FeePayer } from "@/lib/stellar/relayer";
import { privateBalance } from "@/lib/stellar/session";
import {
  TEST_PURCHASE,
  addGas,
  addSalaries,
  buyTestUsdc,
  canMerge,
  mergeIncoming,
  sendPrivate,
  shield,
  unshield,
} from "@/lib/wallet-actions";
import {
  WALLET_SIGNS,
  addressOf,
  amountOf,
  cusdc,
  matchEmployee,
  needCreatedAccount,
  needPayroll,
  usdc,
  xlm,
  type AgentApp,
  type Plan,
} from "./app";
import { recipientFact } from "./recipient";

/** Who pays the network fee of a transaction the relayer can also send. A company always counts as having gas, because when
its gas runs low its wallet is asked to add more. */
const payerFor = ({ session, side }: AgentApp): FeePayer =>
  defaultPayer(side, true, session.freeTransactions);

/** The relayer's fee as the owner sees it before approving; nothing when there is none. */
const feeFacts = (fee: string, payer: FeePayer): Plan["facts"] =>
  payer === "relayer" ? [{ label: "Relayer's fee", value: fee }] : [];

/** What has to be shielded for the next payroll of everyone, after counting money that is already private. */
function missingForSalaries({ session, company }: AgentApp): bigint {
  const { spendable, receiving } = privateBalance(session);
  const missing = payrollCost(company) - spendable.v - receiving.v;
  if (missing <= 0n)
    throw new Error(
      "The private balance already covers everyone's salary. If a part of it is incoming, merge_incoming makes it spendable.",
    );
  return depositFor(DEPLOYMENT, missing, session.shieldCredit ?? 0n);
}

export async function shieldUsdc(
  app: AgentApp,
  input: AgentToolInput<"shield_usdc">,
): Promise<Plan> {
  const { session, side } = app;
  needCreatedAccount(session);
  const held = session.balances?.usdc ?? 0n;
  const amount =
    input.amount.trim().toLowerCase() === "missing"
      ? missingForSalaries(app)
      : amountOf(input.amount, held);
  if (amount > held)
    throw new Error(
      `The wallet has only ${usdc(held)} of public USDC, which is less than this needs. get_test_usdc or bridge_usdc brings more in.`,
    );
  const fee = depositFee(DEPLOYMENT, amount, session.shieldCredit ?? 0n);
  return {
    title: "Convert USDC to cUSDC",
    approve: `Convert ${usdc(amount)}`,
    facts: [
      { label: "Amount", value: usdc(amount) },
      { label: "Sealary's fee", value: usdc(fee) },
      { label: "Becomes private", value: usdc(amount - fee) },
    ],
    note: `Stellar shows this amount${side === "employee" ? ", and that your connected wallet belongs to your Sealary account" : ""}. ${WALLET_SIGNS}`,
    run: async (progress) => {
      await shield(session, side, amount, progress);
      return { shielded: usdc(amount), sealary_fee: usdc(fee) };
    },
  };
}

/** Reads an amount to take from the private balance, which has to cover it and `fee`. */
function privateAmount(app: AgentApp, text: string, payer: FeePayer, fee = 0n): bigint {
  privateBalance(app.session);
  const held = sendable(privateUsdc(app.session), payer) ?? 0n;
  const amount = amountOf(text, held > fee ? held - fee : 0n);
  if (amount + fee > held)
    throw new Error(
      `This is more than the spendable private balance${fee > 0n ? `, from which ${cusdc(fee)} goes to the relayer` : ""}. Spendable: ${cusdc(held)}.`,
    );
  return amount;
}

export async function unshieldUsdc(
  app: AgentApp,
  input: AgentToolInput<"unshield_usdc">,
): Promise<Plan> {
  const { session } = app;
  const payer = payerFor(app);
  const amount = privateAmount(app, input.amount, payer);
  const fee = relayedUnshieldFee(amount);
  if (payer === "relayer" && amount <= fee)
    throw new Error(`This has to be more than the relayer's fee of ${usdc(fee)}.`);
  return {
    title: "Convert cUSDC to USDC",
    approve: `Convert ${cusdc(amount)}`,
    facts: [
      { label: "Amount", value: cusdc(amount) },
      ...feeFacts(usdc(fee), payer),
      { label: "Stays in your Sealary account", value: session.accountId },
    ],
    note: "It becomes public USDC, where anyone can see it.",
    run: (progress) => unshield(session, amount, payer, progress),
  };
}

export async function sendPrivateUsdc(
  app: AgentApp,
  input: AgentToolInput<"send_private_usdc">,
): Promise<Plan> {
  const { session, company } = app;
  const person = matchEmployee(app, input.to);
  const recipient = person ? company.person(person).account : addressOf(input.to);
  if (!recipient)
    throw new Error(
      "The company does not know the private address of this employee. The user can add it on the Employees page, or pay them in a payroll run, where amounts sets how much.",
    );
  if (!isAccountAddress(recipient))
    throw new Error(
      "Private cUSDC can only go to the private address of a Sealary account, which starts with C.",
    );
  if (recipient === session.accountId) throw new Error("This is the user's own private address.");
  const to = recipientFact(app, recipient);
  const payer = payerFor(app);
  const amount = privateAmount(app, input.amount, payer, payer === "relayer" ? RELAY_FEE : 0n);
  return {
    title: "Send private USDC",
    approve: `Send ${cusdc(amount)}`,
    facts: [
      { label: "Amount", value: cusdc(amount) },
      ...feeFacts(cusdc(RELAY_FEE), payer),
      to,
      { label: "Address", value: recipient },
    ],
    note: "This is final. Only you, the recipient and your accountants see the amount.",
    run: (progress) => sendPrivate(session, recipient, amount, payer, progress),
  };
}

export async function mergeIncomingUsdc({ session, side }: AgentApp): Promise<Plan> {
  const incoming = privateBalance(session).receiving.v;
  if (incoming === 0n)
    throw new Error("Nothing is incoming. Everything private is already spendable.");
  if (!canMerge(session, side))
    throw new Error(
      "Nothing has to be done. The account has no gas, so the relayer adds this money by itself with the next payment.",
    );
  return {
    title: "Add what just arrived",
    approve: "Add it",
    facts: [{ label: "Becomes spendable", value: cusdc(incoming) }],
    run: (progress) => mergeIncoming(session, progress),
  };
}

export async function withdrawMoney(
  app: AgentApp,
  input: AgentToolInput<"withdraw">,
): Promise<Plan> {
  const { session, side } = app;
  const balance = balancesOf(session, side).find(({ id }) => id === input.from);
  if (!balance?.available) throw new Error("There is nothing to withdraw from this balance.");
  const to = addressOf(input.to);
  if (to === balance.holder) throw new Error("This balance is already at that address.");
  const payer = balance.canRelay ? payerFor(app) : "gas";
  const fee = payer === "relayer" ? RELAY_FEE : 0n;
  const available = balance.available > fee ? balance.available - fee : 0n;
  const amount = amountOf(input.amount, available);
  const held = `${formatStroops(available)} ${balance.token}`;
  if (amount > available) throw new Error(`Only ${held} can leave this balance.`);
  const shown = `${formatStroops(amount)} ${balance.token}`;
  return {
    title: "Withdraw",
    approve: `Withdraw ${shown}`,
    facts: [
      { label: "Amount", value: shown },
      ...feeFacts(usdc(RELAY_FEE), payer),
      { label: "From", value: balance.name },
      recipientFact(app, to),
      { label: "Address", value: to },
    ],
    note: `This is final. ${linkWarning(balance, to) ?? balance.help}`,
    run: (progress) => balance.send(to, amount, progress, payer),
  };
}

export async function getTestUsdc({ session }: AgentApp): Promise<Plan> {
  return {
    title: "Get test USDC",
    approve: "Buy test USDC",
    facts: [{ label: "You get", value: usdc(TEST_PURCHASE) }],
    note: `It is bought with test XLM from your wallet. ${WALLET_SIGNS}`,
    run: (progress) => buyTestUsdc(session, TEST_PURCHASE, progress),
  };
}

export async function depositGas(
  app: AgentApp,
  input: AgentToolInput<"deposit_gas">,
): Promise<Plan> {
  const { session } = needPayroll(app);
  const amount = amountOf(input.amount);
  const held = session.balances?.spareXlm ?? 0n;
  if (amount > held) throw new Error(`The wallet can give up to ${xlm(held)}.`);
  return {
    title: "Add to the gas balance",
    approve: `Add ${xlm(amount)}`,
    facts: [
      { label: "Amount", value: xlm(amount) },
      { label: "From your wallet", value: session.address },
    ],
    note: WALLET_SIGNS,
    run: (progress) => addGas(session, amount, progress),
  };
}

export async function addWaitingSalaries(app: AgentApp): Promise<Plan> {
  const { session } = app;
  const { salaries, unclaimed } = await app.salaries();
  const waiting = salaries.filter(isWaiting);
  if (waiting.length === 0)
    throw new Error("No salary is waiting. list_salaries shows those that were paid so far.");
  const next = suggestedSalaries(salaries, waiting);
  if (next.length === 0)
    throw new Error(
      "The waiting salaries come from companies that this user never added one from. Ask them to choose on the Wallet page which ones to add.",
    );
  const total = cusdc(totalOf(next));
  const left = waiting.length - next.length;
  return {
    title: next.length === 1 ? "Add 1 salary" : `Add ${next.length} salaries`,
    approve: `Add ${total}`,
    facts: [
      { label: "Amount", value: total },
      ...next.map((salary, i) => ({
        label: `Salary ${i + 1}, paid by`,
        value: `${salary.company}, ${cusdc(salary.amount)}`,
      })),
      { label: "To your private balance", value: session.accountId },
    ],
    note: `This is free. ${hidingText(waiting.length, unclaimed)}`,
    run: async (progress) => {
      await addSalaries(session, next, "relayer", progress);
      return {
        added: total,
        ...(left > 0 && {
          still_waiting: left,
          next: "Only a few are added at once, because everyone can see how many an account adds in a row. The user can add the others another day.",
        }),
      };
    },
  };
}
