import {
  MAX_COMPANY_LENGTH,
  MAX_PAYEES,
  agentTime,
  type AgentToolInput,
  type Payment,
  type PersonInfo,
} from "@sealary/sdk";
import { formatDay, formatWeekday, localDay, nowSeconds } from "@/lib/calendar";
import {
  companyName,
  createCompany,
  editEmployee,
  isDueInRun,
  removeEmployees,
  saveEmployees,
  type EmployeeEntry,
} from "@/lib/employees";
import { plainStroops, shortAddress } from "@/lib/format";
import {
  cancelRun,
  feesFor,
  isSchedulerPaying,
  isWithScheduler,
  paidBeforeCancelling,
  payNow,
  payRest,
  paydayWindow,
  paymentsCost,
  scheduleRun,
  type App,
} from "@/lib/payroll-run";
import { KEEPER_URL } from "@/lib/stellar/config";
import {
  checkDetails,
  comparableName,
  payAddressError,
  type DetailTexts,
} from "@/lib/stellar/person-check";
import { privateBalance } from "@/lib/stellar/session";
import {
  ON_COMPANY_PAGES,
  amountOf,
  cusdc,
  findEmployee,
  nameInError,
  needPayroll,
  people,
  readCompany,
  usdc,
  type AgentApp,
  type Plan,
} from "./app";
import { copiedAddress } from "./recipient";

type Selection = AgentToolInput<"pay_salaries">;

/** The employees a new run pays, with Sealary's fee. */
type Selected = {
  payments: Payment[];
  /** What the run takes from the private balance: the salaries and `fees`. */
  total: bigint;
  fees: bigint;
  /** Those of `payments` that a cancelled run paid already, who are in this one because the agent named them. */
  paidAlready: string[];
  /** How many a cancelled run paid already and this run leaves out. */
  leftOut: number;
};

const unique = (ids: string[]) => [...new Set(ids)];

/** Checks who a new run pays, and how much. */
function select(app: AgentApp & App, { employees, amounts }: Selection): Selected {
  const { session, company } = app;
  if (company.openRun)
    throw new Error(
      `Run ${company.openRun.id + 1} is still open. Pay it with pay_open_run or cancel it with cancel_payroll_run first.`,
    );
  if (company.roster.length === 0)
    throw new Error(
      "There are no employees on the payroll yet. Add them with add_employees first.",
    );
  const paidBefore = paidBeforeCancelling(company.runs, session.activity);
  if (!paidBefore)
    throw new Error(
      "The history does not show yet whom the cancelled run paid. Try again in a moment.",
    );
  const chosen = employees
    ? unique(employees.map((text) => findEmployee(app, text)))
    : company.roster.filter((person) => !paidBefore.has(person));
  if (chosen.length === 0)
    throw new Error(
      "The cancelled run already paid everyone on the payroll. Name the employees to pay them again.",
    );
  const custom = new Map(
    (amounts ?? []).map((a) => [findEmployee(app, a.employee), amountOf(a.amount)]),
  );
  for (const person of custom.keys())
    if (!chosen.includes(person))
      throw new Error(
        `There is an amount for ${nameInError(app, person)}, who is not in this run.`,
      );

  if (chosen.length > MAX_PAYEES)
    throw new Error(
      `A run can pay up to ${MAX_PAYEES} employees. Name some of them, and pay the others in the next run.`,
    );

  const payments = chosen.map((employee) => ({
    employee,
    amount: custom.get(employee) ?? company.person(employee).salary,
  }));
  const without = payments.find((p) => p.amount === 0n);
  if (without)
    throw new Error(
      `No salary is set for ${nameInError(app, without.employee)}. Give an amount for them, or leave them out.`,
    );

  const fees = feesFor(payments.length);
  const total = paymentsCost(payments);
  const { spendable, receiving } = privateBalance(session);
  const merge =
    receiving.v > 0n
      ? ` ${cusdc(receiving.v)} is incoming and merge_incoming makes it spendable.`
      : "";
  if (total > spendable.v)
    throw new Error(
      `The salaries and their fee come to more than the spendable private balance. Needed: ${cusdc(total)}. Spendable: ${cusdc(spendable.v)}.${merge} shield_usdc with the amount "missing" turns enough public USDC into private cUSDC.`,
    );
  const paidAlready = chosen.filter((person) => paidBefore.has(person));
  const leftOut = employees ? 0 : company.roster.length - chosen.length;
  return { payments, total, fees, paidAlready, leftOut };
}

/** When the company last paid salaries, so that a second payday for the same month stands out. */
function lastRunFacts({ company }: App): Plan["facts"] {
  const last = company.runs.find((run) => run.paid > 0);
  if (!last) return [];
  const opened = formatDay(localDay(new Date(last.opensAt * 1000)));
  return [{ label: "Last run", value: `${opened}, paid ${people(last.paid)}` }];
}

