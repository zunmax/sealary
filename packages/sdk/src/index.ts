/** The public API of `@sealary/sdk`. A name that is missing here is internal and can change in any release. */

/** The network, the deployed contracts, and the client that every other call needs. */
export {
  DEPLOYMENT,
  SealaryClient,
  TESTNET,
  type Deployment,
  type Network,
} from "./stellar/network";

/** Small helpers that the app and the services share with the SDK. */
export { backoff } from "./stellar/backoff";
export { checkNumber } from "./crypto/check-number";
export { base64, toHex } from "./crypto/encryption";

/** The keys of an account, which all come from a signature of its wallet. */
export {
  SignatureMismatch,
  auditorSecret,
  privateReference,
  secretsFromRoots,
  storageKey,
  tokenRoot,
  unlockAccount,
  type AccountSecrets,
  type Roots,
} from "./account/keys";
export type { MessageSigner } from "./crypto/signed-message";

/** Sealary accounts and their private balances. */
export {
  AccountClient,
  VaultConflict,
  accountAddressOf,
  accountAuth,
  type AccountCall,
  type AccountKeys,
  type VaultChange,
} from "./account/contract-account";
export { AccountEngine } from "./ledger/account-engine";
export {
  actorFor,
  deposit,
  depositFee,
  depositFor,
  feeCredit,
  merge,
  newAccount,
  setUpAccount,
  transfer,
  walletActor,
  withdraw,
} from "./account/account";

/** Public USDC and XLM. */
export {
  USDC_ERRORS,
  buyUsdc,
  decimalAmount,
  ensureUsdcTrustline,
  friendbot,
  walletBalances,
  type WalletBalances,
} from "./stellar/usdc";
export {
  XLM_ERRORS,
  contractBalances,
  sendPublic,
  xlmContract,
  type PublicAsset,
} from "./stellar/public-assets";

/** The wallet that pays the network fees of a company's account, so its owner does not approve each one. */
export {
  FEE_RESERVE,
  feeBudget,
  feeWallet,
  feeWalletActor,
  spareFees,
  topUpFeeWallet,
  withFeeWallet,
} from "./account/fee-wallet";

/** A company's encrypted notes: its people, and whom its newest run pays. */
export {
  SealedStateStore,
  directoryChanges,
  loadDirectory,
  notesKey,
  openBlob,
  openLocal,
  readDirectory,
  readRunNote,
  sealBlob,
  sealLocal,
  updateDirectory,
  vaultSlot,
  type Directory,
  type DirectoryEdit,
  type LoadedDirectory,
  type PersonInfo,
} from "./payroll/vault";

/** Payroll runs. */
export {
  MAX_PAYEES,
  PAYROLL_ERRORS,
  PayrollClient,
  deployPayroll,
  payrollAddress,
  type NewRun,
  type PayProgress,
  type Payee,
  type Run,
  type RunProvers,
} from "./payroll/payroll";
export type { PreparedPayment } from "./payroll/prepared-payment";
export { SALARIES_PER_TRANSACTION, SalariesProver } from "./payroll/salaries-prover";
export { salaryFees, type Payment, type RunPayment } from "./payroll/spender";
export { isOldSalary, takeBackSalary } from "./ledger/take-back";

/** The code that a wallet joins with once, and who has joined. */
export {
  isGenuineCode,
  isSignedCode,
  joinArgs,
  openPaymentCode,
  paymentCodeKeys,
  paymentCodeText,
  signPaymentCode,
  signedPaymentCode,
  type SignedPaymentCode,
} from "./account/payment-code";
export {
  emptyJoinedLog,
  keyHandOver,
  syncJoined,
  type JoinedLog,
  type KeyHandOver,
} from "./salaries/joined-people";

/** The keys that open a person's salaries, before and after they join. */
export {
  KEYS_PER_ROUND,
  SEALED_KEY_BYTES,
  amongDecoys,
  openReadingKey,
  openReadingKeyText,
  readingKeyText,
  sealPassedKey,
  type PassedKey,
} from "./salaries/reading-key";
export {
  openWaitingKey,
  waitingKey,
  waitingKeyFor,
  waitingPlace,
  type WaitingKey,
  type WaitingPlace,
} from "./salaries/waiting-key";

/** Finding the salaries of a wallet, and adding them to its account without showing which ones they are. */
export { LOG_START, readSalaryLog, type LogEntry, type LogPosition } from "./salaries/salary-log";
export {
  emptySalaryLog,
  syncSalaries,
  withReadingKey,
  type Salary,
  type SalaryLog,
} from "./salaries/salaries";
export { TOKEN_ERRORS, addSalary, claimableNumber, join, proveClaim } from "./salaries/claim";

