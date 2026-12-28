import { DEPLOYMENT, emptyJoinedLog, signedPaymentCode, type JoinedLog } from "@sealary/sdk";
import { z } from "zod";

const DATABASE = "sealary";
const STORE = "joined";
/** Earlier versions kept the list in localStorage, where it takes the room of everything else. */
const OLD_KEYS = "sealary:joined:";

const joinedLog = z.object({
  cursor: z.string().optional(),
  seen: z.number(),
  digest: z.string(),
  missing: z.number(),
  codes: z.record(z.string(), signedPaymentCode.extend({ at: z.number() })),
  passed: z.array(z.string()),
});

const finished = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return finished(request);
}

/** The list of everyone who joined, as it was last read in this browser. It is the same for all wallets, and public. It
grows without end, and localStorage has too little room for that. */
export async function loadJoined(): Promise<JoinedLog> {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(OLD_KEYS)) localStorage.removeItem(key);
    const database = await openDatabase();
    try {
      const store = database.transaction(STORE).objectStore(STORE);
      return joinedLog.parse(await finished(store.get(DEPLOYMENT.token)));
    } finally {
      database.close();
    }
  } catch {
    return emptyJoinedLog();
  }
}

/** Saves `log` in place of what was there, which can also be the list of an earlier deployment. */
export async function saveJoined(log: JoinedLog): Promise<void> {
  try {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      store.clear();
      store.put(log, DEPLOYMENT.token);
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  } catch {
    /** A browser without room for the list reads it from Stellar on each visit. */
  }
}