/** Who was paid by a cancelled run already, so that paying them twice or leaving them out stands out. */
const paidBeforeFacts = ({ company }: App, { paidAlready, leftOut }: Selected): Plan["facts"] => [
  ...(paidAlready.length > 0
    ? [
        {
          label: "Already paid by the cancelled run",
          value: paidAlready.map((id) => company.person(id).name).join(", "),
        },
      ]
    : []),
  ...(leftOut > 0 ? [{ label: "Left out, already paid", value: people(leftOut) }] : []),
];

/** What someone in a run does and, when they get another amount this time, what they usually get. */
function payeeDetail({ role, salary }: PersonInfo, amount: bigint): string {
  return amount === salary ? role : `Usually ${cusdc(salary)} · ${role}`;
}

/** The address of `id` when somebody else on the payroll has the same name, since only that tells the two apart. */
function addressOfNamesake({ people: known }: App["company"], id: string): string | undefined {
  const name = comparableName(known[id]?.name ?? "");
  const isShared = Object.entries(known).some(
    ([other, info]) => other !== id && comparableName(info.name) === name,
  );
  return isShared ? id : undefined;
}

/** What every new run shows the owner before it starts. */
const runView = (app: App, selected: Selected): Pick<Plan, "facts" | "people"> => ({
  facts: [
    { label: "Total", value: cusdc(selected.total) },
    { label: "Of which Sealary's fee", value: cusdc(selected.fees) },
    ...lastRunFacts(app),
    ...paidBeforeFacts(app, selected),
  ],
  people: selected.payments.map(({ employee, amount }) => ({
    name: app.company.person(employee).name,
    detail: payeeDetail(app.company.person(employee), amount),
    amount: cusdc(amount),
    address: addressOfNamesake(app.company, employee),
  })),
});

/** What an agent learns about the run `runId` once it is paid or scheduled, for which Sealary takes `fees`. */
const runResult = (runId: number, fees: bigint) => ({
  run: runId + 1,
  sealary_fee: usdc(fees),
});

/** What an agent learns about those whom a new run leaves out. */
const leftOutResult = ({ leftOut }: Selected) =>
  leftOut > 0 ? { left_out_because_already_paid: people(leftOut) } : {};

export async function paySalaries(agentApp: AgentApp, input: Selection): Promise<Plan> {
  const app = needPayroll(agentApp);
  const selected = select(app, input);
  const count = selected.payments.length;
  return {
    ...runView(app, selected),
    title: count === 1 ? "Pay 1 salary" : `Pay ${count} salaries`,
    approve: `Pay ${cusdc(selected.total)}`,
    note: "The salaries go out now and cannot be taken back. Keep this tab open until they are paid.",
    run: async (progress) => ({
      ...runResult(await payNow(app, selected.payments, progress), selected.fees),
      paid: people(count),
      ...leftOutResult(selected),
    }),
  };
}

export async function scheduleSalaries(
  agentApp: AgentApp,
  { payday, weekday, time, ...input }: AgentToolInput<"schedule_salaries">,
): Promise<Plan> {
  if (!KEEPER_URL)
    throw new Error(
      "This copy of Sealary has no payment scheduler. Use pay_salaries on the payday instead.",
    );
  const app = needPayroll(agentApp);
  const window = paydayWindow(payday, time);
  /** Agents miscount days, and an owner who asked for Friday may not notice another date. */
  const actual = formatWeekday(payday);
  if (actual !== weekday)
    throw new Error(
      `${payday} is a ${actual}, not a ${weekday}. Work out the date again from get_status, and ask the user if it is not clear which day they mean.`,
    );
  const selected = select(app, input);
  const view = runView(app, selected);
  return {
    title: `Schedule pay for ${people(selected.payments.length)}`,
    approve: `Schedule ${cusdc(selected.total)}`,
    facts: [{ label: "Payday", value: `${formatDay(payday)} at ${time}` }, ...view.facts],
    people: view.people,
    note: "The total leaves the private balance now, and the salaries go out by themselves on the payday. The run can be cancelled until two minutes before, which returns the money. Keep this tab open until they are scheduled.",
    run: async (progress) => ({
      ...runResult(await scheduleRun(app, window, selected.payments, progress), selected.fees),
      scheduled: people(selected.payments.length),
      payday: `${payday} at ${time}`,
      ...leftOutResult(selected),
    }),
  };
}

