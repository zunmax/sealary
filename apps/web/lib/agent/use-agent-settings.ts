"use client";

import { useEffect, useState } from "react";
import {
  connectionOf,
  isPrivateAgentKey,
  newConnectionSecret,
  openLocal,
  sealLocal,
  storageKey,
  type AccountSecrets,
  type Connection,
} from "@sealary/sdk";
import { useStored } from "@/lib/use-stored";

const LABEL = "agent-key";

/** The owner's choices about AI agents for the unlocked account, kept in this browser. */
export type AgentSettings = {
  /** Whether agents may connect. */
  isOn: boolean;
  /** The key agents connect with, and this tab's own; `null` while off or still opening. */
  connection: Connection | null;
  /** Lets agents connect with a new key, which ends what was connected with an earlier one. */
  connect(): Promise<void>;
  turnOff(): void;
  /** Whether messages are encrypted between the owner's computer and this tab, so the MCP service cannot read them. */
  isEncrypted: boolean;
  /** While agents may connect, this makes a new key, because the service has already seen the old one. */
  setIsEncrypted(isEncrypted: boolean): Promise<void>;
  /** Whether agents may only read, so nothing they ask to change reaches the owner. */
  isReadOnly: boolean;
  setIsReadOnly(isReadOnly: boolean): void;
  /** Whether agents see names, roles and private amounts. */
  canSeeDetails: boolean;
  setCanSeeDetails(canSeeDetails: boolean): void;
};

export function useAgentSettings(secrets: AccountSecrets | null): AgentSettings {
  const [sealed, setSealed] = useStored(secrets && storageKey(secrets, LABEL));
  const [encryption, setEncryption] = useStored(secrets && storageKey(secrets, "agent-encryption"));
  const [changes, setChanges] = useStored(secrets && storageKey(secrets, "agent-changes"));
  const [details, setDetails] = useStored(secrets && storageKey(secrets, "agent-details"));
  const [opened, setOpened] = useState<{ sealed: string; connection: Connection } | null>(null);

  useEffect(() => {
    if (!sealed || !secrets) return;
    let isLive = true;
    openLocal(secrets, LABEL, sealed)
      .then((secret) => connectionOf(new TextDecoder().decode(secret)))
      .then(
        (connection) => isLive && setOpened({ sealed, connection }),
        /** A damaged secret counts as none, so a new one can be made. */
        () => isLive && setSealed(null),
      );
    return () => {
      isLive = false;
    };
  }, [sealed, secrets, setSealed]);

  const makeKey = async (isPrivate: boolean) => {
    if (!secrets) throw new Error("Sign in first.");
    const secret = new TextEncoder().encode(newConnectionSecret(isPrivate));
    setSealed(await sealLocal(secrets, LABEL, secret));
  };

  const connection = sealed && opened?.sealed === sealed ? opened.connection : null;
  const isEncrypted = connection ? isPrivateAgentKey(connection.agentKey) : encryption === "on";

  return {
    isOn: sealed !== null,
    connection,
    connect: () => makeKey(isEncrypted),
    turnOff: () => setSealed(null),
    isEncrypted,
    setIsEncrypted: async (isPrivate) => {
      if (sealed !== null) await makeKey(isPrivate);
      setEncryption(isPrivate ? "on" : null);
    },
    isReadOnly: changes === "off",
    setIsReadOnly: (isReadOnly) => setChanges(isReadOnly ? "off" : null),
    canSeeDetails: details === "shown",
    setCanSeeDetails: (canSeeDetails) => setDetails(canSeeDetails ? "shown" : null),
  };
}
