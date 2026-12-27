"use client";

import { useSession } from "@/lib/stellar/session";
import type { HistoryEntry } from "@/lib/wallet-history";
import { ExplorerLink } from "./ExplorerLink";
import { RowAmount } from "./RowAmount";
import { RowDate } from "./RowDate";
import { RowText } from "./RowText";
import styles from "./HistoryList.module.css";

type HistoryRowProps = {
  entry: HistoryEntry;
  /** What the wallet it moved in is called, in a list of more than one wallet. */
  walletName?: string;
};

/** One movement that is on the ledger, as a dot on the rail. */
export function HistoryRow({ entry, walletName }: HistoryRowProps) {
  const { isLinked } = useSession();
  const { title, at, ledger, detail, direction, kind } = entry;
  return (
    <li className={styles.row}>
      <RowDate at={at} ledger={ledger} />
      <span className={styles.rail}>
        <i className={styles.dot} data-direction={direction ?? "none"} />
      </span>
      <RowText
        title={title}
        at={at}
        ledger={ledger}
        note={[walletName, detail].filter(Boolean).join(" · ")}
        isByAgent={entry.isByAgent || kind === "agent_payment"}
      />
      <RowAmount {...entry} />
      <ExplorerLink
        hash={entry.hash}
        explorer={entry.explorer}
        isSecret={entry.wallet === "account" && !isLinked}
      />
    </li>
  );
}
