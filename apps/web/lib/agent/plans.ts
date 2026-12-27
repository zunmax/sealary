import type { AgentActionName, AgentToolInput } from "@sealary/sdk";
import { provePayment, revokeLedgerAccess, shareLedger, switchPostQuantum } from "./account-plans";
import type { AgentApp, Plan } from "./app";
import { bridgeFromNetwork, deliverBridgeTransfer } from "./bridge-plans";
import {
  addEmployees,
  cancelPayrollRun,
  createCompanyPayroll,
  payOpenRun,
  paySalaries,
  removeFromPayroll,
  scheduleSalaries,
  updateEmployee,
} from "./payroll-plans";
import {
  addWaitingSalaries,
  depositGas,
  getTestUsdc,
  mergeIncomingUsdc,
  sendPrivateUsdc,
  shieldUsdc,
  unshieldUsdc,
  withdrawMoney,
} from "./wallet-plans";

const PLANS: {
  [Name in AgentActionName]: (app: AgentApp, input: AgentToolInput<Name>) => Promise<Plan>;
} = {
  create_company: createCompanyPayroll,
  add_employees: addEmployees,
  update_employee: updateEmployee,
  remove_employees: removeFromPayroll,
  pay_salaries: paySalaries,
  schedule_salaries: scheduleSalaries,
  pay_open_run: payOpenRun,
  cancel_payroll_run: cancelPayrollRun,
  shield_usdc: shieldUsdc,
  unshield_usdc: unshieldUsdc,
  send_private_usdc: sendPrivateUsdc,
  merge_incoming: mergeIncomingUsdc,
  withdraw: withdrawMoney,
  get_test_usdc: getTestUsdc,
  bridge_usdc: bridgeFromNetwork,
  deliver_bridge_transfer: deliverBridgeTransfer,
  deposit_gas: depositGas,
  share_ledger: shareLedger,
  revoke_ledger_access: revokeLedgerAccess,
  set_post_quantum: switchPostQuantum,
  add_salaries: addWaitingSalaries,
  prove_payment: provePayment,
};

/** Checks what an agent asked for and returns it ready to approve; nothing changes before `run`. */
export const planFor = <Name extends AgentActionName>(
  app: AgentApp,
  name: Name,
  input: AgentToolInput<Name>,
): Promise<Plan> => PLANS[name](app, input);