/** The same steps through a relayer, which sends the transactions and pays the network fees. */
export {
  FREE_PER_SALARY,
  KEYS_PER_TRANSACTION,
  RELAY_FEE,
  WAITING_KEYS_PER_REQUEST,
  freeTransactions,
  leaveWaitingKeys,
  relayJoin,
  relayNewAccount,
  relayReadingKeys,
  relaySalary,
  relayTransfer,
  relayUnshield,
  relayUsdc,
  relayedUnshieldFee,
  type RelayedAccount,
} from "./relayer/relay";

/** The history of an account. */
export { stampTimes, type History } from "./stellar/events";
export {
  ACTIVITY_KINDS,
  emptyActivityLog,
  syncActivity,
  type Activity,
  type ActivityKind,
  type ActivityLog,
} from "./ledger/activity";
export {
  RelayedActivity,
  emptyPublicActivityLog,
  syncPublicActivity,
  type PublicActivity,
  type PublicActivityKind,
  type PublicActivityLog,
} from "./ledger/public-activity";

/** Read access for an accountant, which can end without giving anyone a new account. */
export {
  accessCheckNumber,
  accessKeysFromRoot,
  decodeAccessCode,
  encodeAccessCode,
  grantAccess,
  grantIsCurrent,
  grantSlot,
  listGrants,
  openGrant,
  receivedGrant,
  revokeAccess,
  sealGrant,
  type AccessKeys,
  type Grant,
  type GrantRecord,
} from "./ledger/grants";
export { amountWithAnyKey, readBooks, readSharedBooks } from "./ledger/books";
export { auditorIdOf, auditorKeyBytes, auditorOwner, ownAuditor } from "./account/auditor";

/** Proofs of one payment for someone else, such as a bank. */
export {
  isSalaryProof,
  proveReceived,
  verifyReceived,
  type DisclosureCircuit,
  type ProvenPayment,
  type ReceivedProof,
} from "./ledger/disclosure";
export { proveSalary, type SalaryProof } from "./ledger/salary-proof";

/** Budgets that an AI agent pays from by itself. */
export {
  AGENT_FEES,
  BudgetClient,
  MAX_BUDGET_DAYS,
  MAX_BUDGET_PAYEES,
  agentFunding,
  endBudget,
  fundAgent,
  returnAgentXlm,
  setBudget,
  type AgentBudget,
  type BudgetPayment,
  type BudgetPerson,
  type BudgetReceipt,
  type NewBudget,
} from "./agents/budget";
export {
  agentWallets,
  budgetSlot,
  newestBudgetSlot,
  parseAgentKey,
  type BudgetKeys,
  type BudgetSlot,
} from "./agents/budget-keys";
export { Refusal } from "./payroll/refusal";
export * from "./agents";

/** USDC from other networks, through Circle's bridge. */
export {
  BRIDGE_ERRORS,
  LOST_AFTER_SECONDS,
  MIN_TRANSFER,
  NotATransfer,
  REQUEST_TIMEOUT_MS,
  SOURCE_CHAINS,
  STROOPS_PER_UNIT,
  TooManyBurns,
  bridgeFee,
  circleFeeBps,
  circleFeeLimit,
  deliverTransfer,
  networkFeeReserve,
  sourceChain,
  sourceUnits,
  transferStatus,
  type BurnOrigin,
  type SignedBurn,
  type SourceChain,
  type Transfer,
  type TransferStatus,
} from "./bridge/bridge";
export {
  connectSource,
  sendFromChain,
  sharedAccounts,
  sourceBalance,
  switchSource,
  waitForReceipt,
  type Burn,
  type EthereumProvider,
} from "./bridge/evm";

/** Sending transactions, and keeping the shared contracts alive. The calls above do the first by themselves. */
export {
  SimulationError,
  TransactionError,
  closeTimes,
  invokeAs,
  returned,
  simulateOperation,
  submitOperations,
  type AccountAuth,
  type Actor,
  type Payer,
  type Submitted,
  type TransactionStatus,
} from "./stellar/tx";
export {
  KEEP_ALIVE_LEDGERS,
  contractAddress,
  contractExists,
  contractWasmHash,
  extendEntries,
  ledgersLeft,
  sharedEntries,
} from "./stellar/deploy";
