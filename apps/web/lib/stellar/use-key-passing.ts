"use client";

import { useEffect, useState } from "react";
import type { AccountSecrets, Directory } from "@sealary/sdk";
import type { KeyState } from "@/lib/key-state";
import { handOverKeys, type KeyStates } from "./key-hand-over";
import { useSession } from "./session";

/** Hands over the keys of everyone in `directory`, and of everyone the company ever paid, for as long as the company has
Sealary open. Returns how far each key is; `undefined` until that is known. */
export function useKeyPassing(
  directory: Directory | null,
): (person: string) => KeyState | undefined {
  const { history, secrets, activity, joined } = useSession();
  const [known, setKnown] = useState<{ secrets: AccountSecrets; states: KeyStates } | null>(null);

  useEffect(() => {
    if (!secrets || !directory || !joined || joined.missing > 0) return;
    const paid = activity.flatMap(({ kind, counterparty }) =>
      kind === "payroll" && counterparty ? [counterparty] : [],
    );
    const people = [...Object.keys(directory.people), ...paid];
    const replaced = new AbortController();
    void handOverKeys({
      history,
      secrets,
      people,
      joined,
      onStates: (states) => setKnown({ secrets, states }),
      signal: replaced.signal,
    });
    return () => replaced.abort();
  }, [activity, directory, history, joined, secrets]);

  return (person) => (known?.secrets === secrets ? known?.states.get(person) : undefined);
}
