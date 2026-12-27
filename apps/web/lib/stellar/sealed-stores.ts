import {
  ACTIVITY_KINDS,
  DEPLOYMENT,
  emptyActivityLog,
  emptySalaryLog,
  openLocal,
  sealLocal,
  storageKey,
  type AccountSecrets,
  type ActivityLog,
  type SalaryLog,
} from "@sealary/sdk";
import { z } from "zod";

const activityLog = z.object({
  cursor: z.string().optional(),
  spendable: z.bigint(),
  receiving: z.bigint(),
  entries: z.array(
    z.object({
      id: z.string(),
      event: z.string(),
      kind: z.enum(ACTIVITY_KINDS),
      ledger: z.number(),
      txHash: z.string(),
      at: z.number().nullable(),
      amount: z.bigint(),
      counterparty: z.string().nullable(),
    }),
  ),
});

const salaryLog = z.object({
  cursor: z.string().optional(),
  seen: z.number(),
  digest: z.string(),
  missing: z.number(),
  readingKeys: z.array(z.object({ company: z.string(), key: z.string() })),
  unclaimed: z.number(),
  salaries: z.array(
    z.object({
      company: z.string(),
      index: z.number(),
      amount: z.bigint(),
      sealed: z.string(),
      readingKey: z.string(),
      id: z.string(),
      txHash: z.string(),
      paidAt: z.number(),
      added: z.object({ account: z.string(), txHash: z.string() }).nullable(),
    }),
  ),
});

/** Something private that is kept in this browser. */
type SealedStore<T> = {
  load(secrets: AccountSecrets): Promise<T>;
  save(secrets: AccountSecrets, value: T): Promise<void>;
};

/** Seals values like the balance state. JSON has no bigints, so they are stored as `"123n"`. A value that does not open
counts as empty. */
function sealedStore<T>(name: string, schema: z.ZodType<T>, empty: () => T): SealedStore<T> {
  const label = (account: string) => `${name}/${account}`;
  const key = (secrets: AccountSecrets) => storageKey(secrets, `${name}/${DEPLOYMENT.token}`);
  return {
    async load(secrets) {
      const { address } = secrets;
      const sealed = localStorage.getItem(key(secrets));
      if (!sealed) return empty();
      try {
        const json = new TextDecoder().decode(await openLocal(secrets, label(address), sealed));
        const saved: unknown = JSON.parse(json, (_key, value: unknown) =>
          typeof value === "string" && /^-?\d+n$/.test(value) ? BigInt(value.slice(0, -1)) : value,
        );
        return schema.parse(saved);
      } catch {
        return empty();
      }
    },
    async save(secrets, value) {
      const { address } = secrets;
      const json = JSON.stringify(value, (_key, part: unknown) =>
        typeof part === "bigint" ? `${part}n` : part,
      );
      const plain = new TextEncoder().encode(json);
      localStorage.setItem(key(secrets), await sealLocal(secrets, label(address), plain));
    },
  };
}

/** Both logs are read from the chain and decrypted, and kept so that a later read only asks for what is new. */
export const activityStore = sealedStore<ActivityLog>("activity", activityLog, emptyActivityLog);
export const salaryStore = sealedStore<SalaryLog>("salaries", salaryLog, emptySalaryLog);

/** When the key of each person was last left with the relayer, in Unix seconds, by their Stellar address. */
export const leftKeysStore = sealedStore<Record<string, number>>(
  "left-keys",
  z.record(z.string(), z.number()),
  () => ({}),
);
