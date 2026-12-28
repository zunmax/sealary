import {
  SealaryClient,
  secretsFromRoots,
  type Activity,
  type PersonInfo,
  type Run,
} from "@sealary/sdk";
import type { UnpaidRun } from "@/lib/stellar/company";
import type { AgentApp } from "./app";

export const MAYA = "GD467RGPZFRM2TXJYN535Y7YUHBHPYTWBL23DNM5AZCRV3QR7EQNHANX";
export const OMAR = "GA6S57DC5PODM3PYGTRDY52N4BO3GXM35EVNXWGJHBLOQWDTTM3XB3BE";
export const PAYROLL = "CDUS7RPL2EOQ47VBYMWVUMP2QPDGLJDC7HBA54NRFPICJ6ORORG3ZUK2";
const WALLET = "GCDOUJBO7UELWNEU5HS67JK54CHHPTLQP7QTBZJPMUNXUGLHPNU7JZGP";

export const USDC = 10_000_000n;

const SECRETS = secretsFromRoots(
  new SealaryClient(),
  { root: new Uint8Array(64).fill(1), accountRoot: new Uint8Array(64).fill(2) },
  WALLET,
);

const PEOPLE: Record<string, PersonInfo> = {
  [MAYA]: { name: "Maya Lin", role: "Designer", salary: 3_000n * USDC, account: null },
  [OMAR]: { name: "Omar", role: "Engineer", salary: 5_250n * USDC, account: null },
};

type Settings = Partial<Pick<AgentApp, "isReadOnly" | "canSeeDetails">> & {
  /** The spendable private balance, in stroops. */
  balance?: bigint;
  runs?: Partial<Run>[];
  openRun?: Partial<UnpaidRun> | null;
  /** The company's private history, oldest first. */
  activity?: Partial<Activity>[];
  /** Where the user sent money before. */
  paid?: { counterparty: string; at: number; kind?: string }[];
};

/** A made-up company with two employees, as an agent's tools get it. It has only what the tested rules read. */
export function testCompany({
  isReadOnly = false,
  canSeeDetails = true,
  balance = 20_000n * USDC,
  runs = [],
  openRun = null,
  activity = [],
  paid = [],
}: Settings = {}): AgentApp {
  const app = {
    isReadOnly,
    canSeeDetails,
    session: {
      address: WALLET,
      accountId: SECRETS.address,
      secrets: SECRETS,
      state: { spendable: { v: balance }, receiving: { v: 0n } },
      feeBalance: 200n * USDC,
      balances: { spareXlm: 0n, usdc: 0n },
      activity,
      publicActivity: paid.map((entry) => ({ kind: "sent", ...entry })),
    },
    company: {
      id: PAYROLL,
      payroll: {},
      isDeployed: true,
      isRegistered: true,
      name: "Harbor Labs",
      roster: Object.keys(PEOPLE),
      people: PEOPLE,
      person: (id: string) => PEOPLE[id],
      names: { [MAYA]: "Maya Lin", [OMAR]: "Omar", [PAYROLL]: "Payroll" },
      runs,
      openRun,
    },
  };
  return app as unknown as AgentApp;
}
