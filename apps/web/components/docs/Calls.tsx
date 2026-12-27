import { Facts } from "./Facts";

/** A table of SDK calls, each with one sentence about it. */
export function Calls({ of }: { of: [call: string, text: string][] }) {
  return (
    <Facts
      head={["Call", "What it does"]}
      rows={of.map(([call, text]) => ({
        key: call,
        cells: [<code key="call">{call}</code>, text],
      }))}
    />
  );
}
