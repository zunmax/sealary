import { DEPLOYMENT, emptyJoinedLog, signedPaymentCode, type JoinedLog } from "@sealary/sdk";
import { z } from "zod";

const KEY = `sealary:joined:${DEPLOYMENT.token}`;

const joinedLog = z.object({
  cursor: z.string().optional(),
  seen: z.number(),
  digest: z.string(),
  missing: z.number(),
  codes: z.record(z.string(), signedPaymentCode.extend({ at: z.number() })),
  passed: z.array(z.string()),
});

/** The list of everyone who joined, as it was last read in this browser. It is the same for all wallets, and public. */
export function loadJoined(): JoinedLog {
  try {
    return joinedLog.parse(JSON.parse(localStorage.getItem(KEY) ?? ""));
  } catch {
    return emptyJoinedLog();
  }
}

export function saveJoined(log: JoinedLog): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    /** A browser without room for the list reads it from Stellar on each visit. */
  }
}