export async function payOpenRun(agentApp: AgentApp): Promise<Plan> {
  const app = needPayroll(agentApp);
  const { company } = app;
  const run = company.openRun;
  if (!run) throw new Error("No payroll run is open. pay_salaries starts one and pays it.");
  const now = nowSeconds();
  if (now > run.closesAt)
    throw new Error(
      "This run can no longer pay anyone. Cancel it with cancel_payroll_run, then pay the others in a new run.",
    );
  const payday = agentTime(run.opensAt);
  if (isWithScheduler(run, now))
    throw new Error(
      run.isHeld === null
        ? `The payment scheduler does not answer, so it is not known whether this run pays itself on ${payday}. Look at get_status again later.`
        : `This run pays itself on ${payday}. If somebody is still unpaid ten minutes after that, pay them with this tool.`,
    );
  if (run.isScheduled && now < run.opensAt)
    throw new Error(
      `The payment scheduler does not have this run, so it does not pay itself. Cancel it with cancel_payroll_run and schedule it again, or pay it with this tool after ${payday}.`,
    );
  const due = company.openPayees.filter(({ isPaid }) => !isPaid);
  const fees = feesFor(due.length);
  const total = paymentsCost(due);
  if ((company.escrow ?? 0n) < total)
    throw new Error(
      "What is left of this run is less than what it still owes. Cancel it with cancel_payroll_run, then pay the others in a new run.",
    );
  return {
    title: `Pay ${people(due.length)} in run ${run.id + 1}`,
    approve: `Pay ${cusdc(total)}`,
    facts: [
      { label: "Total", value: cusdc(total) },
      { label: "Of which Sealary's fee", value: cusdc(fees) },
    ],
    people: due.map(({ employee, amount }) => {
      const info = company.people[employee];
      return {
        name: info?.name ?? shortAddress(employee),
        detail: info?.role ?? "No longer on the payroll",
        amount: cusdc(amount),
        address: info ? addressOfNamesake(company, employee) : employee,
      };
    }),
    note: "The salaries go out now and cannot be taken back. Keep this tab open until they are paid.",
    run: async (progress) => {
      await payRest(app, run.id, progress);
      return { ...runResult(run.id, fees), paid: people(due.length) };
    },
  };
}

export async function cancelPayrollRun(agentApp: AgentApp): Promise<Plan> {
  const app = needPayroll(agentApp);
  const { company } = app;
  const run = company.openRun;
  if (!run) throw new Error("No payroll run is open, so there is nothing to cancel.");
  if (isSchedulerPaying(run, nowSeconds()))
    throw new Error(
      "The scheduled payments are going out now, so this run cannot be cancelled. Look at get_status again in ten minutes.",
    );
  const paid = company.openPayees.filter(({ isPaid }) => isPaid).length;
  const unpaid = run.payeeCount - paid;
  return {
    title: `Cancel run ${run.id + 1}`,
    approve: "Cancel run",
    facts: [
      { label: "Paid already", value: `${paid} of ${run.payeeCount}` },
      { label: "Returns to the private balance", value: cusdc(company.escrow ?? 0n) },
    ],
    note: `${unpaid === 1 ? "1 employee in this run is" : `${unpaid} employees in this run are`} not paid yet, and this run no longer pays them once it is cancelled. Salaries that went out stay paid.`,
    run: async (progress) => {
      await cancelRun(app, run, progress);
      return { cancelled_run: run.id + 1, not_paid: people(unpaid) };
    },
  };
}

export async function createCompanyPayroll(
  app: AgentApp,
  { name }: AgentToolInput<"create_company">,
): Promise<Plan> {
  const { session, side } = app;
  if (side !== "employer") throw new Error(ON_COMPANY_PAGES);
  const company = readCompany(app);
  if (company.isDeployed && company.isRegistered)
    throw new Error(`The payroll of ${company.name} already exists.`);
  const checked = companyName(name);
  if (!checked) throw new Error(`Use a company name of 1 to ${MAX_COMPANY_LENGTH} characters.`);
  return {
    title: "Create the company payroll",
    approve: "Create payroll",
    facts: [{ label: "Company", value: company.name ?? checked }],
    note: "This creates the payroll contract on Stellar testnet. The company pays the network fees in XLM, and the wallet asks to approve when its gas balance has too little.",
    run: async (progress) => {
      await createCompany({ session, company }, checked, progress);
      return { payroll_contract: company.id };
    },
  };
}

/** Returns the checked details of someone, or throws what is wrong with them. */
function detailsOf(text: DetailTexts): PersonInfo {
  const { errors, info } = checkDetails(text);
  const wrong = Object.values(errors);
  if (wrong.length > 0) throw new Error(wrong.join(" "));
  return info;
}

