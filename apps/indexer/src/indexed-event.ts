import {
  SALARY_EVENTS,
  SPENDER_TRANSFER_EVENT,
  spenderTransfer,
  type SalaryEventValue,
} from "@sealary/sdk/salary-event";
import { Address, scValToNative, type xdr } from "@stellar/stellar-sdk";

import { eventPosition } from "./paging-token";
import { scValJson } from "./sc-val-json";
import type { EventRow } from "./store";

/** An event as it is stored, and the accounts its topics name, which is how the token tags whose event it is. */
export type IndexedEvent = { row: EventRow; accounts: string[] };

/** What the RPC and the archive both tell about an event. */
type ChainEvent = Pick<EventRow, "contract" | "ledger" | "closedAt" | "txHash"> & {
  id: string;
  topics: xdr.ScVal[];
  value: xdr.ScVal;
};

/** The topics and the value as JSON. An event of a salary is written as the `spender_transfer` event it stands for. */
function eventJson(
  contract: string,
  topics: xdr.ScVal[],
  value: xdr.ScVal,
): { topic: unknown[]; value: unknown } {
  const [name, ...people] = topics;
  const event = name?.type === "scvSymbol" ? String(name.value) : "";
  if (!Object.hasOwn(SALARY_EVENTS, event))
    return { topic: topics.map(scValJson), value: scValJson(value) };
  const token = new Address(contract).toScVal();
  const transfer = spenderTransfer(event, people, token, scValToNative(value) as SalaryEventValue);
  const map = Object.entries(transfer.fields).map(([key, bytes]) => ({
    key: { symbol: key },
    val: { bytes: Buffer.from(bytes).toString("hex") },
  }));
  return {
    topic: [{ symbol: SPENDER_TRANSFER_EVENT }, ...transfer.topics.map(scValJson)],
    value: { map },
  };
}

export function indexedEvent({ id, topics, value, ...event }: ChainEvent): IndexedEvent {
  const accounts = topics
    .filter((t) => t.type === "scvAddress")
    .map((t) => Address.fromScVal(t).toString());
  const json = eventJson(event.contract, topics, value);
  return {
    row: {
      ...event,
      ...eventPosition(id),
      rpcId: id,
      topic: JSON.stringify(json.topic),
      value: JSON.stringify(json.value),
    },
    accounts: [...new Set(accounts)],
  };
}