/** A warning about each of the names in `infos` that someone else has already, on the payroll or earlier in `infos`. `renamed`
is the employee that the name is for, if they are on the payroll themselves. */
function namesakeFacts(
  { people: known }: App["company"],
  infos: PersonInfo[],
  renamed?: string,
): Plan["facts"] {
  const names = new Set(
    Object.entries(known).flatMap(([id, { name }]) => (id === renamed ? [] : comparableName(name))),
  );
  const taken = infos.filter(({ name }) => {
    const isTaken = names.has(comparableName(name));
    names.add(comparableName(name));
    return isTaken;
  });
  return taken.length > 0
    ? [
        {
          label: "More than one person has this name",
          value: taken.map(({ name }) => name).join(", "),
        },
      ]
    : [];
}

export async function addEmployees(
  agentApp: AgentApp,
  { employees }: AgentToolInput<"add_employees">,
): Promise<Plan> {
  const app = needPayroll(agentApp);
  const { company } = app;
  const seen = new Set<string>();
  const added = employees.map((employee, i): EmployeeEntry => {
    const id = employee.address.trim();
    try {
      const error = seen.has(id)
        ? "This address is in the list twice."
        : payAddressError(id, company);
      if (error) throw new Error(error);
      seen.add(id);
      return { id, info: detailsOf({ ...employee, account: "" }) };
    } catch (e) {
      throw new Error(`Number ${i + 1} in the list: ${(e as Error).message}`);
    }
  });
  const copied = added.flatMap(({ id, info }) => {
    const original = copiedAddress(app, id);
    return original ? [`${info.name}: ${original}`] : [];
  });
  return {
    title: `Add ${people(added.length)}`,
    approve: "Add to payroll",
    facts: [
      ...namesakeFacts(
        company,
        added.map(({ info }) => info),
      ),
      ...(copied.length > 0
        ? [{ label: "Almost the same address as one you know", value: copied.join("; ") }]
        : []),
    ],
    people: added.map(({ id, info }) => ({
      name: info.name,
      detail: info.role,
      amount: cusdc(info.salary),
      address: id,
    })),
    note: "Compare each address with the one the employee gave you themselves. Their salary goes to the owner of that wallet, and nobody can take it back.",
    run: async (progress) => {
      await saveEmployees(company, added, progress);
      return { added: people(added.length) };
    },
  };
}

export async function updateEmployee(
  agentApp: AgentApp,
  input: AgentToolInput<"update_employee">,
): Promise<Plan> {
  const app = needPayroll(agentApp);
  const { company, canSeeDetails } = app;
  const id = findEmployee(app, input.employee);
  const before = company.person(id);
  const info = detailsOf({
    name: input.name ?? before.name,
    role: input.role ?? before.role,
    salary: input.salary ?? plainStroops(before.salary),
    account: before.account ?? "",
  });
  const changes = [
    { label: "Name", from: before.name, to: info.name },
    { label: "Role", from: before.role, to: info.role },
    { label: "Monthly salary", from: cusdc(before.salary), to: cusdc(info.salary) },
  ].filter(({ from, to }) => from !== to);
  /** An agent that may not see details must not learn from the answer that it named the present salary, role or name. */
  if (changes.length === 0 && canSeeDetails)
    throw new Error("This changes nothing. Give a new name, role or salary.");
  const isRenamed = changes.some(({ label }) => label === "Name");
  return {
    title: `Change ${before.name}`,
    approve: "Save changes",
    facts: [
      /** The unseen characters keep the arrow pointing from old to new between two names in Arabic or Hebrew. */
      ...changes.map(({ label, from, to }) => ({
        label,
        value: `\u2068${from}\u2069 → \u2068${to}\u2069`,
      })),
      ...(isRenamed ? namesakeFacts(company, [info], id) : []),
    ],
    people: [{ name: before.name, detail: before.role, address: addressOfNamesake(company, id) }],
    ...(changes.length === 0 && { note: "This is what is saved already, so nothing changes." }),
    run: async (progress) => {
      if (changes.length > 0) await editEmployee(app, id, before, info, progress);
      return canSeeDetails ? { changed: changes.map(({ label }) => label) } : {};
    },
  };
}

export async function removeFromPayroll(
  agentApp: AgentApp,
  input: AgentToolInput<"remove_employees">,
): Promise<Plan> {
  const app = needPayroll(agentApp);
  const { company } = app;
  const ids = unique(input.employees.map((text) => findEmployee(app, text)));
  const due = ids.find((id) => isDueInRun(company, id));
  if (due)
    throw new Error(
      `The open run still has to pay ${nameInError(app, due)}. Pay them or cancel the run first.`,
    );
  return {
    title: `Remove ${people(ids.length)}`,
    approve: "Remove",
    facts: [],
    people: ids.map((id) => ({
      name: company.person(id).name,
      detail: company.person(id).role,
      address: addressOfNamesake(company, id),
    })),
    note: "Their name, role and salary are deleted. This cannot be undone.",
    run: async (progress) => {
      await removeEmployees(app, ids, progress);
      return { removed: people(ids.length) };
    },
  };
}
